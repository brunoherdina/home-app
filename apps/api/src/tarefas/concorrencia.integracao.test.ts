import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { CriarTarefa } from '@casa/contracts'
import * as schema from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { criaCasa } from '../casa/servico.js'
import { criaCrianca, geraPareamento } from '../casa/crianca.js'
import { criaTokens } from '../auth/tokens.js'
import { criaServicoDeAuth } from '../auth/servico.js'
import { criaRecompensa, leMeuSaldo, pedeTroca } from '../recompensas/servico.js'
import { aprovaPedido, pedeConclusao, recusaPedido } from './pedido.js'
import { criaTarefa } from './servico.js'

/**
 * Concorrência da criança contra o Postgres de verdade (C3, fatia "tela e travas").
 *
 * Cada caso dispara duas transações AO MESMO TEMPO, em conexões diferentes, e
 * confere que só uma passa e que o banco termina coerente. As travas são todas
 * do banco: índice único (um pedido por tarefa por dia), `where estado =
 * 'pendente'` (uma decisão por pedido), `FOR UPDATE` (código de pareamento) e o
 * advisory lock + trigger do saldo (ADR-0022). Nenhuma delas depende de o app
 * esperar a resposta antes de deixar apertar de novo.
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

const DOMINIO = '@concorrencia.casa.test'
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


/** Roda as duas ao mesmo tempo e separa quem passou de quem foi recusado. */
async function juntos<A, B>(a: Promise<A>, b: Promise<B>) {
  const resultados = await Promise.allSettled([a, b])
  const passaram = resultados.filter((r) => r.status === 'fulfilled')
  const recusas = resultados
    .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    .map((r) => r.reason as unknown)
  return { resultados, passaram, recusas }
}

async function conclusoesDoPedido(pedidoId: string) {
  const { rows } = await admin.query<{ n: number; pontos: number }>(
    `select count(*)::int as n, coalesce(sum(pontos), 0)::int as pontos from conclusoes where pedido_id = $1`,
    [pedidoId],
  )
  return rows[0]!
}

/** Pontos ganhos pela criança, semeados por fora (como se tarefas aprovadas). */
async function ganha(casaId: string, criancaId: string, tarefaId: string, pontos: number) {
  await admin.query(`insert into conclusoes (tarefa_id, casa_id, morador_id, pontos) values ($1, $2, $3, $4)`, [
    tarefaId,
    casaId,
    criancaId,
    pontos,
  ])
}

describe('a criança aperta "Fiz" duas vezes', () => {
  it('dois pedidos da mesma tarefa no mesmo dia, juntos: nasce um, o outro ouve que já pediu', async () => {
    const { ana, lia } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))

    const { passaram, recusas } = await juntos(
      comoApp(lia, (db) => pedeConclusao(db, cama.id)),
      comoApp(lia, (db) => pedeConclusao(db, cama.id)),
    )
    expect(passaram).toHaveLength(1)
    expect(recusas).toEqual([expect.objectContaining({ codigo: 'JA_PEDIU_HOJE' })])

    const { rows } = await admin.query(`select count(*)::int as n from pedidos where tarefa_id = $1`, [cama.id])
    expect(rows[0].n).toBe(1)
  })
})

describe('dois adultos respondendo o mesmo pedido', () => {
  it('aprovam juntos: uma conclusão, pontos contados uma vez, o outro ouve que já foi respondido', async () => {
    const { ana, beto, lia } = await casaComCrianca()
    const lixo = await comoApp(ana, (db) => criaTarefa(db, tarefa({ titulo: 'Levar o lixo', peso: 3 })))
    const pedido = await comoApp(lia, (db) => pedeConclusao(db, lixo.id))

    const { passaram, recusas } = await juntos(
      comoApp(ana, (db) => aprovaPedido(db, pedido.id)),
      comoApp(beto, (db) => aprovaPedido(db, pedido.id)),
    )
    expect(passaram).toHaveLength(1)
    expect(recusas).toEqual([expect.objectContaining({ codigo: 'PEDIDO_JA_DECIDIDO' })])

    const feitas = await conclusoesDoPedido(pedido.id)
    expect(feitas.n).toBe(1)
    const { rows } = await admin.query(`select count(*)::int as n from conclusoes where morador_id = $1`, [lia])
    expect(rows[0].n).toBe(1)
  })

  it('um aprova e outro recusa juntos: vale quem chegou primeiro, e o resto bate com isso', async () => {
    const { ana, beto, lia } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))
    const pedido = await comoApp(lia, (db) => pedeConclusao(db, cama.id))

    const { passaram, recusas } = await juntos(
      comoApp(ana, (db) => aprovaPedido(db, pedido.id)),
      comoApp(beto, (db) => recusaPedido(db, pedido.id)),
    )
    expect(passaram).toHaveLength(1)
    expect(recusas).toEqual([expect.objectContaining({ codigo: 'PEDIDO_JA_DECIDIDO' })])

    const { rows } = await admin.query<{ estado: string }>(`select estado from pedidos where id = $1`, [pedido.id])
    const feitas = await conclusoesDoPedido(pedido.id)
    // Aprovado tem exatamente uma conclusão; recusado não tem nenhuma.
    expect(feitas.n).toBe(rows[0]!.estado === 'aprovado' ? 1 : 0)
    expect(['aprovado', 'recusado']).toContain(rows[0]!.estado)
  })
})

