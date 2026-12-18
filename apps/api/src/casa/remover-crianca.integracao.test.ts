import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sql } from 'drizzle-orm'
import type { CriarCrianca, CriarTarefa } from '@casa/contracts'
import * as schema from '../db/schema.js'
import { codigoPg } from '../db/erros.js'
import type { CasaDb } from '../plugins/withUser.js'
import { criaCasa } from './servico.js'
import { criaCrianca, geraPareamento, removeCrianca } from './crianca.js'
import { criaTokens } from '../auth/tokens.js'
import { criaServicoDeAuth } from '../auth/servico.js'
import { criaRecompensa, pedeTroca } from '../recompensas/servico.js'
import { aprovaPedido, pedeConclusao } from '../tarefas/pedido.js'
import { lePontosDaCasa } from '../tarefas/conclusao.js'
import { criaTarefa } from '../tarefas/servico.js'

/**
 * LGPD da criança (ADR-0023, C3b) contra o Postgres de verdade.
 *
 * Cadastrar exige a declaração do responsável, e o banco guarda quando. Remover
 * leva o que é só da criança (conta, sessões, códigos, pedidos) e deixa os
 * pontos das tarefas feitas no total da casa, sem nome. Quem decide é
 * `remove_crianca()`: só adulto, só criança da mesma casa.
 */

const URL_APP = process.env.DATABASE_URL
const URL_AUTH = process.env.AUTH_DATABASE_URL
if (!URL_APP || !URL_AUTH) {
  throw new Error(
    'DATABASE_URL/AUTH_DATABASE_URL ausentes. Os testes de integração precisam de infra/.env e do banco de pé (npm run db:up).',
  )
}

const pool = new pg.Pool({ connectionString: URL_APP, max: 4 })
const poolAuth = new pg.Pool({ connectionString: URL_AUTH, max: 2 })

/** Superusuário: FORCE RLS sujeita até o dono às policies. Só semeia, confere e limpa. */
const admin = new pg.Pool({
  host: 'localhost',
  port: Number(process.env.POSTGRES_PORT ?? 5433),
  database: process.env.POSTGRES_DB,
  user: process.env.POSTGRES_SUPERUSER,
  password: process.env.POSTGRES_SUPERUSER_PASSWORD,
  max: 2,
})

const auth = criaServicoDeAuth(
  criaTokens({ segredo: 'segredo-de-integracao-com-mais-de-32-chars', ttlAcessoSegundos: 900, ttlRefreshDias: 60 }),
  { gracaSegundos: 30 },
)

const DOMINIO = '@remover-crianca.casa.test'
let contador = 0

