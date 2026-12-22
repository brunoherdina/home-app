import { and, eq, isNotNull, sql } from 'drizzle-orm'
import type {
  DetalheDaListaDeCompra,
  ItemDeCompra,
  ListaDeCompra,
} from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { leCasaDaIdentidade } from '../casa/servico.js'
import { codigoPg } from '../db/erros.js'
import { exigeAdulto } from '../db/identidade.js'
import { itensDeCompra, listasDeCompra } from '../db/schema.js'
import { ErroHttp } from '../erros.js'

/**
 * Lista de compras por lugar (ADR-0021). Quem pode o quê está nas policies de
 * 0013: a casa toda lê e adiciona item; o resto é de adulto. Este arquivo
 * traduz as recusas em respostas que dizem o que houve.
 *
 * Nada aqui sabe quem adicionou ou comprou: as tabelas não têm a coluna (§2,
 * regra 1). Não acrescente uma "só para mostrar".
 */

const JA_EXISTE = '23505'
const RECUSADO_PELA_POLICY = '42501'
const REFERENCIA_INEXISTENTE = '23503'

export class ListaNaoEncontradaError extends ErroHttp {
  constructor() {
    super(404, 'LISTA_NAO_ENCONTRADA', 'Essa lista não existe mais.')
  }
}

export class ItemNaoEncontradoError extends ErroHttp {
  constructor() {
    super(404, 'ITEM_NAO_ENCONTRADO', 'Esse item não está mais na lista.')
  }
}

class ListaRepetidaError extends ErroHttp {
  constructor() {
    super(409, 'LISTA_REPETIDA', 'Já tem uma lista com esse nome.')
  }
}

/**
 * Tarefa de outra casa (a policy recusa) e tarefa que não existe (a FK recusa)
 * são a mesma resposta, como o responsável em `tarefas/servico.ts`.
 */
class TarefaInvalidaError extends ErroHttp {
  constructor() {
    super(422, 'TAREFA_INVALIDA', 'Essa tarefa não é da sua casa.')
  }
}

function traduzErroDaLista(erro: unknown): never {
  const codigo = codigoPg(erro)
  if (codigo === JA_EXISTE) throw new ListaRepetidaError()
  if (codigo === RECUSADO_PELA_POLICY || codigo === REFERENCIA_INEXISTENTE) {
    throw new TarefaInvalidaError()
  }
  throw erro
}

type LinhaDaLista = { id: string; nome: string; tarefa_id: string | null; faltam: number | string }

function listaParaContrato(linha: LinhaDaLista): ListaDeCompra {
  return {
    id: linha.id,
    nome: linha.nome,
    tarefaId: linha.tarefa_id,
    faltam: Number(linha.faltam),
  }
}

type LinhaDoItem = {
  id: string
  listaId: string
  nome: string
  quantidade: string | null
  compradoEm: Date | null
}

function itemParaContrato(linha: LinhaDoItem): ItemDeCompra {
  return {
    id: linha.id,
    listaId: linha.listaId,
    nome: linha.nome,
    quantidade: linha.quantidade,
    compradoEm: linha.compradoEm?.toISOString() ?? null,
  }
}

const colunasDoItem = {
  id: itensDeCompra.id,
  listaId: itensDeCompra.listaId,
  nome: itensDeCompra.nome,
  quantidade: itensDeCompra.quantidade,
  compradoEm: itensDeCompra.compradoEm,
}

/**
 * As listas da casa, na ordem em que nasceram, com quantos itens faltam. A
 * contagem é por LISTA, nunca por pessoa: não há pessoa para agrupar.
 */
async function selecionaListas(db: CasaDb, id?: string): Promise<ListaDeCompra[]> {
  const filtro = id ? sql`where l.id = ${id}` : sql``
  const { rows } = await db.execute<LinhaDaLista>(sql`
    select l.id, l.nome, l.tarefa_id,
           count(i.id) filter (where i.comprado_em is null) as faltam
      from ${listasDeCompra} l
      left join ${itensDeCompra} i on i.lista_id = l.id
      ${filtro}
     group by l.id
     order by l.criado_em asc, l.id asc
  `)
  return rows.map(listaParaContrato)
}

export function listaListas(db: CasaDb): Promise<ListaDeCompra[]> {
  return selecionaListas(db)
}

async function leLista(db: CasaDb, id: string): Promise<ListaDeCompra> {
  const [lista] = await selecionaListas(db, id)
  if (!lista) throw new ListaNaoEncontradaError()
  return lista
}

export async function criaLista(
  db: CasaDb,
  dados: { nome: string; tarefaId: string | null },
): Promise<ListaDeCompra> {
  // Sem casa, a policy recusaria com 42501 e a resposta diria "tarefa
  // inválida" para quem nem pediu tarefa. Explícito, como em `criaTarefa`.
  if (!(await leCasaDaIdentidade(db))) {
    throw new ErroHttp(409, 'SEM_CASA', 'Primeiro crie ou entre numa casa. Depois dá para criar uma lista.')
  }
  await exigeAdulto(db)
  try {
    // SQL cru com as colunas que casa_app pode escrever (0013): o INSERT do
    // Drizzle mandaria `default` para todas, e coluna sem grant é recusada.
    const { rows } = await db.execute<{ id: string; nome: string; tarefa_id: string | null }>(sql`
      insert into ${listasDeCompra} ("casa_id", "nome", "tarefa_id")
      values (casa_atual(), ${dados.nome}, ${dados.tarefaId})
      returning id, nome, tarefa_id
    `)
    const linha = rows[0]
    if (!linha) throw new Error('INSERT em listas_de_compra não devolveu a linha')
    return listaParaContrato({ ...linha, faltam: 0 })
  } catch (erro) {
    traduzErroDaLista(erro)
  }
}

