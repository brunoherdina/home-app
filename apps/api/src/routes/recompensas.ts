import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import {
  ajustesDaCriancaSchema,
  criarRecompensaSchema,
  editarAjustesDaCriancaSchema,
  editarRecompensaSchema,
  listaDeRecompensasSchema,
  pedidoDeTrocaSchema,
  recompensaSchema,
  saldoSchema,
  uuidSchema,
} from '@casa/contracts'
import { gravaAjustesDaCrianca, leAjustesDaCrianca, leMeusAjustes } from '../casa/ajustes.js'
import { pedeTrocaPelaCrianca } from '../casa/pelaCrianca.js'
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
import { comecaUso, pausaUso } from '../recompensas/uso.js'
import { leTroca } from '../tarefas/pedido.js'
import { valida } from './valida.js'

const parametrosComId = z.object({ id: uuidSchema })
const parametrosPelaCrianca = z.object({ id: uuidSchema, recompensaId: uuidSchema })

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

  /**
   * A troca pedida por um adulto em nome da criança, na tela "Ver como"
   * (ADR-0033). Nasce o mesmo pedido pendente, com as mesmas recusas (saldo,
   * limite do dia, obrigatórias), e um adulto libera em "Para confirmar".
   */
  app.post('/casa/criancas/:id/recompensas/:recompensaId/trocas', async (request, reply) => {
    const { id, recompensaId } = valida(parametrosPelaCrianca, request.params)
    const pedido = await request.withUser((db) => pedeTrocaPelaCrianca(db, id, recompensaId))
    return reply.status(201).send(pedidoDeTrocaSchema.parse(pedido))
  })

  /**
   * O tempo da troca liberada (ADR-0034): Começar e Pausar, quantas vezes
   * sobrar tempo. A criança, nas trocas dela; o adulto, em qualquer troca da
   * casa. Na troca sem tempo, Começar é o "Usei". A resposta é a troca com o
   * `uso` atualizado, calculado com o relógio do banco.
   */
  app.post('/trocas/:id/usos', async (request, reply) => {
    const { id } = valida(parametrosComId, request.params)
    const troca = await request.withUser(async (db) => {
      await comecaUso(db, id)
      return leTroca(db, id)
    })
    return reply.status(201).send(pedidoDeTrocaSchema.parse(troca))
  })

  app.post('/trocas/:id/pausa', async (request, reply) => {
    const { id } = valida(parametrosComId, request.params)
    const troca = await request.withUser(async (db) => {
      await pausaUso(db, id)
      return leTroca(db, id)
    })
    return reply.send(pedidoDeTrocaSchema.parse(troca))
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

  /**
   * Os ajustes de uma criança (ADR-0031): o limite de pontos por dia. Moram
   * aqui porque são regra da troca. Como o saldo, uma criança por resposta.
   */
  app.get('/eu/ajustes', async (request, reply) => {
    const ajustes = await request.withUser((db) => leMeusAjustes(db))
    return reply.send(ajustesDaCriancaSchema.parse(ajustes))
  })

  app.get('/casa/criancas/:id/ajustes', async (request, reply) => {
    const { id } = valida(parametrosComId, request.params)
    const ajustes = await request.withUser((db) => leAjustesDaCrianca(db, id))
    return reply.send(ajustesDaCriancaSchema.parse(ajustes))
  })

  app.put('/casa/criancas/:id/ajustes', async (request, reply) => {
    const { id } = valida(parametrosComId, request.params)
    const dados = valida(editarAjustesDaCriancaSchema, request.body)
    const ajustes = await request.withUser((db) => gravaAjustesDaCrianca(db, id, dados))
    return reply.send(ajustesDaCriancaSchema.parse(ajustes))
  })
}
