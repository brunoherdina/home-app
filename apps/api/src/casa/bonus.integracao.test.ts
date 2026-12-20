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
import {
  aprovaMudancaDoBonus,
  leBonusDaCasa,
  leMudancasDoBonus,
  propoeMudancaDoBonus,
  recusaMudancaDoBonus,
} from './bonus.js'
import { criaTarefa, listaTarefas } from '../tarefas/servico.js'
import { gravaMinhaPreferencia } from '../tarefas/preferencia.js'
import { gravaMeuCompartilhamento } from '../tarefas/marcasDaCasa.js'
import { concluiTarefa } from '../tarefas/conclusao.js'

/**
 * O bônus da tarefa detestada como ajuste da casa (ADR-0038), contra o
 * Postgres de verdade: ligado ou não, de 1 a 5 pontos, e mudar precisa do sim
 * de todos os adultos, com registro.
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

async function adultoNovo(casaDe: string, apelido: string): Promise<string> {
  const id = await novaConta(apelido)
  const { codigo } = await comoApp(casaDe, (db) => criaConvite(db))
  await comoApp(id, (db) => entraComConvite(db, codigo))
  return id
}

describe('o bônus da tarefa detestada é ajuste da casa (ADR-0038)', () => {
  it('nasce ligado e valendo 2, como o +2 de antes, e sem nada no registro', async () => {
    const { ana, lia, louca } = await casaDeTres()
    expect(await comoApp(ana, (db) => leBonusDaCasa(db))).toEqual({ ativo: true, pontos: 2 })
    // A criança lê o valor: não é dado de ninguém.
    expect(await comoApp(lia, (db) => leBonusDaCasa(db))).toEqual({ ativo: true, pontos: 2 })
    expect(louca.valorDoBonus).toBe(2)
    expect(await comoApp(ana, (db) => leMudancasDoBonus(db))).toEqual({
      atual: { ativo: true, pontos: 2 },
      pendente: null,
      historico: [],
    })
  })

  it('a proposta espera o sim de todos os adultos, e aí vale', async () => {
    const { ana, beto } = await casaDeTres()
    const lixo = await comoApp(ana, (db) => criaTarefa(db, rodizio(ana)))

    const proposta = await comoApp(ana, (db) => propoeMudancaDoBonus(db, { ativo: true, pontos: 4 }))
    expect(proposta.atual).toEqual({ ativo: true, pontos: 2 })
    expect(proposta.pendente).toMatchObject({
      de: { ativo: true, pontos: 2 },
      para: { ativo: true, pontos: 4 },
      estado: 'pendente',
      propostaPor: ana,
      aprovadaPor: [ana],
    })
    // Enquanto espera, nada muda.
    expect((await daLista(ana, lixo.id))?.valorDoBonus).toBe(2)

    const depois = await comoApp(beto, (db) => aprovaMudancaDoBonus(db, proposta.pendente!.id))
    expect(depois.atual).toEqual({ ativo: true, pontos: 4 })
    expect(depois.pendente).toBeNull()
    expect(depois.historico[0]).toMatchObject({ estado: 'aprovada', aprovadaPor: [ana, beto] })
    expect(depois.historico[0]!.decididaEm).not.toBeNull()
    expect((await comoApp(ana, (db) => concluiTarefa(db, lixo.id))).pontos).toBe(3 + 4)
  })

  it('numa casa de um adulto só, a proposta vale na hora e fica no registro', async () => {
    const ana = await novaConta('Ana')
    await comoApp(ana, (db) => criaCasa(db, { nome: 'Casa da Ana', tipo: 'familia' }))
    const depois = await comoApp(ana, (db) => propoeMudancaDoBonus(db, { ativo: true, pontos: 3 }))
    expect(depois.atual).toEqual({ ativo: true, pontos: 3 })
    expect(depois.pendente).toBeNull()
    expect(depois.historico).toHaveLength(1)
    expect(depois.historico[0]).toMatchObject({ estado: 'aprovada', propostaPor: ana, aprovadaPor: [ana] })
  })

  it('um adulto recusa e nada muda; quem propôs pode cancelar', async () => {
    const { ana, beto } = await casaDeTres()
    const primeira = await comoApp(ana, (db) => propoeMudancaDoBonus(db, { ativo: false, pontos: 2 }))
    const recusada = await comoApp(beto, (db) => recusaMudancaDoBonus(db, primeira.pendente!.id))
    expect(recusada.atual).toEqual({ ativo: true, pontos: 2 })
    expect(recusada.historico[0]).toMatchObject({ estado: 'recusada', decididaPor: beto })

    const segunda = await comoApp(ana, (db) => propoeMudancaDoBonus(db, { ativo: true, pontos: 5 }))
    const cancelada = await comoApp(ana, (db) => recusaMudancaDoBonus(db, segunda.pendente!.id))
    expect(cancelada.historico[0]).toMatchObject({ estado: 'cancelada', decididaPor: ana })
    expect(cancelada.atual).toEqual({ ativo: true, pontos: 2 })

    // Decidida não volta: nem aprovar, nem recusar de novo.
    expect(await erroDe(comoApp(beto, (db) => aprovaMudancaDoBonus(db, segunda.pendente!.id)))).toMatchObject({
      codigo: 'MUDANCA_DECIDIDA',
    })
  })

  it('uma proposta por vez, e propor o que já está não vale', async () => {
    const { ana, beto } = await casaDeTres()
    expect(await erroDe(comoApp(ana, (db) => propoeMudancaDoBonus(db, { ativo: true, pontos: 2 })))).toMatchObject({
      codigo: 'NADA_MUDA',
    })
    await comoApp(ana, (db) => propoeMudancaDoBonus(db, { ativo: true, pontos: 4 }))
    expect(await erroDe(comoApp(beto, (db) => propoeMudancaDoBonus(db, { ativo: true, pontos: 1 })))).toMatchObject({
      codigo: 'MUDANCA_PENDENTE',
    })
  })

  it('adulto que entra enquanto a proposta espera também precisa aprovar', async () => {
    const { ana, beto } = await casaDeTres()
    const proposta = await comoApp(ana, (db) => propoeMudancaDoBonus(db, { ativo: true, pontos: 3 }))
    const carla = await adultoNovo(ana, 'Carla')
    const comBeto = await comoApp(beto, (db) => aprovaMudancaDoBonus(db, proposta.pendente!.id))
    expect(comBeto.pendente?.aprovadaPor).toEqual([ana, beto])
    expect(comBeto.atual.pontos).toBe(2)
    const comCarla = await comoApp(carla, (db) => aprovaMudancaDoBonus(db, proposta.pendente!.id))
    expect(comCarla.atual.pontos).toBe(3)
  })

  it('sem decisão em 7 dias, a proposta expira e nada muda', async () => {
    const { ana, beto } = await casaDeTres()
    const proposta = await comoApp(ana, (db) => propoeMudancaDoBonus(db, { ativo: true, pontos: 5 }))
    await admin.query(`update mudancas_do_bonus set criada_em = now() - interval '8 days' where id = $1`, [
      proposta.pendente!.id,
    ])
    const lido = await comoApp(beto, (db) => leMudancasDoBonus(db))
    expect(lido.pendente).toBeNull()
    expect(lido.historico[0]).toMatchObject({ id: proposta.pendente!.id, estado: 'expirada' })
    expect(lido.atual.pontos).toBe(2)
    // Expirada abre espaço para outra.
    await comoApp(beto, (db) => propoeMudancaDoBonus(db, { ativo: true, pontos: 1 }))
  })

  it('desligado, nenhuma tarefa tem bônus: nem a marca manual, nem a automática', async () => {
    const { ana, beto } = await casaDeTres()
    const manual = await comoApp(ana, (db) => criaTarefa(db, rodizio(ana, { titulo: 'Banheiro' })))
    const automatica = await comoApp(ana, (db) => criaTarefa(db, rodizio(ana, { bonusDetestada: false })))
    // O bônus automático conta só quem deixa ver as marcas (ADR-0037).
    await comoApp(ana, (db) => gravaMeuCompartilhamento(db, { outrosVeem: true }))
    await comoApp(beto, (db) => gravaMeuCompartilhamento(db, { outrosVeem: true }))
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, automatica.id, { valor: 'detesto' }))
    await comoApp(beto, (db) => gravaMinhaPreferencia(db, automatica.id, { valor: 'detesto' }))
    expect((await daLista(ana, automatica.id))?.bonusAutomatico).toBe(true)

    const proposta = await comoApp(ana, (db) => propoeMudancaDoBonus(db, { ativo: false, pontos: 2 }))
    await comoApp(beto, (db) => aprovaMudancaDoBonus(db, proposta.pendente!.id))
    expect(await daLista(ana, automatica.id)).toMatchObject({ valorDoBonus: 0, bonusAutomatico: false })
    expect((await comoApp(ana, (db) => concluiTarefa(db, manual.id))).pontos).toBe(3)
    expect((await comoApp(ana, (db) => concluiTarefa(db, automatica.id))).pontos).toBe(3)
  })

  it('criança não propõe, não aprova e não lê o registro', async () => {
    const { ana, lia } = await casaDeTres()
    const proposta = await comoApp(ana, (db) => propoeMudancaDoBonus(db, { ativo: true, pontos: 4 }))
    const tentativas = [
      () => comoApp(lia, (db) => propoeMudancaDoBonus(db, { ativo: false, pontos: 1 })),
      () => comoApp(lia, (db) => aprovaMudancaDoBonus(db, proposta.pendente!.id)),
      () => comoApp(lia, (db) => leMudancasDoBonus(db)),
    ]
    for (const tentativa of tentativas) {
      expect(await erroDe(tentativa())).toMatchObject({ codigo: 'SO_ADULTO' })
    }
    // Direto no banco: a função recusa, e a policy esconde o registro.
    const direto = await erroDe(
      comoApp(lia, (db) => db.execute(sql`select aprova_mudanca_do_bonus(${proposta.pendente!.id}::uuid)`)),
    )
    expect(codigoPg(direto)).toBe('C0008')
    const lidas = await comoApp(lia, (db) => db.execute(sql`select id from mudancas_do_bonus`))
    expect(lidas.rows).toHaveLength(0)
  })

  it('ninguém muda o bônus direto no banco, nem adulto', async () => {
    const { ana, casa } = await casaDeTres()
    const erro = await erroDe(
      comoApp(ana, (db) => db.execute(sql`update casas set bonus_pontos = 5 where id = ${casa.id}`)),
    )
    expect(codigoPg(erro)).toBe('42501')
    const escrita = await erroDe(
      comoApp(ana, (db) =>
        db.execute(
          sql`insert into mudancas_do_bonus (casa_id, de_ativo, de_pontos, ativo, pontos) values (${casa.id}, true, 2, true, 5)`,
        ),
      ),
    )
    expect(codigoPg(escrita)).toBe('42501')
  })

  it('o adulto não aprova nem lê a mudança de outra casa', async () => {
    const { ana } = await casaDeTres()
    const outra = await casaDeTres()
    const alheia = await comoApp(outra.ana, (db) => propoeMudancaDoBonus(db, { ativo: true, pontos: 4 }))
    expect(await erroDe(comoApp(ana, (db) => aprovaMudancaDoBonus(db, alheia.pendente!.id)))).toMatchObject({
      codigo: 'MUDANCA_NAO_ENCONTRADA',
    })
    expect((await comoApp(ana, (db) => leMudancasDoBonus(db))).pendente).toBeNull()
  })

  it('o banco recusa valor fora de 1 a 5', async () => {
    const { ana } = await casaDeTres()
    const erro = await erroDe(comoApp(ana, (db) => db.execute(sql`select propoe_mudanca_do_bonus(true, 6::smallint)`)))
    expect(codigoPg(erro)).toBe('23514')
  })
})
