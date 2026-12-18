import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sql } from 'drizzle-orm'
import type { CriarTarefa } from '@casa/contracts'
import * as schema from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { criaCasa } from './servico.js'
import { criaCrianca } from './crianca.js'
import { gravaAjustesDaCrianca, leAjustesDaCrianca, leMeusAjustes } from './ajustes.js'
import { criaRecompensa, pedeTroca } from '../recompensas/servico.js'
import { aprovaPedido, pedeConclusao, recusaPedido } from '../tarefas/pedido.js'
import { criaTarefa } from '../tarefas/servico.js'

/**
 * Ajustes da criança e as duas regras novas da troca (ADR-0031), contra o
 * Postgres de verdade: o limite de pontos por dia e as obrigatórias de hoje
 * antes de trocar. Quem recusa é o trigger `saldo_cobre_a_troca` (0021), no
 * pedido e na liberação; o serviço só dá nome à recusa.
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

const DOMINIO = '@ajustes.casa.test'
let contador = 0

async function novaConta(apelido: string): Promise<string> {
  const { rows } = await admin.query<{ id: string }>(
    `insert into moradores (apelido, cor, email) values ($1, 'moss', $2) returning id`,
    [apelido, `a${Date.now()}-${contador++}${DOMINIO}`],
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

/** Uma adulta (Ana), uma criança (Lia) com 20 pontos e duas recompensas, de 3 e de 4 pontos. */
async function casaComSaldo() {
  const ana = await novaConta('Ana')
  const casa = await comoApp(ana, (db) => criaCasa(db, { nome: 'Casa da Lia', tipo: 'familia' }))
  const lia = (await comoApp(ana, (db) => criaCrianca(db, { apelido: 'Lia', cor: 'coral', souResponsavel: true }))).id
  const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))
  await admin.query(`insert into conclusoes (tarefa_id, casa_id, morador_id, pontos) values ($1, $2, $3, 20)`, [
    cama.id,
    casa.id,
    lia,
  ])
  const tv = await comoApp(ana, (db) => criaRecompensa(db, { titulo: 'Videogame', minutos: 30, custo: 3 }))
  const bici = await comoApp(ana, (db) => criaRecompensa(db, { titulo: 'Bicicleta', minutos: null, custo: 4 }))
  return { ana, casa, lia, tv, bici }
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

describe('ajustes da criança', () => {
  it('sem gravar, não há limite; o adulto grava, e a criança lê só os dela', async () => {
    const { ana, lia } = await casaComSaldo()
    expect(await comoApp(ana, (db) => leAjustesDaCrianca(db, lia))).toEqual({ limiteDiario: null })

    expect(await comoApp(ana, (db) => gravaAjustesDaCrianca(db, lia, { limiteDiario: 10 }))).toEqual({ limiteDiario: 10 })
    expect(await comoApp(ana, (db) => gravaAjustesDaCrianca(db, lia, { limiteDiario: 6 }))).toEqual({ limiteDiario: 6 })
    expect(await comoApp(lia, (db) => leMeusAjustes(db))).toEqual({ limiteDiario: 6 })
    // Adulto não tem ajustes: lê o padrão.
    expect(await comoApp(ana, (db) => leMeusAjustes(db))).toEqual({ limiteDiario: null })

    expect(await comoApp(ana, (db) => gravaAjustesDaCrianca(db, lia, { limiteDiario: null }))).toEqual({
      limiteDiario: null,
    })
  })

  it('a criança não grava; um adulto de outra casa não alcança', async () => {
    const { lia } = await casaComSaldo()
    const outra = await casaComSaldo()
    expect(await erroDe(comoApp(lia, (db) => gravaAjustesDaCrianca(db, lia, { limiteDiario: 500 })))).toMatchObject({
      status: 403,
      codigo: 'SO_ADULTO',
    })
    expect(await erroDe(comoApp(outra.ana, (db) => leAjustesDaCrianca(db, lia)))).toMatchObject({ status: 404 })
    expect(
      await erroDe(comoApp(outra.ana, (db) => gravaAjustesDaCrianca(db, lia, { limiteDiario: 1 }))),
    ).toMatchObject({ status: 404 })
  })

  it('por fora do serviço, a policy recusa: criança gravando, e ajustes de um adulto', async () => {
    const { ana, lia } = await casaComSaldo()
    const daCrianca = await erroDe(
      comoApp(lia, (db) =>
        db.execute(sql`insert into ajustes_da_crianca (crianca_id, casa_id, limite_diario) values (${lia}, casa_atual(), 500)`),
      ),
    )
    expect(codigoPg(daCrianca)).toBe('42501')
    const deAdulto = await erroDe(
      comoApp(ana, (db) =>
        db.execute(sql`insert into ajustes_da_crianca (crianca_id, casa_id, limite_diario) values (${ana}, casa_atual(), 5)`),
      ),
    )
    expect(codigoPg(deAdulto)).toBe('42501')
  })

  it('remover a criança leva os ajustes junto', async () => {
    const { ana, lia } = await casaComSaldo()
    await comoApp(ana, (db) => gravaAjustesDaCrianca(db, lia, { limiteDiario: 5 }))
    await admin.query(`delete from moradores where id = $1`, [lia])
    const { rows } = await admin.query(`select 1 from ajustes_da_crianca where crianca_id = $1`, [lia])
    expect(rows).toHaveLength(0)
  })
})

