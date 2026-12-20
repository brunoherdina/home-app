import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sql } from 'drizzle-orm'
import type { CriarTarefa, PedidoDeTroca } from '@casa/contracts'
import * as schema from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { criaCasa } from '../casa/servico.js'
import { criaCrianca } from '../casa/crianca.js'
import { aprovaPedido, leTroca, listaPedidos } from '../tarefas/pedido.js'
import { criaTarefa } from '../tarefas/servico.js'
import { criaRecompensa, pedeTroca } from './servico.js'
import { comecaUso, pausaUso } from './uso.js'

/**
 * O tempo da troca liberada contra o Postgres de verdade (ADR-0034).
 *
 * O que importa provar: o tempo é contado pelo relógio do banco e não por quem
 * chama (a criança não escreve hora nenhuma, nem por fora do serviço); o que
 * resta é os minutos menos os pedaços usados; um pedaço que ninguém pausou
 * para sozinho no fim do tempo; e só quem enxerga a troca mexe nela.
 *
 * Para o tempo "passar" sem esperar, o superusuário empurra as horas dos
 * pedaços para trás.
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

const DOMINIO = '@uso-da-troca.casa.test'
let contador = 0

async function novaConta(apelido: string): Promise<string> {
  const { rows } = await admin.query<{ id: string }>(
    `insert into moradores (apelido, cor, email) values ($1, 'moss', $2) returning id`,
    [apelido, `u${Date.now()}-${contador++}${DOMINIO}`],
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
  await Promise.all([pool.end(), admin.end()])
})

/**
 * Casa com Ana (adulta), Lia e Téo (crianças), pontos para a Lia e duas
 * recompensas: Videogame (30 min) e Bicicleta (sem tempo).
 */
async function casa() {
  const ana = await novaConta('Ana')
  const c = await comoApp(ana, (db) => criaCasa(db, { nome: 'Casa da Lia', tipo: 'familia' }))
  const lia = (await comoApp(ana, (db) => criaCrianca(db, { apelido: 'Lia', cor: 'coral', souResponsavel: true }))).id
  const teo = (await comoApp(ana, (db) => criaCrianca(db, { apelido: 'Téo', cor: 'sky', souResponsavel: true }))).id
  const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))
  for (const crianca of [lia, teo]) {
    await admin.query(`insert into conclusoes (tarefa_id, casa_id, morador_id, pontos) values ($1, $2, $3, 50)`, [
      cama.id,
      c.id,
      crianca,
    ])
  }
  const tv = await comoApp(ana, (db) => criaRecompensa(db, { titulo: 'Videogame', minutos: 30, custo: 5 }))
  const bici = await comoApp(ana, (db) => criaRecompensa(db, { titulo: 'Bicicleta', minutos: null, custo: 5 }))
  return { ana, lia, teo, tv, bici }
}

/** A criança pede e a Ana libera. */
async function liberada(ana: string, crianca: string, recompensaId: string): Promise<string> {
  const pedido = await comoApp(crianca, (db) => pedeTroca(db, recompensaId))
  await comoApp(ana, (db) => aprovaPedido(db, pedido.id))
  return pedido.id
}

/** Faz o tempo passar: empurra as horas dos pedaços da troca para trás. */
async function passam(pedidoId: string, minutos: number) {
  const cliente = await admin.connect()
  try {
    // Com o trigger de pausar ligado, mexer em `fim` fecharia o pedaço.
    await cliente.query('BEGIN')
    await cliente.query('alter table usos_da_troca disable trigger pausa_uso_da_troca')
    await cliente.query(
      `update usos_da_troca
          set inicio = inicio - make_interval(mins => $2),
              ate = ate - make_interval(mins => $2),
              fim = fim - make_interval(mins => $2)
        where pedido_id = $1`,
      [pedidoId, minutos],
    )
    await cliente.query('alter table usos_da_troca enable trigger pausa_uso_da_troca')
    await cliente.query('COMMIT')
  } catch (erro) {
    await cliente.query('ROLLBACK')
    throw erro
  } finally {
    cliente.release()
  }
}

