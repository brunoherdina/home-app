import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import {
  criarListaDeCompraSchema,
  detalheDaListaDeCompraSchema,
  editarListaDeCompraSchema,
  itemDeCompraSchema,
  listaDeCompraSchema,
  listasDeCompraSchema,
  novoItemDeCompraSchema,
  uuidSchema,
} from '@casa/contracts'
import { exigeIdentidade } from '../plugins/exigeIdentidade.js'
import {
  adicionaItem,
  apagaItem,
  apagaLista,
  criaLista,
  editaLista,
  leDetalhe,
  limpaComprados,
  listaListas,
  marcaComprado,
} from '../compras/servico.js'
import { valida } from './valida.js'

const parametrosDaLista = z.object({ id: uuidSchema })
const parametrosDoItem = z.object({ id: uuidSchema, itemId: uuidSchema })

/**
 * `/api/compras` — listas de compras por lugar (ADR-0021).
 *
 * Marcar comprado é PUT/DELETE num sub-recurso `compra`, e não PATCH no item:
 * a única coisa que muda num item é se ele foi comprado, e o cliente não
 * escolhe a hora (o servidor grava `now()`).
 */
export const rotasCompras: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', exigeIdentidade)

  app.get('/compras', async (request, reply) => {
    const listas = await request.withUser((db) => listaListas(db))
    return reply.send(listasDeCompraSchema.parse(listas))
  })

  app.post('/compras', async (request, reply) => {
    const dados = valida(criarListaDeCompraSchema, request.body)
    const lista = await request.withUser((db) => criaLista(db, dados))
    return reply.status(201).send(listaDeCompraSchema.parse(lista))
  })

  app.get('/compras/:id', async (request, reply) => {
    const { id } = valida(parametrosDaLista, request.params)
    const detalhe = await request.withUser((db) => leDetalhe(db, id))
    return reply.send(detalheDaListaDeCompraSchema.parse(detalhe))
  })

  app.patch('/compras/:id', async (request, reply) => {
    const { id } = valida(parametrosDaLista, request.params)
    const dados = valida(editarListaDeCompraSchema, request.body)
    const lista = await request.withUser((db) => editaLista(db, id, dados))
    return reply.send(listaDeCompraSchema.parse(lista))
  })

  app.delete('/compras/:id', async (request, reply) => {
    const { id } = valida(parametrosDaLista, request.params)
    await request.withUser((db) => apagaLista(db, id))
    return reply.status(204).send()
  })

  app.post('/compras/:id/itens', async (request, reply) => {
    const { id } = valida(parametrosDaLista, request.params)
    const dados = valida(novoItemDeCompraSchema, request.body)
    const item = await request.withUser((db) => adicionaItem(db, id, dados))
    return reply.status(201).send(itemDeCompraSchema.parse(item))
  })

  app.put('/compras/:id/itens/:itemId/compra', async (request, reply) => {
    const { id, itemId } = valida(parametrosDoItem, request.params)
    const item = await request.withUser((db) => marcaComprado(db, id, itemId, true))
    return reply.send(itemDeCompraSchema.parse(item))
  })

  app.delete('/compras/:id/itens/:itemId/compra', async (request, reply) => {
    const { id, itemId } = valida(parametrosDoItem, request.params)
    const item = await request.withUser((db) => marcaComprado(db, id, itemId, false))
    return reply.send(itemDeCompraSchema.parse(item))
  })

  app.delete('/compras/:id/itens/:itemId', async (request, reply) => {
    const { id, itemId } = valida(parametrosDoItem, request.params)
    await request.withUser((db) => apagaItem(db, id, itemId))
    return reply.status(204).send()
  })

  app.delete('/compras/:id/comprados', async (request, reply) => {
    const { id } = valida(parametrosDaLista, request.params)
    await request.withUser((db) => limpaComprados(db, id))
    return reply.status(204).send()
  })
}