export async function editaLista(
  db: CasaDb,
  id: string,
  dados: { nome: string; tarefaId: string | null },
): Promise<ListaDeCompra> {
  await exigeAdulto(db)
  let alterada: { id: string } | undefined
  try {
    ;[alterada] = await db
      .update(listasDeCompra)
      .set({ nome: dados.nome, tarefaId: dados.tarefaId })
      .where(eq(listasDeCompra.id, id))
      .returning({ id: listasDeCompra.id })
  } catch (erro) {
    traduzErroDaLista(erro)
  }
  if (!alterada) throw new ListaNaoEncontradaError()
  return leLista(db, id)
}

/** Apagar a lista leva os itens junto (cascade). */
export async function apagaLista(db: CasaDb, id: string): Promise<void> {
  await exigeAdulto(db)
  const apagadas = await db
    .delete(listasDeCompra)
    .where(eq(listasDeCompra.id, id))
    .returning({ id: listasDeCompra.id })
  if (apagadas.length === 0) throw new ListaNaoEncontradaError()
}

/**
 * A lista com os itens. Os que faltam primeiro, na ordem em que entraram (quem
 * está no mercado lê de cima para baixo); os comprados depois, o mais recente
 * no topo, para desmarcar o que foi tocado sem querer.
 */
export async function leDetalhe(db: CasaDb, id: string): Promise<DetalheDaListaDeCompra> {
  const lista = await leLista(db, id)
  const itens = await db
    .select(colunasDoItem)
    .from(itensDeCompra)
    .where(eq(itensDeCompra.listaId, id))
    .orderBy(
      sql`${itensDeCompra.compradoEm} is not null`,
      sql`${itensDeCompra.compradoEm} desc`,
      itensDeCompra.criadoEm,
      itensDeCompra.id,
    )
  return { ...lista, itens: itens.map(itemParaContrato) }
}

/** Qualquer morador, criança inclusive: "acabou o leite" (ADR-0021). */
export async function adicionaItem(
  db: CasaDb,
  listaId: string,
  dados: { nome: string; quantidade: string | null },
): Promise<ItemDeCompra> {
  // Lista de outra casa é invisível e vira o mesmo 404 de lista inexistente.
  await leLista(db, listaId)
  try {
    const { rows } = await db.execute<{
      id: string
      lista_id: string
      nome: string
      quantidade: string | null
      comprado_em: Date | string | null
    }>(sql`
      insert into ${itensDeCompra} ("casa_id", "lista_id", "nome", "quantidade")
      values (casa_atual(), ${listaId}, ${dados.nome}, ${dados.quantidade})
      returning id, lista_id, nome, quantidade, comprado_em
    `)
    const linha = rows[0]
    if (!linha) throw new Error('INSERT em itens_de_compra não devolveu a linha')
    return itemParaContrato({
      id: linha.id,
      listaId: linha.lista_id,
      nome: linha.nome,
      quantidade: linha.quantidade,
      compradoEm: linha.comprado_em === null ? null : new Date(linha.comprado_em),
    })
  } catch (erro) {
    // A lista sumiu entre a leitura e o INSERT (outro adulto apagou).
    const codigo = codigoPg(erro)
    if (codigo === RECUSADO_PELA_POLICY || codigo === REFERENCIA_INEXISTENTE) {
      throw new ListaNaoEncontradaError()
    }
    throw erro
  }
}

/**
 * Marcar e desmarcar. Idempotente: marcar o que já está marcado mantém a hora
 * da primeira vez, e quem tocou duas vezes não muda a ordem da lista.
 */
export async function marcaComprado(
  db: CasaDb,
  listaId: string,
  itemId: string,
  comprado: boolean,
): Promise<ItemDeCompra> {
  await exigeAdulto(db)
  const [item] = await db
    .update(itensDeCompra)
    .set({
      compradoEm: comprado ? sql`coalesce(${itensDeCompra.compradoEm}, now())` : null,
    })
    .where(and(eq(itensDeCompra.id, itemId), eq(itensDeCompra.listaId, listaId)))
    .returning(colunasDoItem)
  if (!item) throw new ItemNaoEncontradoError()
  return itemParaContrato(item)
}

export async function apagaItem(db: CasaDb, listaId: string, itemId: string): Promise<void> {
  await exigeAdulto(db)
  const apagados = await db
    .delete(itensDeCompra)
    .where(and(eq(itensDeCompra.id, itemId), eq(itensDeCompra.listaId, listaId)))
    .returning({ id: itensDeCompra.id })
  if (apagados.length === 0) throw new ItemNaoEncontradoError()
}

/** "Limpar comprados": apaga os marcados; os que faltam ficam. */
export async function limpaComprados(db: CasaDb, listaId: string): Promise<void> {
  await exigeAdulto(db)
  await leLista(db, listaId)
  await db
    .delete(itensDeCompra)
    .where(and(eq(itensDeCompra.listaId, listaId), isNotNull(itensDeCompra.compradoEm)))
}
