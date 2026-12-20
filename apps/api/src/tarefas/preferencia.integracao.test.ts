import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sql } from 'drizzle-orm'
import type { CriarTarefa } from '@casa/contracts'
import * as schema from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { criaCasa } from '../casa/servico.js'
import { criaConvite, entraComConvite } from '../casa/convite.js'
import { criaCrianca } from '../casa/crianca.js'
import { apagaTarefa, criaTarefa } from './servico.js'
import { gravaMinhaPreferencia, leMinhaPreferencia, leMinhasPreferencias } from './preferencia.js'

/**
 * "Curto" e "Detesto" na tarefa (ADR-0035), contra o Postgres de verdade. A
 * prova que importa é a de privacidade: quem mora junto não lê a marca de
 * ninguém — nem pelo serviço, nem pela tabela crua com `SET ROLE casa_app`.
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

const DOMINIO = '@preferencia.casa.test'
const RECUSADO_PELA_POLICY = '42501'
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

describe('curto e detesto na tarefa (ADR-0035)', () => {
  it('sem marca é tanto faz; marcar, trocar e voltar para tanto faz', async () => {
    const { ana, louca } = await casaDeTres()
    expect(await comoApp(ana, (db) => leMinhaPreferencia(db, louca.id))).toEqual({ valor: null })

    expect(await comoApp(ana, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'curto' }))).toEqual({ valor: 'curto' })
    expect(await comoApp(ana, (db) => leMinhaPreferencia(db, louca.id))).toEqual({ valor: 'curto' })

    expect(await comoApp(ana, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'detesto' }))).toEqual({
      valor: 'detesto',
    })
    expect(await comoApp(ana, (db) => leMinhaPreferencia(db, louca.id))).toEqual({ valor: 'detesto' })

    expect(await comoApp(ana, (db) => gravaMinhaPreferencia(db, louca.id, { valor: null }))).toEqual({ valor: null })
    expect(await comoApp(ana, (db) => leMinhaPreferencia(db, louca.id))).toEqual({ valor: null })
    // Tanto faz não fica guardado: a linha sai.
    const { rows } = await admin.query(`select 1 from preferencias where tarefa_id = $1`, [louca.id])
    expect(rows).toHaveLength(0)
  })

  it('quem mora junto não lê a marca de ninguém, nem pela tabela crua', async () => {
    const { ana, beto, louca } = await casaDeTres()
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'detesto' }))

    // Pelo serviço: o Beto vê só a dele, que é nenhuma.
    expect(await comoApp(beto, (db) => leMinhaPreferencia(db, louca.id))).toEqual({ valor: null })
    // Pela tabela, sem filtro nenhum: a policy devolve zero linha para o Beto.
    const daCasa = await comoApp(beto, (db) => db.execute<{ n: number }>(sql`select count(*)::int as n from preferencias`))
    expect(daCasa.rows[0]?.n).toBe(0)
    const daAna = await comoApp(ana, (db) => db.execute<{ n: number }>(sql`select count(*)::int as n from preferencias`))
    expect(daAna.rows[0]?.n).toBe(1)

    // Cada um tem a sua, sem mexer na do outro.
    await comoApp(beto, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'curto' }))
    expect(await comoApp(ana, (db) => leMinhaPreferencia(db, louca.id))).toEqual({ valor: 'detesto' })
    expect(await comoApp(beto, (db) => leMinhaPreferencia(db, louca.id))).toEqual({ valor: 'curto' })
  })

  it('ninguém marca, troca ou apaga a marca de outra pessoa', async () => {
    const { ana, beto, louca } = await casaDeTres()
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'detesto' }))

    const emNomeDaAna = await erroDe(
      comoApp(beto, (db) =>
        db.execute(
          sql`insert into preferencias (casa_id, morador_id, tarefa_id, valor) values (casa_atual(), ${ana}, ${louca.id}, 'curto')`,
        ),
      ),
    )
    expect(codigoPg(emNomeDaAna)).toBe(RECUSADO_PELA_POLICY)

    const trocou = await comoApp(beto, (db) =>
      db.execute(sql`update preferencias set valor = 'curto' where morador_id = ${ana} returning 1`),
    )
    expect(trocou.rows).toHaveLength(0)
    const apagou = await comoApp(beto, (db) =>
      db.execute(sql`delete from preferencias where morador_id = ${ana} returning 1`),
    )
    expect(apagou.rows).toHaveLength(0)
    expect(await comoApp(ana, (db) => leMinhaPreferencia(db, louca.id))).toEqual({ valor: 'detesto' })
  })

  it('a criança marca a própria (fatia 5), e sem a chave ninguém vê', async () => {
    const { ana, lia, louca } = await casaDeTres()
    expect(await comoApp(lia, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'curto' }))).toEqual({ valor: 'curto' })
    expect(await comoApp(lia, (db) => leMinhaPreferencia(db, louca.id))).toEqual({ valor: 'curto' })
    // A chave da criança nasce desligada: o adulto não vê a linha dela.
    const daAna = await comoApp(ana, (db) => db.execute<{ n: number }>(sql`select count(*)::int as n from preferencias`))
    expect(daAna.rows[0]?.n).toBe(0)
    // E a criança não marca em nome de ninguém.
    const emNomeDaAna = await erroDe(
      comoApp(lia, (db) =>
        db.execute(
          sql`insert into preferencias (casa_id, morador_id, tarefa_id, valor) values (casa_atual(), ${ana}, ${louca.id}, 'curto')`,
        ),
      ),
    )
    expect(codigoPg(emNomeDaAna)).toBe(RECUSADO_PELA_POLICY)
  })

  it('tarefa de outra casa é 404, e a policy recusa a linha crua', async () => {
    const { louca } = await casaDeTres()
    const outra = await casaDeTres()
    expect(await erroDe(comoApp(outra.ana, (db) => leMinhaPreferencia(db, louca.id)))).toMatchObject({ status: 404 })
    expect(
      await erroDe(comoApp(outra.ana, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'detesto' }))),
    ).toMatchObject({ status: 404 })
    const cru = await erroDe(
      comoApp(outra.ana, (db) =>
        db.execute(
          sql`insert into preferencias (casa_id, morador_id, tarefa_id, valor) values (casa_atual(), ${outra.ana}, ${louca.id}, 'detesto')`,
        ),
      ),
    )
    expect(codigoPg(cru)).toBe(RECUSADO_PELA_POLICY)
  })

  it('apagar a tarefa leva as marcas junto', async () => {
    const { ana, beto, louca } = await casaDeTres()
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'detesto' }))
    await comoApp(beto, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'curto' }))
    await comoApp(ana, (db) => apagaTarefa(db, louca.id))
    const { rows } = await admin.query(`select 1 from preferencias where tarefa_id = $1`, [louca.id])
    expect(rows).toHaveLength(0)
  })

  it('todas as minhas marcas: só as minhas, sem as de quem mora junto', async () => {
    const { ana, beto, lia, louca } = await casaDeTres()
    const lixo = await comoApp(ana, (db) => criaTarefa(db, tarefa({ titulo: 'Levar o lixo' })))
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'curto' }))
    await comoApp(ana, (db) => gravaMinhaPreferencia(db, lixo.id, { valor: 'detesto' }))
    await comoApp(beto, (db) => gravaMinhaPreferencia(db, louca.id, { valor: 'detesto' }))

    const daAna = await comoApp(ana, (db) => leMinhasPreferencias(db))
    expect([...daAna.preferencias].sort((a, b) => a.valor.localeCompare(b.valor))).toEqual([
      { tarefaId: louca.id, valor: 'curto' },
      { tarefaId: lixo.id, valor: 'detesto' },
    ])
    expect(await comoApp(beto, (db) => leMinhasPreferencias(db))).toEqual({
      preferencias: [{ tarefaId: louca.id, valor: 'detesto' }],
    })
    // A criança lê as dela, que aqui são nenhuma.
    expect(await comoApp(lia, (db) => leMinhasPreferencias(db))).toEqual({ preferencias: [] })
  })
})
