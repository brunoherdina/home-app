import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sql } from 'drizzle-orm'
import * as schema from '../db/schema.js'
import { itensDeCompra, listasDeCompra } from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { criaCasa } from '../casa/servico.js'
import { criaCrianca } from '../casa/crianca.js'
import { apagaTarefa, criaTarefa } from '../tarefas/servico.js'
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
} from './servico.js'

/**
 * Lista de compras contra o Postgres de verdade (ADR-0021).
 *
 * Como em `pedido.integracao.test.ts`, parte das provas escreve direto na
 * tabela, por fora do serviço: quem recusa a criança e a outra casa é a
 * policy de 0013, e o `exigeAdulto` só melhora a mensagem.
 */
const URL_APP = process.env.DATABASE_URL
if (!URL_APP) {
  throw new Error(
    'DATABASE_URL ausente. Os testes de integração precisam de infra/.env e do banco de pé (npm run db:up).',
  )
}

const pool = new pg.Pool({ connectionString: URL_APP, max: 4 })

/** Superusuário: FORCE RLS sujeita até o dono às policies. Só semeia, confere e limpa. */
const admin = new pg.Pool({
  host: 'localhost',
  port: Number(process.env.POSTGRES_PORT ?? 5433),
  database: process.env.POSTGRES_DB,
  user: process.env.POSTGRES_SUPERUSER,
  password: process.env.POSTGRES_SUPERUSER_PASSWORD,
  max: 2,
})

const DOMINIO = '@compras.casa.test'
let contador = 0

async function novaConta(apelido: string): Promise<string> {
  const { rows } = await admin.query<{ id: string }>(
    `insert into moradores (apelido, cor, email) values ($1, 'moss', $2) returning id`,
    [apelido, `c${Date.now()}-${contador++}${DOMINIO}`],
  )
  return rows[0]!.id
}

/** Espelha o `withUser` (ADR-0002): mesmo role, mesma injeção de identidade. */
async function comoApp<T>(moradorId: string, fn: (db: CasaDb) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SET LOCAL ROLE casa_app')
    await client.query("select set_config('app.current_user_id', $1, true)", [moradorId])
    const resultado = await fn(drizzle(client, { schema }))
    await client.query('COMMIT')
    return resultado
  } catch (erro) {
    await client.query('ROLLBACK').catch(() => {})
    throw erro
  } finally {
    client.release()
  }
}

async function erroDe(promessa: Promise<unknown>): Promise<unknown> {
  try {
    await promessa
  } catch (erro) {
    return erro
  }
  throw new Error('era para ter falhado')
}

/** Uma casa com a adulta Ana e a criança Lia. */
async function casaComCrianca(nome = 'Casa das Compras') {
  const ana = await novaConta('Ana')
  const casa = await comoApp(ana, (db) => criaCasa(db, { nome, tipo: 'familia' }))
  const lia = await comoApp(ana, (db) => criaCrianca(db, { apelido: 'Lia', cor: 'coral', souResponsavel: true }))
  return { ana, lia: lia.id, casa }
}

async function limpa() {
  const { rows } = await admin.query<{ casa_id: string }>(
    `select distinct casa_id from moradores where email like $1 and casa_id is not null`,
    [`%${DOMINIO}`],
  )
  const casasIds = rows.map((r) => r.casa_id)
  if (casasIds.length > 0) {
    await admin.query(`delete from moradores where papel = 'crianca' and casa_id = any($1::uuid[])`, [casasIds])
  }
  await admin.query(`update moradores set casa_id = null where email like $1`, [`%${DOMINIO}`])
  if (casasIds.length > 0) await admin.query(`delete from casas where id = any($1::uuid[])`, [casasIds])
  await admin.query(`delete from moradores where email like $1`, [`%${DOMINIO}`])
}

beforeAll(limpa)
afterAll(async () => {
  await limpa()
  await Promise.all([pool.end(), admin.end()])
})