async function uso(quem: string, pedidoId: string): Promise<PedidoDeTroca['uso']> {
  return (await comoApp(quem, (db) => leTroca(db, pedidoId))).uso
}

describe('tempo da troca (ADR-0034)', () => {
  it('liberada nasce com o tempo todo; pendente não tem uso', async () => {
    const { ana, lia, tv } = await casa()
    const pendente = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    const [daLista] = (await comoApp(lia, (db) => listaPedidos(db))).filter((p) => p.id === pendente.id)
    expect(daLista).toMatchObject({ uso: null })

    await comoApp(ana, (db) => aprovaPedido(db, pendente.id))
    expect(await uso(lia, pendente.id)).toEqual({ segundosRestantes: 1800, rodandoAte: null, usada: false })
    expect(await erroDe(comoApp(lia, (db) => pausaUso(db, pendente.id)))).toMatchObject({ codigo: 'TROCA_PARADA' })
  })

  it('começar, pausar e começar de novo: o restante é os minutos menos os pedaços', async () => {
    const { ana, lia, tv } = await casa()
    const id = await liberada(ana, lia, tv.id)

    await comoApp(lia, (db) => comecaUso(db, id))
    const rodando = await uso(lia, id)
    expect(rodando?.rodandoAte).not.toBeNull()
    expect(await erroDe(comoApp(lia, (db) => comecaUso(db, id)))).toMatchObject({ codigo: 'TROCA_JA_RODANDO' })

    await passam(id, 10)
    await comoApp(lia, (db) => pausaUso(db, id))
    const pausada = await uso(lia, id)
    expect(pausada).toMatchObject({ rodandoAte: null, usada: false })
    expect(pausada!.segundosRestantes).toBeGreaterThan(1195)
    expect(pausada!.segundosRestantes).toBeLessThanOrEqual(1200)

    // Pausada, o tempo não corre.
    await passam(id, 60)
    expect((await uso(lia, id))!.segundosRestantes).toBe(pausada!.segundosRestantes)

    // De novo: o pedaço novo acaba quando acabar o que sobrou.
    await comoApp(lia, (db) => comecaUso(db, id))
    const { rows } = await admin.query<{ duracao: number }>(
      `select extract(epoch from ate - inicio)::int as duracao from usos_da_troca where pedido_id = $1 and fim is null`,
      [id],
    )
    expect(rows[0]!.duracao).toBeGreaterThan(1195)
    expect(rows[0]!.duracao).toBeLessThanOrEqual(1200)
  })

  it('sem ninguém pausar, o tempo para sozinho no fim e a troca fica usada', async () => {
    const { ana, lia, tv } = await casa()
    const id = await liberada(ana, lia, tv.id)
    await comoApp(lia, (db) => comecaUso(db, id))
    await passam(id, 45)

    expect(await uso(lia, id)).toEqual({ segundosRestantes: 0, rodandoAte: null, usada: true })
    expect(await erroDe(comoApp(lia, (db) => comecaUso(db, id)))).toMatchObject({ codigo: 'TROCA_JA_USADA' })

    // Pausar depois do fim não estica nada: o pedaço fecha no fim natural.
    await comoApp(lia, (db) => pausaUso(db, id))
    const { rows } = await admin.query<{ ok: boolean }>(`select fim = ate as ok from usos_da_troca where pedido_id = $1`, [id])
    expect(rows[0]!.ok).toBe(true)
    expect((await uso(lia, id))!.usada).toBe(true)
  })

  it('recompensa sem tempo: "Usei" uma vez e pronto', async () => {
    const { ana, lia, bici } = await casa()
    const id = await liberada(ana, lia, bici.id)
    expect(await uso(lia, id)).toEqual({ segundosRestantes: null, rodandoAte: null, usada: false })

    await comoApp(lia, (db) => comecaUso(db, id))
    expect(await uso(lia, id)).toEqual({ segundosRestantes: null, rodandoAte: null, usada: true })
    expect(await erroDe(comoApp(lia, (db) => comecaUso(db, id)))).toMatchObject({ codigo: 'TROCA_JA_USADA' })
  })

  it('troca pendente não começa; troca de outra criança não existe para ela', async () => {
    const { ana, lia, teo, tv } = await casa()
    const pendente = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    expect(await erroDe(comoApp(lia, (db) => comecaUso(db, pendente.id)))).toMatchObject({
      codigo: 'TROCA_NAO_LIBERADA',
    })

    const daLia = await liberada(ana, lia, tv.id)
    expect(await erroDe(comoApp(teo, (db) => comecaUso(db, daLia)))).toMatchObject({ codigo: 'TROCA_NAO_ENCONTRADA' })
    const porFora = await erroDe(
      comoApp(teo, (db) =>
        db.execute(sql`insert into usos_da_troca (casa_id, pedido_id) values (casa_atual(), ${daLia})`),
      ),
    )
    expect(codigoPg(porFora)).toBe('42501')
  })

  it('o adulto começa e pausa a troca da criança; outra casa não', async () => {
    const { ana, lia, tv } = await casa()
    const id = await liberada(ana, lia, tv.id)
    await comoApp(ana, (db) => comecaUso(db, id))
    expect((await uso(lia, id))!.rodandoAte).not.toBeNull()
    await comoApp(ana, (db) => pausaUso(db, id))
    expect((await uso(lia, id))!.rodandoAte).toBeNull()

    const outro = await novaConta('Zé')
    await comoApp(outro, (db) => criaCasa(db, { nome: 'Outra casa', tipo: 'familia' }))
    expect(await erroDe(comoApp(outro, (db) => comecaUso(db, id)))).toMatchObject({ codigo: 'TROCA_NAO_ENCONTRADA' })
  })

  it('a hora é do banco: ninguém escreve início, fim natural nem apaga, nem por fora do serviço', async () => {
    const { ana, lia, tv } = await casa()
    const id = await liberada(ana, lia, tv.id)

    const comHora = await erroDe(
      comoApp(lia, (db) =>
        db.execute(
          sql`insert into usos_da_troca (casa_id, pedido_id, ate) values (casa_atual(), ${id}, now() + interval '5 hours')`,
        ),
      ),
    )
    expect(codigoPg(comHora)).toBe('42501')

    await comoApp(lia, (db) => comecaUso(db, id))
    const esticar = await erroDe(
      comoApp(lia, (db) => db.execute(sql`update usos_da_troca set ate = now() + interval '5 hours' where pedido_id = ${id}`)),
    )
    expect(codigoPg(esticar)).toBe('42501')

    // `fim` no passado distante não volta tempo: o trigger põe a hora dele.
    await comoApp(lia, (db) =>
      db.execute(sql`update usos_da_troca set fim = now() - interval '1 hour' where pedido_id = ${id}`),
    )
    const { rows } = await admin.query<{ ok: boolean }>(
      `select fim >= inicio as ok from usos_da_troca where pedido_id = $1`,
      [id],
    )
    expect(rows[0]!.ok).toBe(true)

    const apagar = await erroDe(comoApp(lia, (db) => db.execute(sql`delete from usos_da_troca where pedido_id = ${id}`)))
    expect(codigoPg(apagar)).toBe('42501')
  })

  it('dois Começar juntos: um começa, o outro ouve que já está rodando', async () => {
    const { ana, lia, tv } = await casa()
    const id = await liberada(ana, lia, tv.id)
    const resultados = await Promise.allSettled([
      comoApp(lia, (db) => comecaUso(db, id)),
      comoApp(ana, (db) => comecaUso(db, id)),
    ])
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const recusa = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(recusa.reason).toMatchObject({ codigo: 'TROCA_JA_RODANDO' })
  })
})
