import type { FastifyPluginAsync } from 'fastify'
import rateLimit from '@fastify/rate-limit'
import { relatoDeProblemaSchema } from '@casa/contracts'
import { config } from '../config.js'
import { correio as correioPadrao } from '../auth/instancia.js'
import type { Correio } from '../email/correio.js'
import { ErroHttp, SessaoInvalidaError } from '../erros.js'
import { exigeIdentidade } from '../plugins/exigeIdentidade.js'
import { valida } from './valida.js'

type OpcoesDosProblemas = {
  /** Injetável para o teste ler o relato sem caixa de e-mail. */
  correio?: Correio
  /** Ver `EMAIL_DE_CONTATO` no config. O teste injeta os dois lados: com e sem. */
  contato?: string | undefined
}

/**
 * `POST /api/problemas` — "Reportar um problema", de adulto ou criança.
 *
 * É o canal de denúncia que a política de conteúdo gerado pelo usuário do
 * Google Play pede dentro do app. Não toca no banco: o relato vai por e-mail
 * para o contato, com o id de quem mandou (que vem do token, nunca do corpo).
 * O envio é esperado, e não disparado depois como os códigos: a tela só diz
 * "enviado" quando o e-mail saiu.
 */
export const rotasProblemas: FastifyPluginAsync<OpcoesDosProblemas> = async (app, opcoes) => {
  const correio = opcoes.correio ?? correioPadrao
  const contato = 'contato' in opcoes ? opcoes.contato : config.EMAIL_DE_CONTATO

  app.addHook('onRequest', exigeIdentidade)

  await app.register(rateLimit, {
    max: 5,
    timeWindow: '1 hour',
    errorResponseBuilder: () =>
      new ErroHttp(429, 'MUITOS_RELATOS', 'Você já mandou vários relatos agora. Tente de novo mais tarde.'),
  })

  app.post('/problemas', async (request, reply) => {
    const moradorId = request.usuarioId
    if (!moradorId) throw new SessaoInvalidaError()
    const { texto } = valida(relatoDeProblemaSchema, request.body)

    if (!contato) {
      throw new ErroHttp(503, 'RELATO_INDISPONIVEL', 'Não deu para enviar o relato agora. Tente mais tarde.')
    }

    try {
      await correio.enviaRelatoDeProblema({ para: contato, texto, moradorId }, request.log)
    } catch (erro) {
      request.log.error(
        { erro: erro instanceof Error ? erro.message : String(erro) },
        'falha ao enviar o relato de problema',
      )
      throw new ErroHttp(503, 'RELATO_NAO_ENVIADO', 'Não deu para enviar o relato agora. Tente mais tarde.')
    }

    return reply.status(202).send()
  })
}
