import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import {
  compartilhamentoSchema,
  conclusaoSchema,
  concluirTarefaSchema,
  criarTarefaSchema,
  editarTarefaSchema,
  listaDeTarefasSchema,
  marcasDaCasaSchema,
  minhaPreferenciaSchema,
  minhasPreferenciasSchema,
  pedidoSchema,
  pontosDaCasaSchema,
  tarefaSchema,
  uuidSchema,
} from '@casa/contracts'
import { pedeConclusaoPelaCrianca } from '../casa/pelaCrianca.js'
import { papelDaTransacao } from '../db/identidade.js'
import { exigeIdentidade } from '../plugins/exigeIdentidade.js'
import { pedeConclusao } from '../tarefas/pedido.js'
import { concluiTarefa, lePontosDaCasa } from '../tarefas/conclusao.js'
import { gravaMinhaPreferencia, leMinhaPreferencia, leMinhasPreferencias } from '../tarefas/preferencia.js'
import {
  gravaCompartilhamentoDaCrianca,
  gravaMeuCompartilhamento,
  leCompartilhamentoDaCrianca,
  leMarcasDaCasa,
  leMeuCompartilhamento,
} from '../tarefas/marcasDaCasa.js'
import { apagaTarefa, criaTarefa, editaTarefa, listaTarefas } from '../tarefas/servico.js'
import { valida } from './valida.js'

const parametrosDeTarefa = z.object({ id: uuidSchema })
const parametrosPelaCrianca = z.object({ id: uuidSchema, tarefaId: uuidSchema })

/**
 * Tarefas da casa (Épico 2): listar (story 5), o CRUD (story 4), concluir
 * (story 6) e os pontos que as conclusões somam (story 7).
 *
 * Nenhum handler confere se a tarefa é da casa de quem pede, nem se o
 * responsável é morador dela: quem decide é a policy (ADR-0002), e o serviço
 * só traduz a recusa em 404/422. O que se valida aqui é FORMA (ADR-0009).
 */