describe('listas por lugar', () => {
  it('adulto cria a Padaria e o Mercado; a lista diz quantos itens faltam', async () => {
    const { ana } = await casaComCrianca()
    const padaria = await comoApp(ana, (db) => criaLista(db, { nome: 'Padaria', tarefaId: null }))
    const mercado = await comoApp(ana, (db) => criaLista(db, { nome: 'Mercado', tarefaId: null }))
    await comoApp(ana, (db) => adicionaItem(db, mercado.id, { nome: 'Arroz', quantidade: '5 kg' }))
    await comoApp(ana, (db) => adicionaItem(db, mercado.id, { nome: 'Feijão', quantidade: null }))

    const listas = await comoApp(ana, (db) => listaListas(db))
    expect(listas).toEqual([
      { id: padaria.id, nome: 'Padaria', tarefaId: null, faltam: 0 },
      { id: mercado.id, nome: 'Mercado', tarefaId: null, faltam: 2 },
    ])
  })

  it('o mesmo lugar duas vezes na casa é recusado, mesmo com outra caixa', async () => {
    const { ana } = await casaComCrianca()
    await comoApp(ana, (db) => criaLista(db, { nome: 'Padaria', tarefaId: null }))
    expect(await erroDe(comoApp(ana, (db) => criaLista(db, { nome: 'padaria', tarefaId: null })))).toMatchObject({
      codigo: 'LISTA_REPETIDA',
    })
  })

  it('lista liga a uma tarefa da casa; a de outra casa é recusada pela policy', async () => {
    const { ana } = await casaComCrianca()
    const outra = await casaComCrianca('Outra casa')
    const daAna = await comoApp(ana, (db) => criaTarefa(db, { titulo: 'Compras da semana', peso: 3, modo: 'aberta', responsavelId: null, bonusDetestada: false, recorrencia: 'recorrente', prazo: null, obrigatoria: false, diasDaSemana: null, inicio: null, fim: null }))
    const deFora = await comoApp(outra.ana, (db) => criaTarefa(db, { titulo: 'Mercado deles', peso: 1, modo: 'aberta', responsavelId: null, bonusDetestada: false, recorrencia: 'recorrente', prazo: null, obrigatoria: false, diasDaSemana: null, inicio: null, fim: null }))

    const lista = await comoApp(ana, (db) => criaLista(db, { nome: 'Mercado', tarefaId: daAna.id }))
    expect(lista.tarefaId).toBe(daAna.id)
    expect(
      await erroDe(comoApp(ana, (db) => criaLista(db, { nome: 'Feira', tarefaId: deFora.id }))),
    ).toMatchObject({ codigo: 'TAREFA_INVALIDA' })
    expect(
      await erroDe(comoApp(ana, (db) => editaLista(db, lista.id, { nome: 'Mercado', tarefaId: deFora.id }))),
    ).toMatchObject({ codigo: 'TAREFA_INVALIDA' })
  })

  it('apagar a tarefa desfaz a ligação e mantém a lista', async () => {
    const { ana } = await casaComCrianca()
    const tarefa = await comoApp(ana, (db) => criaTarefa(db, { titulo: 'Compras da semana', peso: 3, modo: 'aberta', responsavelId: null, bonusDetestada: false, recorrencia: 'recorrente', prazo: null, obrigatoria: false, diasDaSemana: null, inicio: null, fim: null }))
    const lista = await comoApp(ana, (db) => criaLista(db, { nome: 'Mercado', tarefaId: tarefa.id }))
    await comoApp(ana, (db) => apagaTarefa(db, tarefa.id))
    const detalhe = await comoApp(ana, (db) => leDetalhe(db, lista.id))
    expect(detalhe.tarefaId).toBeNull()
  })

  it('renomear e apagar; apagar leva os itens junto', async () => {
    const { ana } = await casaComCrianca()
    const lista = await comoApp(ana, (db) => criaLista(db, { nome: 'Farmacia', tarefaId: null }))
    await comoApp(ana, (db) => adicionaItem(db, lista.id, { nome: 'Pasta de dente', quantidade: null }))
    expect((await comoApp(ana, (db) => editaLista(db, lista.id, { nome: 'Farmácia', tarefaId: null }))).nome).toBe('Farmácia')

    await comoApp(ana, (db) => apagaLista(db, lista.id))
    const { rows } = await admin.query(`select count(*)::int as n from itens_de_compra where lista_id = $1`, [lista.id])
    expect(rows[0]).toEqual({ n: 0 })
    expect(await erroDe(comoApp(ana, (db) => leDetalhe(db, lista.id)))).toMatchObject({ codigo: 'LISTA_NAO_ENCONTRADA' })
  })
})

