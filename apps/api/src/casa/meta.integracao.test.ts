import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { metaDaCasaSchema, type CriarTarefa } from '@casa/contracts'
import * as schema from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { criaCasa } from './servico.js'
import { criaConvite, entraComConvite } from './convite.js'
import { criaCrianca } from './crianca.js'
import { combinaMeta, leMetaDaCasa, tiraMeta } from './meta.js'
import { criaTarefa } from '../tarefas/servico.js'
import { concluiTarefa } from '../tarefas/conclusao.js'

/**
 * A meta da casa (ADR-0042) contra o Postgres de verdade: enche com os pontos
 * de todo mundo, só na semana de hoje, e não tem como dizer quem pôs quanto.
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

const DOMINIO = '@meta-da-casa.casa.test'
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

/**
 * Uma conclusão num instante escolhido, em nome de quem for. O superusuário
 * semeia: pela API toda conclusão é de agora.
 */
async function fez(moradorId: string | null, tarefaId: string, casaId: string, pontos: number, quando: string) {
  await admin.query(
    `insert into conclusoes (tarefa_id, casa_id, morador_id, pontos, concluida_em)
     values ($1, $2, $3, $4,
       (date_trunc('week', (now() at time zone 'America/Sao_Paulo')) + $5::interval) at time zone 'America/Sao_Paulo')`,
    [tarefaId, casaId, moradorId, pontos, quando],
  )
}

const PIZZA = { pontos: 60, recompensa: 'pizza no sábado' }

describe('a meta da casa', () => {
  it('casa sem meta responde null e quanto já juntou', async () => {
    const { ana, louca } = await casaDeTres()
    await comoApp(ana, (db) => concluiTarefa(db, louca.id))
    expect(await comoApp(ana, (db) => leMetaDaCasa(db))).toEqual({ meta: null, juntos: 2, semanaPassada: 0 })
  })

  it('qualquer adulto combina e troca, e a casa toda vê a mesma', async () => {
    const { ana, beto, lia } = await casaDeTres()
    await comoApp(ana, (db) => combinaMeta(db, PIZZA))
    await comoApp(beto, (db) => combinaMeta(db, { pontos: 80, recompensa: 'cinema em casa' }))
    for (const quem of [ana, beto, lia]) {
      const lida = await comoApp(quem, (db) => leMetaDaCasa(db))
      expect(lida.meta).toEqual({ pontos: 80, recompensa: 'cinema em casa' })
    }
  })

  it('enche com os pontos de todo mundo, criança e quem já saiu, e a resposta é igual para todos', async () => {
    const { ana, beto, lia, casa, louca } = await casaDeTres()
    await comoApp(ana, (db) => combinaMeta(db, PIZZA))
    await fez(ana, louca.id, casa.id, 5, '1 minute')
    await fez(beto, louca.id, casa.id, 3, '2 minutes')
    await fez(lia, louca.id, casa.id, 4, '3 minutes')
    await fez(null, louca.id, casa.id, 2, '4 minutes')
    const respostas = await Promise.all([ana, beto, lia].map((quem) => comoApp(quem, (db) => leMetaDaCasa(db))))
    for (const resposta of respostas) {
      expect(resposta).toEqual({ meta: PIZZA, juntos: 14, semanaPassada: 0 })
      expect(metaDaCasaSchema.safeParse(resposta).success).toBe(true)
    }
  })

  it('a semana vira na segunda à meia-noite de São Paulo', async () => {
    const { ana, casa, louca } = await casaDeTres()
    await fez(ana, louca.id, casa.id, 1, '0 seconds') // segunda, 00:00: já é esta semana
    await fez(ana, louca.id, casa.id, 5, '-1 second') // domingo, 23:59:59
    await fez(ana, louca.id, casa.id, 3, '-7 days') // segunda passada, 00:00
    await fez(ana, louca.id, casa.id, 4, '-7 days -1 second') // duas semanas atrás
    expect(await comoApp(ana, (db) => leMetaDaCasa(db))).toEqual({ meta: null, juntos: 1, semanaPassada: 8 })
  })

  it('tirar a meta não mexe nos pontos, e tirar de novo dá no mesmo', async () => {
    const { ana, louca } = await casaDeTres()
    await comoApp(ana, (db) => combinaMeta(db, PIZZA))
    await comoApp(ana, (db) => concluiTarefa(db, louca.id))
    await comoApp(ana, (db) => tiraMeta(db))
    await comoApp(ana, (db) => tiraMeta(db))
    expect(await comoApp(ana, (db) => leMetaDaCasa(db))).toEqual({ meta: null, juntos: 2, semanaPassada: 0 })
  })

  it('a criança não combina, não troca e não tira', async () => {
    const { ana, lia, casa } = await casaDeTres()
    expect(await erroDe(comoApp(lia, (db) => combinaMeta(db, PIZZA)))).toMatchObject({ status: 403 })
    await comoApp(ana, (db) => combinaMeta(db, PIZZA))
    expect(await erroDe(comoApp(lia, (db) => tiraMeta(db)))).toMatchObject({ status: 403 })
    // E sem o serviço no caminho, a policy segura do mesmo jeito.
    await comoApp(lia, (db) => db.update(schema.metasDaCasa).set({ pontos: 1 }))
    await comoApp(lia, (db) => db.delete(schema.metasDaCasa))
    expect((await comoApp(ana, (db) => leMetaDaCasa(db))).meta).toEqual(PIZZA)
    await comoApp(ana, (db) => tiraMeta(db))
    const erro = await erroDe(
      comoApp(lia, (db) => db.insert(schema.metasDaCasa).values({ casaId: casa.id, ...PIZZA })),
    )
    expect(codigoPg(erro)).toBe('42501')
  })

  it('uma casa não vê nem muda a meta da outra', async () => {
    const a = await casaDeTres()
    const b = await casaDeTres()
    await comoApp(a.ana, (db) => combinaMeta(db, PIZZA))
    await comoApp(a.ana, (db) => concluiTarefa(db, a.louca.id))
    expect(await comoApp(b.ana, (db) => leMetaDaCasa(db))).toEqual({ meta: null, juntos: 0, semanaPassada: 0 })
    await comoApp(b.ana, (db) => tiraMeta(db))
    const erro = await erroDe(
      comoApp(b.ana, (db) => db.insert(schema.metasDaCasa).values({ casaId: a.casa.id, ...PIZZA })),
    )
    expect(codigoPg(erro)).toBe('42501')
    expect((await comoApp(a.ana, (db) => leMetaDaCasa(db))).meta).toEqual(PIZZA)
  })

  it('quem ainda não tem casa recebe 404', async () => {
    const solta = await novaConta('Solta')
    expect(await erroDe(comoApp(solta, (db) => leMetaDaCasa(db)))).toMatchObject({ status: 404 })
    expect(await erroDe(comoApp(solta, (db) => combinaMeta(db, PIZZA)))).toMatchObject({ status: 404 })
  })
})
