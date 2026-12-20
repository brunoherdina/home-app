import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { CriarTarefa } from '@casa/contracts'
import * as schema from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { criaCasa } from '../casa/servico.js'
import { criaConvite, entraComConvite } from '../casa/convite.js'
import { criaCrianca } from '../casa/crianca.js'
import { criaTarefa, listaTarefas } from './servico.js'
import { gravaMinhaPreferencia } from './preferencia.js'
import { gravaMeuCompartilhamento } from './marcasDaCasa.js'
import { concluiTarefa } from './conclusao.js'

/**
 * O bônus da tarefa detestada que liga sozinho (ADR-0036), contra o Postgres
 * de verdade: em rodízio, quando todos os adultos da casa marcaram "Detesto".
 * A função olha a marca de todos, e o app só recebe o sim ou não.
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

const DOMINIO = '@bonus-sozinho.casa.test'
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

/** Os adultos ligam a própria chave de quem vê (ADR-0037): o bônus só conta quem deixa ver. */
async function deixamVer(...adultos: string[]) {
  for (const adulto of adultos) await comoApp(adulto, (db) => gravaMeuCompartilhamento(db, { outrosVeem: true }))
}

async function bonusDe(moradorId: string, tarefaId: string): Promise<boolean | undefined> {
  const lista = await comoApp(moradorId, (db) => listaTarefas(db))
  return lista.find((t) => t.id === tarefaId)?.bonusAutomatico
}

describe('o bônus liga sozinho quando todos os adultos detestam (ADR-0036)', () => {
  it('em rodízio, todos os adultos deixam ver e detestam: liga, e concluir vale o +2', async () => {
    const { ana, beto, lia } = await casaDeTres()
    await deixamVer(ana, beto)
    const lixo = await comoApp(ana, (db) =>
      criaTarefa(db, tarefa({ titulo: 'Levar o lixo', peso: 3, modo: 'rodizio', responsavelId: ana })),
    )
    expect(lixo.bonusAutomatico).toBe(false)

    await comoApp(ana, (db) => gravaMinhaPreferencia(db, lixo.id, { valor: 'detesto' }))
    // Só a Ana: ainda não.
    expect(await bonusDe(ana, lixo.id)).toBe(false)

    await comoApp(beto, (db) => gravaMinhaPreferencia(db, lixo.id, { valor: 'detesto' }))
    expect(await bonusDe(ana, lixo.id)).toBe(true)
    expect(await bonusDe(beto, lixo.id)).toBe(true)
    // A criança não marca e não conta, mas lê a mesma tarefa.
    expect(await bonusDe(lia, lixo.id)).toBe(true)

    const conclusao = await comoApp(ana, (db) => concluiTarefa(db, lixo.id))
    expect(conclusao.pontos).toBe(3 + 2)
  })

  it('basta um adulto não detestar para desligar', async () => {
    const { ana, beto } = await casaDeTres()
    await deixamVer(ana, beto)
    const lixo = await comoApp(ana, (db) =>
      criaTarefa(db, tarefa({ titulo: 'Levar o lixo', peso: 3, modo: 'rodizio', responsavelId: ana })),
    )
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, lixo.id, { valor: 'detesto' }))
    await comoApp(beto, (db) => gravaMinhaPreferencia(db, lixo.id, { valor: 'curto' }))
    expect(await bonusDe(ana, lixo.id)).toBe(false)

    await comoApp(beto, (db) => gravaMinhaPreferencia(db, lixo.id, { valor: null }))
    expect(await bonusDe(ana, lixo.id)).toBe(false)
    const conclusao = await comoApp(ana, (db) => concluiTarefa(db, lixo.id))
    expect(conclusao.pontos).toBe(3)
  })

  it('fora do rodízio não existe, nem com todos detestando', async () => {
    const { ana, beto, louca } = await casaDeTres()
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'detesto' }))
    await comoApp(beto, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'detesto' }))
    expect(await bonusDe(ana, louca.id)).toBe(false)
  })

  it('casa de um adulto só nunca liga', async () => {
    const ana = await novaConta('Ana')
    await comoApp(ana, (db) => criaCasa(db, { nome: 'Casa da Ana', tipo: 'familia' }))
    await comoApp(ana, (db) => criaCrianca(db, { apelido: 'Lia', cor: 'coral', souResponsavel: true }))
    const lixo = await comoApp(ana, (db) =>
      criaTarefa(db, tarefa({ titulo: 'Levar o lixo', modo: 'rodizio', responsavelId: ana })),
    )
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, lixo.id, { valor: 'detesto' }))
    expect(await bonusDe(ana, lixo.id)).toBe(false)
  })

  it('todos detestam, mas um adulto não deixa ver: não liga (ADR-0037)', async () => {
    const { ana, beto } = await casaDeTres()
    await deixamVer(ana)
    const lixo = await comoApp(ana, (db) =>
      criaTarefa(db, tarefa({ titulo: 'Levar o lixo', peso: 3, modo: 'rodizio', responsavelId: ana })),
    )
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, lixo.id, { valor: 'detesto' }))
    await comoApp(beto, (db) => gravaMinhaPreferencia(db, lixo.id, { valor: 'detesto' }))
    expect(await bonusDe(ana, lixo.id)).toBe(false)
    expect((await comoApp(ana, (db) => concluiTarefa(db, lixo.id))).pontos).toBe(3)

    // O Beto liga a chave dele: agora todos deixam ver, e o bônus liga.
    await deixamVer(beto)
    expect(await bonusDe(ana, lixo.id)).toBe(true)
  })

  it('a marca manual continua valendo sozinha, e as duas juntas são um +2 só', async () => {
    const { ana, beto } = await casaDeTres()
    await deixamVer(ana, beto)
    const lixo = await comoApp(ana, (db) =>
      criaTarefa(
        db,
        tarefa({ titulo: 'Levar o lixo', peso: 2, modo: 'rodizio', responsavelId: ana, bonusDetestada: true }),
      ),
    )
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, lixo.id, { valor: 'detesto' }))
    await comoApp(beto, (db) => gravaMinhaPreferencia(db, lixo.id, { valor: 'detesto' }))
    const conclusao = await comoApp(ana, (db) => concluiTarefa(db, lixo.id))
    expect(conclusao.pontos).toBe(2 + 2)
  })
})