export const rotasTarefas: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', exigeIdentidade)

  app.get('/tarefas', async (request, reply) => {
    const lista = await request.withUser((db) => listaTarefas(db))
    return reply.send(listaDeTarefasSchema.parse(lista))
  })

  app.post('/tarefas', async (request, reply) => {
    const dados = valida(criarTarefaSchema, request.body)
    const tarefa = await request.withUser((db) => criaTarefa(db, dados))
    return reply.status(201).send(tarefaSchema.parse(tarefa))
  })

  app.patch('/tarefas/:id', async (request, reply) => {
    const { id } = valida(parametrosDeTarefa, request.params)
    const dados = valida(editarTarefaSchema, request.body)
    const tarefa = await request.withUser((db) => editaTarefa(db, id, dados))
    return reply.send(tarefaSchema.parse(tarefa))
  })

  app.delete('/tarefas/:id', async (request, reply) => {
    const { id } = valida(parametrosDeTarefa, request.params)
    await request.withUser((db) => apagaTarefa(db, id))
    return reply.status(204).send()
  })

  /**
   * A MINHA marca numa tarefa: "curto", "detesto" ou `null` (ADR-0035). Não
   * existe rota que leia a marca de outra pessoa, nem uma contagem por
   * tarefa — e a policy de `preferencias` (0024) recusaria de qualquer jeito.
   */
  app.get('/tarefas/:id/preferencia', async (request, reply) => {
    const { id } = valida(parametrosDeTarefa, request.params)
    const preferencia = await request.withUser((db) => leMinhaPreferencia(db, id))
    return reply.send(minhaPreferenciaSchema.parse(preferencia))
  })

  app.put('/tarefas/:id/preferencia', async (request, reply) => {
    const { id } = valida(parametrosDeTarefa, request.params)
    const dados = valida(minhaPreferenciaSchema, request.body)
    const preferencia = await request.withUser((db) => gravaMinhaPreferencia(db, id, dados))
    return reply.send(minhaPreferenciaSchema.parse(preferencia))
  })

  /** Todas as MINHAS marcas, para ordenar as Livres (ADR-0035, fatia 3). */
  app.get('/eu/preferencias', async (request, reply) => {
    const minhas = await request.withUser((db) => leMinhasPreferencias(db))
    return reply.send(minhasPreferenciasSchema.parse(minhas))
  })

  /**
   * Quem vê as marcas (ADR-0037). As marcas de outras pessoas numa tarefa, só
   * as que a RLS deixa um adulto ver; a minha chave; e a chave de uma criança,
   * que um adulto liga.
   */
  app.get('/tarefas/:id/marcas', async (request, reply) => {
    const { id } = valida(parametrosDeTarefa, request.params)
    const marcas = await request.withUser((db) => leMarcasDaCasa(db, id))
    return reply.send(marcasDaCasaSchema.parse(marcas))
  })

  app.get('/eu/compartilhamento', async (request, reply) => {
    const compartilhamento = await request.withUser((db) => leMeuCompartilhamento(db))
    return reply.send(compartilhamentoSchema.parse(compartilhamento))
  })

  app.put('/eu/compartilhamento', async (request, reply) => {
    const dados = valida(compartilhamentoSchema, request.body)
    const compartilhamento = await request.withUser((db) => gravaMeuCompartilhamento(db, dados))
    return reply.send(compartilhamentoSchema.parse(compartilhamento))
  })

  app.get('/casa/criancas/:id/compartilhamento', async (request, reply) => {
    const { id } = valida(parametrosDeTarefa, request.params)
    const compartilhamento = await request.withUser((db) => leCompartilhamentoDaCrianca(db, id))
    return reply.send(compartilhamentoSchema.parse(compartilhamento))
  })

  app.put('/casa/criancas/:id/compartilhamento', async (request, reply) => {
    const { id } = valida(parametrosDeTarefa, request.params)
    const dados = valida(compartilhamentoSchema, request.body)
    const compartilhamento = await request.withUser((db) => gravaCompartilhamentoDaCrianca(db, id, dados))
    return reply.send(compartilhamentoSchema.parse(compartilhamento))
  })

  /**
   * Concluir (story 6). O corpo passa pelo schema só para descartar o que
   * vier — `{ pontos: 99 }` é ignorado, não recusado (`concluirTarefaSchema`).
   * Corpo ausente vale como `{}`: não há nada a dizer além da URL e da sessão.
   */
  app.post('/tarefas/:id/conclusoes', async (request, reply) => {
    const { id } = valida(parametrosDeTarefa, request.params)
    valida(concluirTarefaSchema, request.body ?? {})
    const resultado = await request.withUser(async (db) =>
      (await papelDaTransacao(db)) === 'crianca'
        ? ({ tipo: 'pedido', pedido: await pedeConclusao(db, id) } as const)
        : ({ tipo: 'conclusao', conclusao: await concluiTarefa(db, id) } as const),
    )

    // Criança: 202, porque nada foi concluído ainda — nasceu um pedido que
    // espera um adulto (ADR-0019). Adulto: 201 com a conclusão, como sempre.
    if (resultado.tipo === 'pedido') return reply.status(202).send(pedidoSchema.parse(resultado.pedido))
    return reply.status(201).send(conclusaoSchema.parse(resultado.conclusao))
  })

  /**
   * O "Fiz" da criança feito por um adulto, na tela "Ver como" (ADR-0033). O
   * mesmo pedido pendente que nasce no aparelho dela, e com a mesma resposta
   * (202): um adulto ainda confirma em "Para confirmar".
   */
  app.post('/casa/criancas/:id/tarefas/:tarefaId/conclusoes', async (request, reply) => {
    const { id, tarefaId } = valida(parametrosPelaCrianca, request.params)
    valida(concluirTarefaSchema, request.body ?? {})
    const pedido = await request.withUser((db) => pedeConclusaoPelaCrianca(db, id, tarefaId))
    return reply.status(202).send(pedidoSchema.parse(pedido))
  })

  /**
   * Os pontos (story 7). Mora aqui e não em `routes/casas.ts` apesar do
   * caminho: é leitura de `conclusoes`, e o serviço é o mesmo de concluir.
   * `pontosDaCasaSchema` é `strictObject` — um campo a mais na resposta, como
   * um breakdown por pessoa, derruba o parse em vez de sair para o app.
   */
  app.get('/casa/pontos', async (request, reply) => {
    const pontos = await request.withUser((db) => lePontosDaCasa(db))
    return reply.send(pontosDaCasaSchema.parse(pontos))
  })
}