describe('itens', () => {
  it('comprar, desmarcar o pão de todo dia e limpar comprados', async () => {
    const { ana } = await casaComCrianca()
    const lista = await comoApp(ana, (db) => criaLista(db, { nome: 'Padaria', tarefaId: null }))
    const pao = await comoApp(ana, (db) => adicionaItem(db, lista.id, { nome: 'Pão', quantidade: '6' }))
    const leite = await comoApp(ana, (db) => adicionaItem(db, lista.id, { nome: 'Leite', quantidade: null }))
    expect(pao.compradoEm).toBeNull()

    const comprado = await comoApp(ana, (db) => marcaComprado(db, lista.id, pao.id, true))
    expect(comprado.compradoEm).not.toBeNull()
    // Marcar de novo não muda a hora: quem tocou duas vezes não reordena a lista.
    const deNovo = await comoApp(ana, (db) => marcaComprado(db, lista.id, pao.id, true))
    expect(deNovo.compradoEm).toBe(comprado.compradoEm)

    const detalhe = await comoApp(ana, (db) => leDetalhe(db, lista.id))
    expect(detalhe.faltam).toBe(1)
    expect(detalhe.itens.map((i) => i.nome)).toEqual(['Leite', 'Pão'])

    // Amanhã tem pão de novo: desmarcar devolve o item para a lista.
    await comoApp(ana, (db) => marcaComprado(db, lista.id, pao.id, false))
    expect((await comoApp(ana, (db) => leDetalhe(db, lista.id))).faltam).toBe(2)

    await comoApp(ana, (db) => marcaComprado(db, lista.id, leite.id, true))
    await comoApp(ana, (db) => limpaComprados(db, lista.id))
    expect((await comoApp(ana, (db) => leDetalhe(db, lista.id))).itens.map((i) => i.nome)).toEqual(['Pão'])

    await comoApp(ana, (db) => apagaItem(db, lista.id, pao.id))
    expect((await comoApp(ana, (db) => leDetalhe(db, lista.id))).itens).toEqual([])
  })

  it('item de uma lista não é marcado pelo caminho de outra', async () => {
    const { ana } = await casaComCrianca()
    const padaria = await comoApp(ana, (db) => criaLista(db, { nome: 'Padaria', tarefaId: null }))
    const mercado = await comoApp(ana, (db) => criaLista(db, { nome: 'Mercado', tarefaId: null }))
    const pao = await comoApp(ana, (db) => adicionaItem(db, padaria.id, { nome: 'Pão', quantidade: null }))
    expect(await erroDe(comoApp(ana, (db) => marcaComprado(db, mercado.id, pao.id, true)))).toMatchObject({
      codigo: 'ITEM_NAO_ENCONTRADO',
    })
  })

  it('item novo não nasce comprado, nem por fora do serviço', async () => {
    const { ana } = await casaComCrianca()
    const lista = await comoApp(ana, (db) => criaLista(db, { nome: 'Mercado', tarefaId: null }))
    const erro = await erroDe(
      comoApp(ana, (db) =>
        db.execute(sql`insert into itens_de_compra (casa_id, lista_id, nome, comprado_em) values (casa_atual(), ${lista.id}, 'x', now())`),
      ),
    )
    expect(codigoPg(erro)).toBe('42501')
  })
})

