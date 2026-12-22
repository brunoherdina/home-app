import type { FastifyPluginAsync } from 'fastify'
import rateLimit from '@fastify/rate-limit'
import { loginSchema } from '@casa/contracts'
import { contaPelaSenha, excluiConta, SenhaIncorretaError } from '../conta/exclusao.js'
import { ErroHttp } from '../erros.js'
import {
  paginaDaContaExcluida,
  paginaDeExcluirConta,
  paginaDeExclusaoRecusada,
} from '../links/paginas.js'
import { enviaPagina } from './links.js'

/**
 * `/excluir-conta` — a página para excluir a conta sem abrir o app (ADR-0040).
 * O Google Play exige este caminho fora do app, e o endereço vai no Console.
 *
 * Formulário HTML puro, sem script: e-mail, senha e a caixa de confirmação. O
 * POST confere a senha no `semIdentidade` (casa_auth, que lê o hash) e só então
 * assume a identidade da conta para chamar `exclui_conta()` pelo `withUser`,
 * como o app faz. É o único lugar em que a identidade vem de uma senha e não
 * de um token, e ela vale só para esta request.
 *
 * Fica fora de `/api/`, como a página do convite: o `vps-edge` precisa
 * repassar `/excluir-conta` para a API.
 */
export const rotasExclusaoWeb: FastifyPluginAsync = async (app) => {
  // Formulário HTML chega como urlencoded. Parser só neste plugin, sem
  // dependência nova: `URLSearchParams` resolve.
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string', bodyLimit: 4096 },
    (_request, corpo, feito) => {
      feito(null, Object.fromEntries(new URLSearchParams(String(corpo))))
    },
  )

  await app.register(rateLimit, {
    // GET e POST contam juntos: 10 por IP em 15 minutos dá para errar a senha
    // algumas vezes, e não dá para testar senhas em série.
    max: 10,
    timeWindow: '15 minutes',
    errorResponseBuilder: () =>
      new ErroHttp(429, 'MUITAS_TENTATIVAS', 'Muitas tentativas. Espere um pouco e tente de novo.'),
  })

  app.get('/excluir-conta', async (_request, reply) =>
    enviaPagina(reply, 200, paginaDeExcluirConta(), 'self'),
  )

  app.post('/excluir-conta', async (request, reply) => {
    const corpo = (request.body ?? {}) as Record<string, unknown>
    const credencial = loginSchema.safeParse({ email: corpo.email, senha: corpo.senha })
    if (!credencial.success || corpo.confirma !== 'sim') {
      return enviaPagina(reply, 400, paginaDeExclusaoRecusada())
    }

    let moradorId: string
    try {
      moradorId = await request.semIdentidade((db) =>
        contaPelaSenha(db, credencial.data.email, credencial.data.senha),
      )
    } catch (erro) {
      if (erro instanceof SenhaIncorretaError) return enviaPagina(reply, 400, paginaDeExclusaoRecusada())
      throw erro
    }

    request.usuarioId = moradorId
    try {
      const saiu = await request.withUser((db) => excluiConta(db))
      return enviaPagina(reply, 200, paginaDaContaExcluida(saiu))
    } catch (erro) {
      // Conta de criança não tem e-mail, então não chega aqui; se chegasse, a
      // resposta seria a mesma recusa genérica.
      if (erro instanceof ErroHttp && erro.status === 403) {
        return enviaPagina(reply, 400, paginaDeExclusaoRecusada())
      }
      throw erro
    }
  })
}
