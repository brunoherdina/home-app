import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sql } from 'drizzle-orm'
import type { CriarTarefa } from '@casa/contracts'
import * as schema from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { criaCasa } from '../casa/servico.js'
import { criaConvite, entraComConvite } from '../casa/convite.js'
import { criaCrianca } from '../casa/crianca.js'
import { criaTarefa } from './servico.js'
import { gravaMinhaPreferencia } from './preferencia.js'
import {
  gravaCompartilhamentoDaCrianca,
  gravaMeuCompartilhamento,
  leCompartilhamentoDaCrianca,
  leMarcasDaCasa,
  leMeuCompartilhamento,
} from './marcasDaCasa.js'

/**
 * Quem vê as marcas (ADR-0037), contra o Postgres de verdade. As duas chaves
 * nascem desligadas; ligada a do adulto, os outros adultos veem o que ELE
 * marcou; ligada a da criança (por um adulto), os adultos veem o que ela
 * marcou. Criança nunca vê a marca de ninguém.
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

const DOMINIO = '@quem-ve.casa.test'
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

function tarefa(campos: Partial<CriarTarefa> = {}): CriarTarefa {
  return {
    titulo: 'Lavar a louça',
    peso: 2,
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

/** Dois adultos na mesma casa (Ana e Beto), uma criança (Lia) e uma tarefa. */
async function casaDeTres() {
  const ana = await novaConta('Ana')
  const beto = await novaConta('Beto')
  const casa = await comoApp(ana, (db) => criaCasa(db, { nome: 'Casa da Ana', tipo: 'familia' }))
  const { codigo } = await comoApp(ana, (db) => criaConvite(db))
  await comoApp(beto, (db) => entraComConvite(db, codigo))
  const lia = (await comoApp(ana, (db) => criaCrianca(db, { apelido: 'Lia', cor: 'coral', souResponsavel: true }))).id
  const louca = await comoApp(ana, (db) => criaTarefa(db, tarefa()))
  return { ana, beto, lia, casa, louca }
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

async function erroDe(promessa: Promise<unknown>): Promise<unknown> {
  try {
    await promessa
  } catch (erro) {
    return erro
  }
  throw new Error('era para ter falhado')
}

describe('quem vê as marcas (ADR-0037)', () => {
  it('a chave do adulto nasce desligada, e é ele quem liga para as PRÓPRIAS marcas', async () => {
    const { ana, beto, louca } = await casaDeTres()
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'detesto' }))
    expect(await comoApp(ana, (db) => leMeuCompartilhamento(db))).toEqual({ outrosVeem: false })
    expect(await comoApp(beto, (db) => leMarcasDaCasa(db, louca.id))).toEqual({ marcas: [] })

    expect(await comoApp(ana, (db) => gravaMeuCompartilhamento(db, { outrosVeem: true }))).toEqual({ outrosVeem: true })
    expect(await comoApp(beto, (db) => leMarcasDaCasa(db, louca.id))).toEqual({
      marcas: [{ moradorId: ana, valor: 'detesto' }],
    })
    // A Ana não se vê na lista dos outros: a dela é a dela.
    expect(await comoApp(ana, (db) => leMarcasDaCasa(db, louca.id))).toEqual({ marcas: [] })

    // Ligar a da Ana não mostra a do Beto.
    await comoApp(beto, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'curto' }))
    expect(await comoApp(ana, (db) => leMarcasDaCasa(db, louca.id))).toEqual({ marcas: [] })

    await comoApp(ana, (db) => gravaMeuCompartilhamento(db, { outrosVeem: false }))
    expect(await comoApp(beto, (db) => leMarcasDaCasa(db, louca.id))).toEqual({ marcas: [] })
  })

  it('a chave da criança: um adulto liga, os adultos veem, e ela só fica sabendo', async () => {
    const { ana, beto, lia, louca } = await casaDeTres()
    await comoApp(lia, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'curto' }))
    expect(await comoApp(ana, (db) => leMarcasDaCasa(db, louca.id))).toEqual({ marcas: [] })
    expect(await comoApp(ana, (db) => leCompartilhamentoDaCrianca(db, lia))).toEqual({ outrosVeem: false })

    await comoApp(ana, (db) => gravaCompartilhamentoDaCrianca(db, lia, { outrosVeem: true }))
    expect(await comoApp(beto, (db) => leMarcasDaCasa(db, louca.id))).toEqual({
      marcas: [{ moradorId: lia, valor: 'curto' }],
    })
    expect(await comoApp(lia, (db) => leMeuCompartilhamento(db))).toEqual({ outrosVeem: true })

    // A criança não muda a chave, não vê a marca de ninguém, nem com a do adulto ligada.
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'detesto' }))
    await comoApp(ana, (db) => gravaMeuCompartilhamento(db, { outrosVeem: true }))
    expect(
      await erroDe(comoApp(lia, (db) => gravaCompartilhamentoDaCrianca(db, lia, { outrosVeem: false }))),
    ).toMatchObject({ status: 403 })
    expect(await erroDe(comoApp(lia, (db) => leMarcasDaCasa(db, louca.id)))).toMatchObject({ status: 403 })
    const daLia = await comoApp(lia, (db) => db.execute<{ n: number }>(sql`select count(*)::int as n from preferencias`))
    expect(daLia.rows[0]?.n).toBe(1)
  })

  it('a chave da criança não mexe nos outros ajustes dela', async () => {
    const { ana, lia } = await casaDeTres()
    await admin.query(`insert into ajustes_da_crianca (crianca_id, casa_id, limite_diario) select id, casa_id, 7 from moradores where id = $1`, [lia])
    await comoApp(ana, (db) => gravaCompartilhamentoDaCrianca(db, lia, { outrosVeem: true }))
    const { rows } = await admin.query(`select limite_diario, adultos_veem_preferencias from ajustes_da_crianca where crianca_id = $1`, [lia])
    expect(rows[0]).toEqual({ limite_diario: 7, adultos_veem_preferencias: true })
  })

  it('adulto de outra casa não alcança a chave nem as marcas', async () => {
    const { ana, lia, louca } = await casaDeTres()
    const outra = await casaDeTres()
    await comoApp(ana, (db) => gravaMeuCompartilhamento(db, { outrosVeem: true }))
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'detesto' }))
    expect(await erroDe(comoApp(outra.ana, (db) => leMarcasDaCasa(db, louca.id)))).toMatchObject({ status: 404 })
    expect(await erroDe(comoApp(outra.ana, (db) => leCompartilhamentoDaCrianca(db, lia)))).toMatchObject({ status: 404 })
    const cru = await comoApp(outra.ana, (db) => db.execute<{ n: number }>(sql`select count(*)::int as n from preferencias`))
    expect(cru.rows[0]?.n).toBe(0)
  })
})