describe('a criança na lista', () => {
  it('vê as listas e adiciona item', async () => {
    const { ana, lia } = await casaComCrianca()
    const lista = await comoApp(ana, (db) => criaLista(db, { nome: 'Mercado', tarefaId: null }))
    const item = await comoApp(lia, (db) => adicionaItem(db, lista.id, { nome: 'Leite', quantidade: null }))
    expect(item.nome).toBe('Leite')
    expect((await comoApp(lia, (db) => listaListas(db)))[0]?.faltam).toBe(1)
  })

  it('não marca, não apaga, não limpa e não cria nem apaga lista', async () => {
    const { ana, lia } = await casaComCrianca()
    const lista = await comoApp(ana, (db) => criaLista(db, { nome: 'Mercado', tarefaId: null }))
    const item = await comoApp(ana, (db) => adicionaItem(db, lista.id, { nome: 'Leite', quantidade: null }))

    const tentativas: Array<(db: CasaDb) => Promise<unknown>> = [
      (db: CasaDb) => marcaComprado(db, lista.id, item.id, true),
      (db: CasaDb) => apagaItem(db, lista.id, item.id),
      (db: CasaDb) => limpaComprados(db, lista.id),
      (db: CasaDb) => criaLista(db, { nome: 'Doces', tarefaId: null }),
      (db: CasaDb) => editaLista(db, lista.id, { nome: 'Doces', tarefaId: null }),
      (db: CasaDb) => apagaLista(db, lista.id),
    ]
    for (const tentativa of tentativas) {
      expect(await erroDe(comoApp(lia, tentativa))).toMatchObject({ codigo: 'SO_ADULTO' })
    }
  })

  it('por fora do serviço, a policy recusa a criança do mesmo jeito', async () => {
    const { ana, lia } = await casaComCrianca()
    const lista = await comoApp(ana, (db) => criaLista(db, { nome: 'Mercado', tarefaId: null }))
    const item = await comoApp(ana, (db) => adicionaItem(db, lista.id, { nome: 'Leite', quantidade: null }))

    const marcados = await comoApp(lia, (db) =>
      db.update(itensDeCompra).set({ compradoEm: new Date() }).returning({ id: itensDeCompra.id }),
    )
    expect(marcados).toEqual([])
    const apagados = await comoApp(lia, (db) => db.delete(itensDeCompra).returning({ id: itensDeCompra.id }))
    expect(apagados).toEqual([])
    const listasApagadas = await comoApp(lia, (db) => db.delete(listasDeCompra).returning({ id: listasDeCompra.id }))
    expect(listasApagadas).toEqual([])
    const erro = await erroDe(
      comoApp(lia, (db) => db.execute(sql`insert into listas_de_compra (casa_id, nome) values (casa_atual(), 'Doces')`)),
    )
    expect(codigoPg(erro)).toBe('42501')

    const { rows } = await admin.query(`select comprado_em from itens_de_compra where id = $1`, [item.id])
    expect(rows[0]).toEqual({ comprado_em: null })
  })
})

describe('entre casas', () => {
  it('outra casa não vê, não adiciona e não mexe na lista', async () => {
    const { ana } = await casaComCrianca()
    const outra = await casaComCrianca('Casa vizinha')
    const lista = await comoApp(ana, (db) => criaLista(db, { nome: 'Mercado', tarefaId: null }))
    const item = await comoApp(ana, (db) => adicionaItem(db, lista.id, { nome: 'Café', quantidade: null }))

    expect(await comoApp(outra.ana, (db) => listaListas(db))).toEqual([])
    expect(await erroDe(comoApp(outra.ana, (db) => leDetalhe(db, lista.id)))).toMatchObject({ codigo: 'LISTA_NAO_ENCONTRADA' })
    expect(
      await erroDe(comoApp(outra.ana, (db) => adicionaItem(db, lista.id, { nome: 'x', quantidade: null }))),
    ).toMatchObject({ codigo: 'LISTA_NAO_ENCONTRADA' })
    expect(await erroDe(comoApp(outra.ana, (db) => marcaComprado(db, lista.id, item.id, true)))).toMatchObject({
      codigo: 'ITEM_NAO_ENCONTRADO',
    })
    expect(await erroDe(comoApp(outra.ana, (db) => apagaLista(db, lista.id)))).toMatchObject({
      codigo: 'LISTA_NAO_ENCONTRADA',
    })

    // Por fora do serviço: um item com o casa_id da casa vizinha numa lista
    // da Ana é recusado no WITH CHECK.
    const erro = await erroDe(
      comoApp(outra.ana, (db) =>
        db.execute(sql`insert into itens_de_compra (casa_id, lista_id, nome) values (casa_atual(), ${lista.id}, 'x')`),
      ),
    )
    expect(codigoPg(erro)).toBe('42501')
  })
})
