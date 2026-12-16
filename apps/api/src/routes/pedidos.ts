import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { filtroDePedidosSchema, listaDePedidosSchema, pedidoSchema, uuidSchema } from '@casa/contracts'
import { exigeIdentidade } from '../plugins/exigeIdentidade.js'
import { aprovaPedido, listaPedidos, recusaPedido } from '../tarefas/pedido.js'
import { valida } from './valida.js'

const parametrosDePedido = z.object({ id: uuidSchema })

/**
 * `/api/pedidos` — o que a criança fez e espera um adulto confirmar (ADR-0019).
 *
 * Aprovar e recusar são POST em sub-recursos, e não PATCH no estado: o cliente
 * não escolhe o estado nem quem decidiu — cada rota é uma decisão com nome, e
 * a assinatura sai da identidade da transação.
 */
export const rotasPedidos: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', exigeIdentidade)

  app.get('/pedidos', async (request, reply) => {
    const { estado } = valida(filtroDePedidosSchema, request.query)
    const lista = await request.withUser((db) => listaPedidos(db, estado))
    return reply.send(listaDePedidosSchema.parse(lista))
  })

  app.post('/pedidos/:id/aprovacao', async (request, reply) => {
    const { id } = valida(parametrosDePedido, request.params)
    const pedido = await request.withUser((db) => aprovaPedido(db, id))
    return reply.send(pedidoSchema.parse(pedido))
  })

  app.post('/pedidos/:id/recusa', async (request, reply) => {
    const { id } = valida(parametrosDePedido, request.params)
    const pedido = await request.withUser((db) => recusaPedido(db, id))
    return reply.send(pedidoSchema.parse(pedido))
  })
}
