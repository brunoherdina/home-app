import type { FastifyPluginAsync } from 'fastify'
import { esquecerAparelhoSchema, guardarAparelhoSchema } from '@casa/contracts'
import { esqueceAparelho, guardaAparelho } from '../lembretes/aparelho.js'
import { exigeIdentidade } from '../plugins/exigeIdentidade.js'
import { valida } from './valida.js'

/**
 * `/api/eu/aparelho` — ligar e desligar os lembretes DESTE celular (ADR-0043).
 * O endereço de entrega vai no corpo, e não na URL, para não parar no log de
 * acesso. Quem manda os avisos é o worker, não a API.
 */
export const rotasLembretes: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', exigeIdentidade)

  app.put('/eu/aparelho', async (request, reply) => {
    const dados = valida(guardarAparelhoSchema, request.body)
    await request.withUser((db) => guardaAparelho(db, dados))
    return reply.status(204).send()
  })

  app.delete('/eu/aparelho', async (request, reply) => {
    const dados = valida(esquecerAparelhoSchema, request.body)
    await request.withUser((db) => esqueceAparelho(db, dados))
    return reply.status(204).send()
  })
}