describe('limite de pontos por dia', () => {
  it('conta as trocas liberadas e as pendentes do dia; recusada não conta', async () => {
    const { ana, lia, tv, bici } = await casaComSaldo()
    await comoApp(ana, (db) => gravaAjustesDaCrianca(db, lia, { limiteDiario: 6 }))

    const primeira = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    // 3 pendentes + 4 = 7 > 6.
    expect(await erroDe(comoApp(lia, (db) => pedeTroca(db, bici.id)))).toMatchObject({
      status: 409,
      codigo: 'LIMITE_DO_DIA',
    })
    // 3 + 3 = 6 cabe.
    const segunda = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    await comoApp(ana, (db) => aprovaPedido(db, primeira.id))
    await comoApp(ana, (db) => recusaPedido(db, segunda.id))

    // A recusada saiu da conta: 3 liberadas + 3 cabe de novo.
    await comoApp(lia, (db) => pedeTroca(db, tv.id))
  })

  it('a troca de ontem não conta no limite de hoje', async () => {
    const { ana, lia, tv, bici } = await casaComSaldo()
    await comoApp(ana, (db) => gravaAjustesDaCrianca(db, lia, { limiteDiario: 4 }))
    const ontem = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    await admin.query(`update pedidos set criado_em = criado_em - interval '1 day' where id = $1`, [ontem.id])
    await comoApp(lia, (db) => pedeTroca(db, bici.id))
  })

  it('baixar o limite depois do pedido segura a liberação', async () => {
    const { ana, lia, bici } = await casaComSaldo()
    const pedido = await comoApp(lia, (db) => pedeTroca(db, bici.id))
    await comoApp(ana, (db) => gravaAjustesDaCrianca(db, lia, { limiteDiario: 3 }))
    expect(await erroDe(comoApp(ana, (db) => aprovaPedido(db, pedido.id)))).toMatchObject({ codigo: 'LIMITE_DO_DIA' })
  })
})

describe('obrigatórias de hoje antes da troca', () => {
  async function comObrigatoria() {
    const base = await casaComSaldo()
    const mochila = await comoApp(base.ana, (db) =>
      criaTarefa(
        db,
        tarefa({
          titulo: 'Arrumar a mochila',
          modo: 'fixo',
          responsavelId: base.lia,
          obrigatoria: true,
          diasDaSemana: [0, 1, 2, 3, 4, 5, 6],
        }),
      ),
    )
    return { ...base, mochila }
  }

  it('sem a obrigatória, não pede troca; com o "Fiz" esperando, pede; liberar espera a confirmação', async () => {
    const { ana, lia, tv, mochila } = await comObrigatoria()
    expect(await erroDe(comoApp(lia, (db) => pedeTroca(db, tv.id)))).toMatchObject({
      status: 409,
      codigo: 'OBRIGATORIAS_ANTES_DA_TROCA',
    })

    const fiz = await comoApp(lia, (db) => pedeConclusao(db, mochila.id))
    const troca = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    expect(await erroDe(comoApp(ana, (db) => aprovaPedido(db, troca.id)))).toMatchObject({
      codigo: 'OBRIGATORIAS_ANTES_DA_TROCA',
    })

    await comoApp(ana, (db) => aprovaPedido(db, fiz.id))
    await comoApp(ana, (db) => aprovaPedido(db, troca.id))
  })

  it('a obrigatória que não vale hoje não trava', async () => {
    const { ana, lia, tv, mochila } = await comObrigatoria()
    const { rows } = await admin.query<{ dow: number }>(
      `select extract(dow from (now() at time zone 'America/Sao_Paulo')::date)::int as dow`,
    )
    const outroDia = (rows[0]!.dow + 1) % 7
    await admin.query(`update tarefas set dias_da_semana = $1 where id = $2`, [[outroDia], mochila.id])
    await comoApp(lia, (db) => pedeTroca(db, tv.id))
    void ana
  })

  it('a obrigatória de outra criança não trava esta', async () => {
    const { ana, lia, tv, mochila } = await comObrigatoria()
    const leo = (await comoApp(ana, (db) => criaCrianca(db, { apelido: 'Leo', cor: 'moss', souResponsavel: true }))).id
    await admin.query(`update tarefas set responsavel_id = $1 where id = $2`, [leo, mochila.id])
    await comoApp(lia, (db) => pedeTroca(db, tv.id))
  })
})