async function novaConta(apelido: string): Promise<string> {
  const { rows } = await admin.query<{ id: string }>(
    `insert into moradores (apelido, cor, email) values ($1, 'moss', $2) returning id`,
    [apelido, `k${Date.now()}-${contador++}${DOMINIO}`],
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

/** Espelha o `semIdentidade` (ADR-0013): casa_auth, sem identidade na transação. */
async function comoAuth<T>(fn: (db: CasaDb) => Promise<T>): Promise<T> {
  const client = await poolAuth.connect()
  try {
    await client.query('BEGIN')
    await client.query('SET LOCAL ROLE casa_auth')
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

/** O erro que a promessa rejeita — para conferir SQLSTATE ou código HTTP. */
async function erroDe(promessa: Promise<unknown>): Promise<unknown> {
  try {
    await promessa
  } catch (erro) {
    return erro
  }
  throw new Error('era para ter falhado')
}

/** Dois adultos (Ana criou a casa, Beto entrou depois) e uma criança, Lia. */
async function casaComCrianca() {
  const ana = await novaConta('Ana')
  const beto = await novaConta('Beto')
  const casa = await comoApp(ana, (db) => criaCasa(db, { nome: 'Casa da Lia', tipo: 'familia' }))
  await admin.query(`update moradores set casa_id = $1 where id = $2`, [casa.id, beto])
  const lia = await comoApp(ana, (db) => criaCrianca(db, { apelido: 'Lia', cor: 'coral', souResponsavel: true }))
  return { ana, beto, lia: lia.id, casa }
}

function tarefa(campos: Partial<CriarTarefa>): CriarTarefa {
  return { titulo: 'Arrumar a cama', peso: 1, modo: 'aberta', responsavelId: null, bonusDetestada: false, recorrencia: 'recorrente', prazo: null, obrigatoria: false, diasDaSemana: null, inicio: null, fim: null, ...campos }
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
  await Promise.all([pool.end(), poolAuth.end(), admin.end()])
})



async function existe(moradorId: string): Promise<boolean> {
  const { rows } = await admin.query(`select 1 from moradores where id = $1`, [moradorId])
  return rows.length === 1
}

async function conta(tabela: string, coluna: string, id: string): Promise<number> {
  const { rows } = await admin.query<{ n: number }>(`select count(*)::int as n from ${tabela} where ${coluna} = $1`, [id])
  return rows[0]!.n
}

describe('cadastro com a declaração do responsável', () => {
  it('grava quem cadastrou e quando autorizou', async () => {
    const { ana, lia } = await casaComCrianca()
    const { rows } = await admin.query<{ criado_por: string; autorizou: Date | null }>(
      `select criado_por, responsavel_autorizou_em as autorizou from moradores where id = $1`,
      [lia],
    )
    expect(rows[0]!.criado_por).toBe(ana)
    expect(rows[0]!.autorizou).toBeInstanceOf(Date)
  })

  it('sem a declaração, o banco recusa mesmo que o contrato fosse pulado', async () => {
    const { ana } = await casaComCrianca()
    const semDeclaracao = { apelido: 'Teo', cor: 'moss', souResponsavel: false } as unknown as CriarCrianca
    expect(await erroDe(comoApp(ana, (db) => criaCrianca(db, semDeclaracao)))).toMatchObject({
      status: 400,
      codigo: 'SEM_AUTORIZACAO_DO_RESPONSAVEL',
    })
    const nulo = await erroDe(
      comoApp(ana, (db) => db.execute(sql`select cria_crianca('Teo', 'moss', null)`)),
    )
    expect(codigoPg(nulo)).toBe('C0006')
  })
})

describe('remover criança', () => {
  it('leva a conta, as sessões, os códigos e os pedidos; os pontos ficam na casa, sem nome', async () => {
    const { ana, lia, casa } = await casaComCrianca()

    // Aparelho ligado, um código ainda vivo, uma tarefa feita e aprovada, uma
    // tarefa Fixa dela e uma troca pendente.
    const { codigo } = await comoApp(ana, (db) => geraPareamento(db, lia))
    await comoAuth((db) => auth.pareia(db, codigo))
    await comoApp(ana, (db) => geraPareamento(db, lia))
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({ modo: 'fixo', responsavelId: lia })))
    const pedido = await comoApp(lia, (db) => pedeConclusao(db, cama.id))
    await comoApp(ana, (db) => aprovaPedido(db, pedido.id))
    const tv = await comoApp(ana, (db) => criaRecompensa(db, { titulo: 'Videogame', minutos: 30, custo: 1 }))
    await comoApp(lia, (db) => pedeTroca(db, tv.id))

    const antes = await comoApp(ana, (db) => lePontosDaCasa(db))
    expect(antes.total).toBeGreaterThan(0)

    await comoApp(ana, (db) => removeCrianca(db, lia))

    expect(await existe(lia)).toBe(false)
    expect(await conta('sessoes', 'morador_id', lia)).toBe(0)
    expect(await conta('pareamentos', 'crianca_id', lia)).toBe(0)
    expect(await conta('pedidos', 'crianca_id', lia)).toBe(0)

    // A conclusão continua na casa, sem nome e sem o pedido que a originou.
    // (Conta pelo WHERE em vez de projetar a autoria, como manda a guarda do ADR-0010.)
    expect(await conta('conclusoes', 'tarefa_id', cama.id)).toBe(1)
    const { rows } = await admin.query<{ anonimas: number }>(
      `select count(*)::int as anonimas from conclusoes
        where tarefa_id = $1 and morador_id is null and pedido_id is null`,
      [cama.id],
    )
    expect(rows).toEqual([{ anonimas: 1 }])
    const depois = await comoApp(ana, (db) => lePontosDaCasa(db))
    expect(depois.total).toBe(antes.total)

    // A tarefa Fixa dela fica, sem responsável.
    const { rows: tarefas } = await admin.query(`select responsavel_id from tarefas where id = $1`, [cama.id])
    expect(tarefas).toEqual([{ responsavel_id: null }])

    // E os adultos continuam onde estavam.
    expect(await existe(ana)).toBe(true)
    expect((await admin.query(`select casa_id from moradores where id = $1`, [ana])).rows[0].casa_id).toBe(casa.id)
  })

  it('criança não remove criança', async () => {
    const { ana, lia } = await casaComCrianca()
    const teo = (await comoApp(ana, (db) => criaCrianca(db, { apelido: 'Teo', cor: 'moss', souResponsavel: true }))).id

    expect(await erroDe(comoApp(lia, (db) => removeCrianca(db, teo)))).toMatchObject({ status: 403 })
    expect(await existe(teo)).toBe(true)
  })

  it('adulto de outra casa não alcança a criança, e ouve o mesmo que para um id inventado', async () => {
    const { lia } = await casaComCrianca()
    const { ana: outraAna } = await casaComCrianca()

    expect(await erroDe(comoApp(outraAna, (db) => removeCrianca(db, lia)))).toMatchObject({
      status: 404,
      codigo: 'CRIANCA_NAO_ENCONTRADA',
    })
    expect(
      await erroDe(comoApp(outraAna, (db) => removeCrianca(db, '00000000-0000-4000-8000-000000000000'))),
    ).toMatchObject({ status: 404, codigo: 'CRIANCA_NAO_ENCONTRADA' })
    expect(await existe(lia)).toBe(true)
  })

  it('a função não apaga adulto, nem da mesma casa', async () => {
    const { ana, beto } = await casaComCrianca()

    expect(await erroDe(comoApp(ana, (db) => removeCrianca(db, beto)))).toMatchObject({
      status: 404,
      codigo: 'CRIANCA_NAO_ENCONTRADA',
    })
    expect(await existe(beto)).toBe(true)
  })

  it('casa_app não apaga morador direto, nem criança da própria casa', async () => {
    const { ana, lia } = await casaComCrianca()

    const erro = await erroDe(comoApp(ana, (db) => db.execute(sql`delete from moradores where id = ${lia}`)))
    expect(codigoPg(erro)).toBe('42501')
    expect(await existe(lia)).toBe(true)
  })
})
