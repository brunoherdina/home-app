import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import {
  criarRecompensaSchema,
  editarRecompensaSchema,
  listaDeRecompensasSchema,
  pedidoDeTrocaSchema,
  recompensaSchema,
  saldoSchema,
  uuidSchema,
} from '@casa/contracts'
import { exigeIdentidade } from '../plugins/exigeIdentidade.js'
import {
  criaRecompensa,
  editaRecompensa,
  leMeuSaldo,
  leSaldoDaCrianca,
  listaRecompensas,
  pedeTroca,
  removeRecompensa,
} from '../recompensas/servico.js'
import { valida } from './valida.js'

const parametrosComId = z.object({ id: uuidSchema })

/**
 * Recompensas e trocas da criança (ADR-0022).
 *
 * O saldo tem duas portas e nenhuma devolve lista: `/eu/saldo` (a criança, o
 * dela) e `/casa/criancas/:id/saldo` (um adulto, de UMA criança). O
 * `saldoSchema` é `strictObject`: resposta com campo a mais é reprovada.
 */
export const rotasRecompensas: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', exigeIdentidade)

  app.get('/recompensas', async (request, reply) => {
    const lista = await request.withUser((db) => listaRecompensas(db))
    return reply.send(listaDeRecompensasSchema.parse(lista))
  })

  app.post('/recompensas', async (request, reply) => {
    const dados = valida(criarRecompensaSchema, request.body)
    const recompensa = await request.withUser((db) => criaRecompensa(db, dados))
    return reply.status(201).send(recompensaSchema.parse(recompensa))
  })

  app.patch('/recompensas/:id', async (request, reply) => {
    const { id } = valida(parametrosComId, request.params)
    const dados = valida(editarRecompensaSchema, request.body)
    const recompensa = await request.withUser((db) => editaRecompensa(db, id, dados))
    return reply.send(recompensaSchema.parse(recompensa))
  })

  /** Remover: some das listas; trocas já pedidas ficam como estão (ver o serviço). */
  app.delete('/recompensas/:id', async (request, reply) => {
    const { id } = valida(parametrosComId, request.params)
    await request.withUser((db) => removeRecompensa(db, id))
    return reply.status(204).send()
  })

  /** A criança pede a troca; nasce um pedido pendente para um adulto liberar. */
  app.post('/recompensas/:id/trocas', async (request, reply) => {
    const { id } = valida(parametrosComId, request.params)
    const pedido = await request.withUser((db) => pedeTroca(db, id))
    return reply.status(201).send(pedidoDeTrocaSchema.parse(pedido))
  })

  app.get('/eu/saldo', async (request, reply) => {
    const saldo = await request.withUser((db) => leMeuSaldo(db))
    return reply.send(saldoSchema.parse(saldo))
  })

  app.get('/casa/criancas/:id/saldo', async (request, reply) => {
    const { id } = valida(parametrosComId, request.params)
    const saldo = await request.withUser((db) => leSaldoDaCrianca(db, id))
    return reply.send(saldoSchema.parse(saldo))
  })
}
