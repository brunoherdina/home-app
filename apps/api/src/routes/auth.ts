import type { FastifyPluginAsync } from 'fastify'
import rateLimit from '@fastify/rate-limit'
import {
  loginSchema,
  MINUTOS_DE_VALIDADE_DA_RECUPERACAO,
  parDeTokensSchema,
  parearAparelhoSchema,
  pedidoDeRecuperacaoSchema,
  redefinicaoDeSenhaSchema,
  refreshSchema,
  registroSchema,
} from '@casa/contracts'
import { ErroHttp, SessaoInvalidaError } from '../erros.js'
import { auth, correio as correioPadrao } from '../auth/instancia.js'
import type { Correio } from '../email/correio.js'
import { pedeCodigoNoCadastro } from '../auth/verificacao.js'
import { enviaCodigoDeVerificacao } from './conta.js'
import { valida } from './valida.js'

/**
 * `/api/auth` — as rotas que acontecem ANTES de existir identidade: cadastro,
 * login, pareamento, refresh e recuperar senha.
 *
 * Todas passam por `request.semIdentidade`, nunca pelo pool cru: é o que o
 * ADR-0013 troca pela exceção, e o que `npm run guards` cobra.
 *
 * `logout` também vive sob `/api/auth`, mas em `routes/sessao.ts`: revogar
 * exige identidade, e o `onRequest` daqui vale para o plugin inteiro — juntar
 * as duas coisas daria `exigeIdentidade` a register e login.
 *
 * O cadastro já manda o código de confirmar o e-mail (ADR-0025); conferir e
 * reenviar moram em `routes/conta.ts`, porque exigem identidade. Fora do
 * escopo, de propósito: `google` (ADR-0003, ainda sem client id).
 */
type OpcoesDasRotasAuth = {
  /** Injetável para o teste ler o código sem caixa de e-mail. */
  correio?: Correio
}

export const rotasAuth: FastifyPluginAsync<OpcoesDasRotasAuth> = async (app, opcoes) => {
  const correio = opcoes.correio ?? correioPadrao

  // Registrado DENTRO deste plugin: encapsulamento do Fastify faz o limite
  // valer só para /api/auth. O resto da API não deve herdar limite de auth.
  await app.register(rateLimit, {
    max: 30,
    timeWindow: '1 minute',
    // Um `ErroHttp` de verdade, e não o objeto de corpo que o exemplo do plugin
    // sugere: o que o builder devolve é LANÇADO, e chega ao error handler como
    // uma exceção qualquer. Devolvendo `{codigo, mensagem}` cru, o handler não
    // reconhece o tipo, cai no ramo genérico e o 429 vira 500 com
    // "Algo quebrou aqui dentro" — o limite funciona e mente sobre o motivo.
    errorResponseBuilder: () =>
      new ErroHttp(429, 'MUITAS_TENTATIVAS', 'Muitas tentativas. Espere um pouco e tente de novo.'),
  })

  app.post(
    '/auth/register',
    // Mais apertado que o limite do escopo: criar conta é caro (argon2) e é o
    // caminho por onde se enumera e-mail testando o 409.
    { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } },
    async (request, reply) => {
      const dados = valida(registroSchema, request.body)
      const { par, verificacao } = await request.semIdentidade(async (db) => {
        const novo = await auth.registra(db, dados)
        // Na MESMA transação: o código só existe se a conta existe.
        const verificacao = await pedeCodigoNoCadastro(db, dados.email)
        return { par: novo, verificacao }
      })
      // Depois do commit e sem `await`: e-mail que não sai não impede o cadastro
      // (ADR-0025 — confirmar não é condição para nada).
      enviaCodigoDeVerificacao(correio, verificacao, request.log)
      return reply.status(201).send(parDeTokensSchema.parse(par))
    },
  )

  app.post(
    '/auth/login',
    // Entregável do Épico 1. Sem ele, argon2 de 19 MiB por tentativa é tanto o
    // convite para força bruta quanto para esgotar a memória do processo.
    { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const dados = valida(loginSchema, request.body)
      const par = await request.semIdentidade((db) => auth.autentica(db, dados))
      return reply.send(parDeTokensSchema.parse(par))
    },
  )

  /**
   * O aparelho da criança entra com o código que um adulto gerou (ADR-0019).
   * Sem identidade, como o login, e com um limite apertado pelo mesmo motivo
   * do aceite de convite: acertar um palpite abre uma conta.
   */
  app.post(
    '/auth/pareamento',
    { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } },
    async (request, reply) => {
      const { codigo } = valida(parearAparelhoSchema, request.body)
      const par = await request.semIdentidade((db) => auth.pareia(db, codigo))
      return reply.status(201).send(parDeTokensSchema.parse(par))
    },
  )

  /**
   * "Esqueci a senha" (ADR-0020): manda um código de 6 números para o e-mail.
   *
   * 202 SEMPRE, com ou sem conta, e sem corpo que diferencie: ver
   * `auth.pedeRecuperacao`. O envio acontece DEPOIS do commit e sem `await`:
   * esperar o Resend faria a resposta de quem tem conta demorar o tempo de uma
   * chamada HTTP a mais que a de quem não tem — o oráculo voltaria pelo
   * relógio. Falha de envio vai para o log; a pessoa vê "não chegou" e pede de
   * novo.
   */
  app.post(
    '/auth/senha/esqueci',
    { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } },
    async (request, reply) => {
      const { email } = valida(pedidoDeRecuperacaoSchema, request.body)
      const pedido = await request.semIdentidade((db) => auth.pedeRecuperacao(db, email))

      if (pedido) {
        void correio
          .enviaCodigoDeRecuperacao(
            {
              para: pedido.email,
              codigo: pedido.codigo,
              minutosDeValidade: MINUTOS_DE_VALIDADE_DA_RECUPERACAO,
            },
            request.log,
          )
          .catch((erro: unknown) => {
            request.log.error(
              { erro: erro instanceof Error ? erro.message : String(erro) },
              'falha ao enviar o e-mail de recuperação de senha',
            )
          })
      }

      return reply.status(202).send()
    },
  )

  /**
   * Troca a senha com o código e devolve o par de tokens, como o login.
   *
   * O limite aqui é por IP; o limite por CÓDIGO (5 palpites) é do banco. Os
   * dois juntos: um milhão de códigos possíveis, 5 palpites antes de o código
   * morrer, e um código novo por minuto no máximo.
   */
  app.post(
    '/auth/senha/redefinir',
    { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } },
    async (request, reply) => {
      const dados = valida(redefinicaoDeSenhaSchema, request.body)
      const par = await request.semIdentidade((db) => auth.redefineSenha(db, dados))

      // Fora da transação pelo motivo do refresh: o palpite errado precisa
      // COMMITAR o incremento de `tentativas` antes de virar 400.
      if (!par) {
        throw new ErroHttp(
          400,
          'CODIGO_INVALIDO',
          'Esse código não vale mais ou não confere. Peça um novo.',
        )
      }

      return reply.send(parDeTokensSchema.parse(par))
    },
  )

  app.post('/auth/refresh', async (request, reply) => {
    const dados = valida(refreshSchema, request.body)
    const par = await request.semIdentidade((db) => auth.renova(db, dados.refreshToken))

    // O 401 nasce FORA da transação de propósito: a recusa por reuso revoga a
    // família, e lançar lá dentro faria o `semIdentidade` dar ROLLBACK na
    // própria revogação. A transação fecha em COMMIT e só então isto recusa.
    if (!par) throw new SessaoInvalidaError()

    return reply.send(parDeTokensSchema.parse(par))
  })
}
