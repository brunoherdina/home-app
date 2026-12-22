import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import rateLimit from '@fastify/rate-limit'
import {
  confirmacaoDeEmailSchema,
  estadoDoEmailSchema,
  exclusaoDeContaSchema,
  HORAS_DE_VALIDADE_DA_VERIFICACAO,
  resultadoDaExclusaoSchema,
} from '@casa/contracts'
import { ErroHttp, SessaoInvalidaError } from '../erros.js'
import { correio as correioPadrao } from '../auth/instancia.js'
import { confereSenhaDaConta, excluiConta } from '../conta/exclusao.js'
import {
  confirmaEmail,
  leEstadoDoEmail,
  pedeCodigoDeVerificacao,
  type PedidoDeVerificacao,
} from '../auth/verificacao.js'
import type { Correio, Log } from '../email/correio.js'
import { exigeIdentidade } from '../plugins/exigeIdentidade.js'
import { valida } from './valida.js'

/**
 * `/api/conta/email` — confirmar o e-mail da própria conta (ADR-0025).
 * `/api/conta/exclusao` — excluir a própria conta (ADR-0040).
 *
 * Exige identidade, mas fala com o banco pelo `semIdentidade` (casa_auth): o
 * e-mail é credencial, e o casa_app não lê essa coluna (ver
 * `auth/verificacao.ts`). O `moradorId` vem do token, nunca do corpo, então
 * ninguém confirma nem consulta o e-mail de outra pessoa.
 */
type OpcoesDasRotasConta = {
  /** Injetável para o teste ler o código sem caixa de e-mail. */
  correio?: Correio
}

export const rotasConta: FastifyPluginAsync<OpcoesDasRotasConta> = async (app, opcoes) => {
  const correio = opcoes.correio ?? correioPadrao

  app.addHook('onRequest', exigeIdentidade)

  await app.register(rateLimit, {
    max: 30,
    timeWindow: '1 minute',
    errorResponseBuilder: () =>
      new ErroHttp(429, 'MUITAS_TENTATIVAS', 'Muitas tentativas. Espere um pouco e tente de novo.'),
  })

  app.get('/conta/email', async (request, reply) => {
    const usuarioId = quem(request)
    const estado = await request.semIdentidade((db) => leEstadoDoEmail(db, usuarioId))
    return reply.send(estadoDoEmailSchema.parse(estado))
  })

  /** "Reenviar código". 202 com o e-mail a caminho; o envio sai depois do commit. */
  app.post(
    '/conta/email/codigo',
    { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } },
    async (request, reply) => {
      const usuarioId = quem(request)
      const pedido = await request.semIdentidade((db) => pedeCodigoDeVerificacao(db, usuarioId))

      switch (pedido.resultado) {
        case 'enviar':
          enviaCodigoDeVerificacao(correio, pedido, request.log)
          return reply.status(202).send()
        case 'ja_confirmado':
          throw new ErroHttp(409, 'EMAIL_JA_CONFIRMADO', 'Seu e-mail já está confirmado.')
        case 'sem_email':
          throw new ErroHttp(400, 'SEM_EMAIL', 'Esta conta não tem e-mail para confirmar.')
        case 'cedo_demais':
          throw new ErroHttp(
            429,
            'ESPERE_UM_MINUTO',
            'Acabamos de mandar um código. Espere um minuto para pedir outro.',
          )
      }
    },
  )

  /**
   * Confere o código. O limite por IP é este; o limite por CÓDIGO (5 palpites)
   * é do banco, como na recuperação de senha.
   */
  app.post(
    '/conta/email/confirmacao',
    { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } },
    async (request, reply) => {
      const usuarioId = quem(request)
      const { codigo } = valida(confirmacaoDeEmailSchema, request.body)
      const resultado = await request.semIdentidade((db) => confirmaEmail(db, usuarioId, codigo))

      // Fora da transação: o palpite errado precisa COMMITAR o incremento de
      // `tentativas` antes de virar 400.
      if (resultado === 'invalido') {
        throw new ErroHttp(
          400,
          'CODIGO_INVALIDO',
          'Esse código não vale mais ou não confere. Peça um novo.',
        )
      }

      const estado = await request.semIdentidade((db) => leEstadoDoEmail(db, usuarioId))
      return reply.send(estadoDoEmailSchema.parse(estado))
    },
  )

  /**
   * Excluir a própria conta (ADR-0040). A senha é conferida de novo pelo
   * `semIdentidade` (o hash é credencial); só então o `withUser` chama
   * `exclui_conta()`, que decide se sai só a conta ou a casa inteira.
   */
  app.post(
    '/conta/exclusao',
    { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } },
    async (request, reply) => {
      const usuarioId = quem(request)
      const { senha } = valida(exclusaoDeContaSchema, request.body)
      await request.semIdentidade((db) => confereSenhaDaConta(db, usuarioId, senha))
      const saiu = await request.withUser((db) => excluiConta(db))
      return reply.send(resultadoDaExclusaoSchema.parse({ saiu }))
    },
  )
}

/** O `exigeIdentidade` já recusou quem não tem token; isto só estreita o tipo. */
function quem(request: FastifyRequest): string {
  if (!request.usuarioId) throw new SessaoInvalidaError()
  return request.usuarioId
}

/**
 * Manda o código sem `await`, depois do commit. Falha de envio vai para o log;
 * a pessoa vê "não chegou" e pede de novo. Usado também pelo cadastro.
 */
export function enviaCodigoDeVerificacao(
  correio: Correio,
  pedido: PedidoDeVerificacao,
  log: Log,
): void {
  if (pedido.resultado !== 'enviar') return
  void correio
    .enviaCodigoDeVerificacao(
      {
        para: pedido.email,
        codigo: pedido.codigo,
        minutosDeValidade: HORAS_DE_VALIDADE_DA_VERIFICACAO * 60,
      },
      log,
    )
    .catch((erro: unknown) => {
      log.error(
        { erro: erro instanceof Error ? erro.message : String(erro) },
        'falha ao enviar o e-mail de confirmação',
      )
    })
}
