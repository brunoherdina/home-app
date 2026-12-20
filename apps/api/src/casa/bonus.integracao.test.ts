import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { CriarTarefa } from '@casa/contracts'
import * as schema from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { criaCasa } from './servico.js'
import { criaConvite, entraComConvite } from './convite.js'
import { criaCrianca } from './crianca.js'
import { gravaBonusDaCasa, leBonusDaCasa } from './bonus.js'
import { criaTarefa, listaTarefas } from '../tarefas/servico.js'
import { gravaMinhaPreferencia } from '../tarefas/preferencia.js'
import { concluiTarefa } from '../tarefas/conclusao.js'

/**
 * O bônus da tarefa detestada como ajuste da casa (ADR-0038), contra o
 * Postgres de verdade: ligado ou não, de 1 a 5 pontos, e só adulto muda.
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

const DOMINIO = '@ajuste-do-bonus.casa.test'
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

async function daLista(moradorId: string, tarefaId: string) {
  const lista = await comoApp(moradorId, (db) => listaTarefas(db))
  return lista.find((t) => t.id === tarefaId)
}

function rodizio(responsavelId: string, campos: Partial<CriarTarefa> = {}) {
  return tarefa({ titulo: 'Levar o lixo', peso: 3, modo: 'rodizio', responsavelId, bonusDetestada: true, ...campos })
}

describe('o bônus da tarefa detestada é ajuste da casa (ADR-0038)', () => {
  it('nasce ligado e valendo 2, como o +2 de antes', async () => {
    const { ana, lia, louca } = await casaDeTres()
    expect(await comoApp(ana, (db) => leBonusDaCasa(db))).toEqual({ ativo: true, pontos: 2 })
    // A criança lê também: o ajuste não é dado de ninguém.
    expect(await comoApp(lia, (db) => leBonusDaCasa(db))).toEqual({ ativo: true, pontos: 2 })
    expect(louca.valorDoBonus).toBe(2)
    const lixo = await comoApp(ana, (db) => criaTarefa(db, rodizio(ana)))
    expect((await comoApp(ana, (db) => concluiTarefa(db, lixo.id))).pontos).toBe(3 + 2)
  })

  it('um adulto muda o valor, e a conclusão passa a valer o novo', async () => {
    const { ana, beto, lia } = await casaDeTres()
    const lixo = await comoApp(ana, (db) => criaTarefa(db, rodizio(ana)))
    expect(await comoApp(beto, (db) => gravaBonusDaCasa(db, { ativo: true, pontos: 4 }))).toEqual({
      ativo: true,
      pontos: 4,
    })
    expect((await daLista(lia, lixo.id))?.valorDoBonus).toBe(4)
    expect((await comoApp(ana, (db) => concluiTarefa(db, lixo.id))).pontos).toBe(3 + 4)
  })

  it('desligado, nenhuma tarefa tem bônus: nem a marca manual, nem a automática', async () => {
    const { ana, beto } = await casaDeTres()
    const manual = await comoApp(ana, (db) => criaTarefa(db, rodizio(ana, { titulo: 'Banheiro' })))
    const automatica = await comoApp(ana, (db) => criaTarefa(db, rodizio(ana, { bonusDetestada: false })))
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, automatica.id, { valor: 'detesto' }))
    await comoApp(beto, (db) => gravaMinhaPreferencia(db, automatica.id, { valor: 'detesto' }))
    expect((await daLista(ana, automatica.id))?.bonusAutomatico).toBe(true)

    await comoApp(ana, (db) => gravaBonusDaCasa(db, { ativo: false, pontos: 2 }))
    const lida = await daLista(ana, automatica.id)
    expect(lida).toMatchObject({ valorDoBonus: 0, bonusAutomatico: false })
    expect((await comoApp(ana, (db) => concluiTarefa(db, manual.id))).pontos).toBe(3)
    expect((await comoApp(ana, (db) => concluiTarefa(db, automatica.id))).pontos).toBe(3)

    // Ligar de novo devolve o bônus, com o valor que ficou guardado.
    await comoApp(ana, (db) => gravaBonusDaCasa(db, { ativo: true, pontos: 2 }))
    expect((await daLista(ana, automatica.id))?.bonusAutomatico).toBe(true)
  })

  it('criança não muda o bônus, nem pelo serviço nem direto no banco', async () => {
    const { lia, casa } = await casaDeTres()
    expect(await erroDe(comoApp(lia, (db) => gravaBonusDaCasa(db, { ativo: false, pontos: 1 })))).toMatchObject({
      codigo: 'SO_ADULTO',
    })
    const linhas = await comoApp(lia, (db) =>
      db.execute(sql`update casas set bonus_ativo = false where id = ${casa.id} returning id`),
    )
    expect(linhas.rows).toHaveLength(0)
    expect(await comoApp(lia, (db) => leBonusDaCasa(db))).toEqual({ ativo: true, pontos: 2 })
  })

  it('o adulto muda só o bônus da própria casa, e só essas duas colunas', async () => {
    const { ana, casa } = await casaDeTres()
    const outra = await casaDeTres()
    const alheia = await comoApp(ana, (db) =>
      db.execute(sql`update casas set bonus_pontos = 5 where id = ${outra.casa.id} returning id`),
    )
    expect(alheia.rows).toHaveLength(0)
    expect(await comoApp(outra.ana, (db) => leBonusDaCasa(db))).toEqual({ ativo: true, pontos: 2 })

    const nome = await erroDe(
      comoApp(ana, (db) => db.execute(sql`update casas set nome = 'Outra' where id = ${casa.id}`)),
    )
    expect(codigoPg(nome)).toBe('42501')
  })

  it('o banco recusa valor fora de 1 a 5', async () => {
    const { ana, casa } = await casaDeTres()
    for (const pontos of [0, 6]) {
      const erro = await erroDe(
        comoApp(ana, (db) => db.execute(sql`update casas set bonus_pontos = ${pontos} where id = ${casa.id}`)),
      )
      expect(codigoPg(erro)).toBe('23514')
    }
  })
})