describe('o mesmo código de pareamento em dois aparelhos', () => {
  it('juntos: abre uma sessão só, o outro aparelho ouve que o código não vale', async () => {
    const { ana, lia } = await casaComCrianca()
    const { codigo } = await comoApp(ana, (db) => geraPareamento(db, lia))

    const { passaram, recusas } = await juntos(
      comoAuth((db) => auth.pareia(db, codigo)),
      comoAuth((db) => auth.pareia(db, codigo)),
    )
    expect(passaram).toHaveLength(1)
    expect(recusas).toEqual([expect.objectContaining({ codigo: 'PAREAMENTO_INVALIDO' })])

    const { rows } = await admin.query(`select count(*)::int as n from sessoes where morador_id = $1`, [lia])
    expect(rows[0].n).toBe(1)
  })
})

describe('trocas ao mesmo tempo (ADR-0022)', () => {
  it('duas trocas pedidas juntas que, somadas, passam do saldo: só uma nasce', async () => {
    const { ana, lia, casa } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))
    await ganha(casa.id, lia, cama.id, 10)
    const tv = await comoApp(ana, (db) => criaRecompensa(db, { titulo: 'Videogame', minutos: 30, custo: 8 }))

    const { passaram, recusas } = await juntos(
      comoApp(lia, (db) => pedeTroca(db, tv.id)),
      comoApp(lia, (db) => pedeTroca(db, tv.id)),
    )
    expect(passaram).toHaveLength(1)
    expect(recusas).toEqual([expect.objectContaining({ codigo: 'SALDO_INSUFICIENTE' })])

    const { rows } = await admin.query(
      `select count(*)::int as n from pedidos where crianca_id = $1 and tipo = 'trocar_recompensa'`,
      [lia],
    )
    expect(rows[0].n).toBe(1)
  })

  it('a criança pede uma troca enquanto um adulto libera outra que já esperava: o saldo não fica negativo', async () => {
    const { ana, lia, casa } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))
    await ganha(casa.id, lia, cama.id, 10)
    const tv = await comoApp(ana, (db) => criaRecompensa(db, { titulo: 'Videogame', minutos: 30, custo: 8 }))
    const esperando = await comoApp(lia, (db) => pedeTroca(db, tv.id))

    const { resultados } = await juntos(
      comoApp(lia, (db) => pedeTroca(db, tv.id)),
      comoApp(ana, (db) => aprovaPedido(db, esperando.id)),
    )
    const [pedidoNovo, liberacao] = resultados
    expect(liberacao.status).toBe('fulfilled')
    // A troca que já esperava reservou 8 dos 10: a nova não cabe, venha antes
    // ou depois da liberação.
    expect(pedidoNovo.status).toBe('rejected')
    expect((pedidoNovo as PromiseRejectedResult).reason).toMatchObject({ codigo: 'SALDO_INSUFICIENTE' })
    expect(await comoApp(lia, (db) => leMeuSaldo(db))).toEqual({ saldo: 2 })
  })

  it('com saldo para as duas, pedir e liberar juntos deixam tudo certo', async () => {
    const { ana, lia, casa } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))
    await ganha(casa.id, lia, cama.id, 16)
    const tv = await comoApp(ana, (db) => criaRecompensa(db, { titulo: 'Videogame', minutos: 30, custo: 8 }))
    const esperando = await comoApp(lia, (db) => pedeTroca(db, tv.id))

    const { passaram } = await juntos(
      comoApp(lia, (db) => pedeTroca(db, tv.id)),
      comoApp(ana, (db) => aprovaPedido(db, esperando.id)),
    )
    expect(passaram).toHaveLength(2)
    // 16 ganhos, 8 liberados: sobram 8, já reservados pela troca nova.
    expect(await comoApp(lia, (db) => leMeuSaldo(db))).toEqual({ saldo: 8 })
    expect(await erroDe(comoApp(lia, (db) => pedeTroca(db, tv.id)))).toMatchObject({ codigo: 'SALDO_INSUFICIENTE' })
  })
})
