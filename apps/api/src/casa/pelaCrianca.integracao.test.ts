import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { CriarTarefa } from '@casa/contracts'
import * as schema from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { papelDaTransacao } from '../db/identidade.js'
import { criaCasa } from './servico.js'
import { criaCrianca } from './crianca.js'
import { pedeConclusaoPelaCrianca, pedeTrocaPelaCrianca } from './pelaCrianca.js'
import { criaRecompensa, leSaldoDaCrianca } from '../recompensas/servico.js'
import { aprovaPedido, listaPedidos } from '../tarefas/pedido.js'
import { criaTarefa } from '../tarefas/servico.js'

/**
 * O adulto faz o que a criança faria, na tela "Ver como" (ADR-0033), contra o
 * Postgres de verdade. O que importa provar: o pedido nasce IGUAL ao do
 * aparelho dela (pendente, em nome dela, só pontos depois da confirmação), as
 * regras dela continuam valendo, e só um adulto da MESMA casa chega lá.
 */
const URL_APP = process.env.DATABASE_URL
if (!URL_APP) {
  throw new Error('DATABASE_URL ausente. Os testes de integração precisam de infra/.env e do banco de pé (npm run db:up).')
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

const DOMINIO = '@pela-crianca.casa.test'
let contador = 0

async function novaConta(apelido: string): Promise<string> {
  const { rows } = await admin.query<{ id: string }>(
    `insert into moradores (apelido, cor, email) values ($1, 'moss', $2) returning id`,
    [apelido, `p${Date.now()}-${contador++}${DOMINIO}`],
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

function tarefa(campos: Partial<CriarTarefa>): CriarTarefa {
  return {
    titulo: 'Arrumar a cama',
    peso: 1,
    modo: 'aberta',
    responsavelId: null,
    bonusDetestada: false,
    recorrencia: 'recorrente',
    prazo: null,
    obrigatoria: false,
    diasDaSemana: null,
    inicio: null,
    fim: null,
    ...campos,
  }
}

/** Uma adulta (Ana), uma criança (Lia) sem pontos, uma tarefa aberta e uma recompensa de 1 ponto. */
async function casaComCrianca() {
  const ana = await novaConta('Ana')
  const casa = await comoApp(ana, (db) => criaCasa(db, { nome: 'Casa da Lia', tipo: 'familia' }))
  const lia = (await comoApp(ana, (db) => criaCrianca(db, { apelido: 'Lia', cor: 'coral', souResponsavel: true }))).id
  const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))
  const tv = await comoApp(ana, (db) => criaRecompensa(db, { titulo: 'Videogame', minutos: 30, custo: 1 }))
  return { ana, casa, lia, cama, tv }
}

/** Crianças primeiro (não têm e-mail para o filtro), depois casas e adultos. */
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

describe('"Fiz" pela criança', () => {
  it('nasce o pedido pendente dela, sem pontos; a confirmação dá os pontos a ela', async () => {
    const { ana, lia, cama } = await casaComCrianca()

    const pedido = await comoApp(ana, (db) => pedeConclusaoPelaCrianca(db, lia, cama.id))
    expect(pedido).toMatchObject({ tipo: 'concluir_tarefa', criancaId: lia, tarefaId: cama.id, estado: 'pendente' })

    const { rows: antes } = await admin.query(`select count(*)::int as n from conclusoes where tarefa_id = $1`, [cama.id])
    expect(antes[0].n).toBe(0)
    expect((await comoApp(ana, (db) => leSaldoDaCrianca(db, lia))).saldo).toBe(0)

    await comoApp(ana, (db) => aprovaPedido(db, pedido.id))
    const { rows } = await admin.query(
      `select count(*)::int as n from conclusoes where tarefa_id = $1 and morador_id = $2 and pedido_id = $3`,
      [cama.id, lia, pedido.id],
    )
    expect(rows[0].n).toBe(1)
    expect((await comoApp(ana, (db) => leSaldoDaCrianca(db, lia))).saldo).toBe(1)
  })

  it('as regras dela valem: um pedido por dia, e Fixo de outra pessoa não', async () => {
    const { ana, lia, cama } = await casaComCrianca()
    await comoApp(ana, (db) => pedeConclusaoPelaCrianca(db, lia, cama.id))
    expect(await erroDe(comoApp(ana, (db) => pedeConclusaoPelaCrianca(db, lia, cama.id)))).toMatchObject({
      status: 409,
      codigo: 'JA_PEDIU_HOJE',
    })

    const daAna = await comoApp(ana, (db) => criaTarefa(db, tarefa({ titulo: 'Louça', modo: 'fixo', responsavelId: ana })))
    expect(await erroDe(comoApp(ana, (db) => pedeConclusaoPelaCrianca(db, lia, daAna.id)))).toMatchObject({
      status: 403,
      codigo: 'TAREFA_DE_OUTRA_PESSOA',
    })
  })

  it('a identidade volta a ser a do adulto na próxima transação', async () => {
    const { ana, lia, cama } = await casaComCrianca()
    await comoApp(ana, (db) => pedeConclusaoPelaCrianca(db, lia, cama.id))
    expect(await comoApp(ana, (db) => papelDaTransacao(db))).toBe('adulto')
    // O adulto vê o pedido no "Para confirmar" (os da casa toda).
    const pendentes = await comoApp(ana, (db) => listaPedidos(db, 'pendente'))
    expect(pendentes.map((p) => p.criancaId)).toEqual([lia])
  })
})

describe('quem pode fazer pela criança', () => {
  it('a criança não faz por outra (nem por ela mesma por esta porta)', async () => {
    const { lia, cama } = await casaComCrianca()
    expect(await erroDe(comoApp(lia, (db) => pedeConclusaoPelaCrianca(db, lia, cama.id)))).toMatchObject({
      status: 403,
      codigo: 'SO_ADULTO',
    })
  })

  it('adulto de outra casa não alcança; adulto sem casa também não', async () => {
    const { lia, cama, tv } = await casaComCrianca()
    const caio = await novaConta('Caio')
    await comoApp(caio, (db) => criaCasa(db, { nome: 'Casa do Caio', tipo: 'familia' }))
    expect(await erroDe(comoApp(caio, (db) => pedeConclusaoPelaCrianca(db, lia, cama.id)))).toMatchObject({
      status: 404,
      codigo: 'CRIANCA_NAO_ENCONTRADA',
    })
    expect(await erroDe(comoApp(caio, (db) => pedeTrocaPelaCrianca(db, lia, tv.id)))).toMatchObject({
      status: 404,
      codigo: 'CRIANCA_NAO_ENCONTRADA',
    })

    const semCasa = await novaConta('Dora')
    expect(await erroDe(comoApp(semCasa, (db) => pedeConclusaoPelaCrianca(db, lia, cama.id)))).toMatchObject({
      status: 404,
      codigo: 'CRIANCA_NAO_ENCONTRADA',
    })
  })

  it('não vira outro adulto: o id tem de ser de uma criança da casa', async () => {
    const { ana, casa, cama } = await casaComCrianca()
    const beto = await novaConta('Beto')
    await admin.query(`update moradores set casa_id = $1 where id = $2`, [casa.id, beto])
    expect(await erroDe(comoApp(ana, (db) => pedeConclusaoPelaCrianca(db, beto, cama.id)))).toMatchObject({
      status: 404,
      codigo: 'CRIANCA_NAO_ENCONTRADA',
    })
  })
})

describe('"Trocar" pela criança', () => {
  it('sem saldo, recusa como recusaria no aparelho dela', async () => {
    const { ana, lia, tv } = await casaComCrianca()
    expect(await erroDe(comoApp(ana, (db) => pedeTrocaPelaCrianca(db, lia, tv.id)))).toMatchObject({
      status: 409,
      codigo: 'SALDO_INSUFICIENTE',
    })
  })

  it('com saldo, nasce a troca pendente dela; liberar desconta do saldo dela', async () => {
    const { ana, lia, cama, tv } = await casaComCrianca()
    const fiz = await comoApp(ana, (db) => pedeConclusaoPelaCrianca(db, lia, cama.id))
    await comoApp(ana, (db) => aprovaPedido(db, fiz.id))

    const troca = await comoApp(ana, (db) => pedeTrocaPelaCrianca(db, lia, tv.id))
    expect(troca).toMatchObject({ tipo: 'trocar_recompensa', criancaId: lia, recompensaId: tv.id, custo: 1, estado: 'pendente' })

    await comoApp(ana, (db) => aprovaPedido(db, troca.id))
    expect((await comoApp(ana, (db) => leSaldoDaCrianca(db, lia))).saldo).toBe(0)
  })
})
