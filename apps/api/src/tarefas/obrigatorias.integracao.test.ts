import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { CriarTarefa } from '@casa/contracts'
import * as schema from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { criaCasa } from '../casa/servico.js'
import { criaCrianca } from '../casa/crianca.js'
import { concluiTarefa } from './conclusao.js'
import { criaTarefa, editaTarefa, listaTarefas } from './servico.js'

/**
 * Tarefa obrigatória da criança contra o Postgres de verdade (ADR-0030).
 *
 * Três famílias de prova: o dia (`valeHoje` sai dos dias da semana e do
 * período, no relógio da casa), a autoridade (obrigatória de adulto é recusada
 * pela POLICY, não só pelo serviço) e a forma (os CHECKs de 0020 seguram o
 * que o contrato já recusa, para o caso de alguém escrever por fora dele).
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

const DOMINIO = '@obrigatorias.casa.test'
let contador = 0

async function novaConta(apelido: string): Promise<string> {
  const { rows } = await admin.query<{ id: string }>(
    `insert into moradores (apelido, cor, email) values ($1, 'moss', $2) returning id`,
    [apelido, `o${Date.now()}-${contador++}${DOMINIO}`],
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

/** Escreve como `casa_app`, por fora do serviço: o que sobra para recusar é a policy ou o CHECK. */
async function sqlComoApp(moradorId: string, texto: string, valores: unknown[]): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SET LOCAL ROLE casa_app')
    await client.query("select set_config('app.current_user_id', $1, true)", [moradorId])
    await client.query(texto, valores)
    await client.query('COMMIT')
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

/** Uma adulta (Ana) e uma criança (Lia). */
async function casaComCrianca() {
  const ana = await novaConta('Ana')
  const casa = await comoApp(ana, (db) => criaCasa(db, { nome: 'Casa da Lia', tipo: 'familia' }))
  const lia = await comoApp(ana, (db) => criaCrianca(db, { apelido: 'Lia', cor: 'coral', souResponsavel: true }))
  return { ana, lia: lia.id, casa }
}

/** O dia de hoje e o da semana no relógio da casa, e os vizinhos, como o banco os vê. */
async function diaDaCasa() {
  const { rows } = await admin.query<{ dow: number; hoje: string; ontem: string; amanha: string }>(`
    select extract(dow from d)::int as dow, d::text as hoje,
           (d - 1)::text as ontem, (d + 1)::text as amanha
      from (select (now() at time zone 'America/Sao_Paulo')::date as d) x
  `)
  return rows[0]!
}

function obrigatoriaDe(criancaId: string, campos: Partial<CriarTarefa> = {}): CriarTarefa {
  return {
    titulo: 'Arrumar a mochila',
    peso: 2,
    modo: 'fixo',
    responsavelId: criancaId,
    bonusDetestada: false,
    recorrencia: 'recorrente',
    prazo: null,
    obrigatoria: true,
    diasDaSemana: [0, 1, 2, 3, 4, 5, 6],
    inicio: null,
    fim: null,
    ...campos,
  }
}

async function valeHojePara(moradorId: string, tarefaId: string) {
  return (await comoApp(moradorId, (db) => listaTarefas(db))).find((t) => t.id === tarefaId)?.valeHoje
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

describe('obrigatória: o dia', () => {
  it('guarda dias e período e devolve como veio; todo dia e sem período vale hoje', async () => {
    const { ana, lia } = await casaComCrianca()
    const criada = await comoApp(ana, (db) => criaTarefa(db, obrigatoriaDe(lia)))
    expect(criada).toMatchObject({
      obrigatoria: true,
      diasDaSemana: [0, 1, 2, 3, 4, 5, 6],
      inicio: null,
      fim: null,
      valeHoje: true,
    })
    // A criança lê a mesma coisa: o dia é do relógio da casa, não de quem pergunta.
    expect(await valeHojePara(lia, criada.id)).toBe(true)
  })

  it('fora dos dias da semana não vale hoje', async () => {
    const { ana, lia } = await casaComCrianca()
    const { dow } = await diaDaCasa()
    const outrosDias = [0, 1, 2, 3, 4, 5, 6].filter((dia) => dia !== dow)
    const criada = await comoApp(ana, (db) => criaTarefa(db, obrigatoriaDe(lia, { diasDaSemana: outrosDias })))
    expect(criada.valeHoje).toBe(false)
    expect(await valeHojePara(lia, criada.id)).toBe(false)

    const soHoje = await comoApp(ana, (db) => editaTarefa(db, criada.id, obrigatoriaDe(lia, { diasDaSemana: [dow] })))
    expect(soHoje.valeHoje).toBe(true)
  })

  it('o período conta o primeiro e o último dia; antes de começar e depois de acabar não vale', async () => {
    const { ana, lia } = await casaComCrianca()
    const { hoje, ontem, amanha } = await diaDaCasa()
    const criada = await comoApp(ana, (db) => criaTarefa(db, obrigatoriaDe(lia, { inicio: hoje, fim: hoje })))
    expect(criada).toMatchObject({ inicio: hoje, fim: hoje, valeHoje: true })

    const comecaAmanha = await comoApp(ana, (db) => editaTarefa(db, criada.id, obrigatoriaDe(lia, { inicio: amanha })))
    expect(comecaAmanha.valeHoje).toBe(false)

    const acabouOntem = await comoApp(ana, (db) => editaTarefa(db, criada.id, obrigatoriaDe(lia, { fim: ontem })))
    expect(acabouOntem.valeHoje).toBe(false)
  })

  it('tarefa comum vale todo dia, sem dias nem período', async () => {
    const { ana, lia } = await casaComCrianca()
    const comum = await comoApp(ana, (db) =>
      criaTarefa(db, obrigatoriaDe(lia, { obrigatoria: false, diasDaSemana: null })),
    )
    expect(comum).toMatchObject({ obrigatoria: false, diasDaSemana: null, valeHoje: true })
  })
})

describe('frequência da tarefa comum (ADR-0041)', () => {
  const comum = (campos: Partial<CriarTarefa>): CriarTarefa => ({
    ...obrigatoriaDe('', { obrigatoria: false, diasDaSemana: null }),
    titulo: 'Trocar a roupa de cama',
    modo: 'aberta',
    responsavelId: null,
    ...campos,
  })

  it('vale só nos dias escolhidos, em qualquer modo, para o adulto e para a criança', async () => {
    const { ana, lia } = await casaComCrianca()
    const { dow } = await diaDaCasa()
    const deHoje = await comoApp(ana, (db) => criaTarefa(db, comum({ diasDaSemana: [dow] })))
    const deAmanha = await comoApp(ana, (db) =>
      criaTarefa(db, comum({ modo: 'rodizio', responsavelId: ana, diasDaSemana: [(dow + 1) % 7] })),
    )
    expect(deHoje).toMatchObject({ obrigatoria: false, diasDaSemana: [dow], valeHoje: true })
    expect(deAmanha.valeHoje).toBe(false)
    // As duas continuam na lista: quem esconde ou desce a de outro dia é a tela.
    expect(await valeHojePara(lia, deHoje.id)).toBe(true)
    expect(await valeHojePara(lia, deAmanha.id)).toBe(false)
  })

  it('fora do dia dá para adiantar: conta os pontos e passa a vez do rodízio', async () => {
    const { ana } = await casaComCrianca()
    const { dow } = await diaDaCasa()
    const criada = await comoApp(ana, (db) =>
      criaTarefa(db, comum({ modo: 'rodizio', responsavelId: ana, diasDaSemana: [(dow + 1) % 7] })),
    )
    const conclusao = await comoApp(ana, (db) => concluiTarefa(db, criada.id))
    expect(conclusao.pontos).toBe(2)
  })
})

describe('obrigatória: de quem é', () => {
  it('obrigatória de adulto é 422 com o motivo certo', async () => {
    const { ana } = await casaComCrianca()
    const erro = await erroDe(comoApp(ana, (db) => criaTarefa(db, obrigatoriaDe(ana))))
    expect(erro).toMatchObject({ status: 422, codigo: 'OBRIGATORIA_SO_DE_CRIANCA' })
  })

  it('por fora do serviço, a policy recusa obrigatória de adulto ao criar e ao editar', async () => {
    const { ana, lia, casa } = await casaComCrianca()
    const insert = await erroDe(
      sqlComoApp(
        ana,
        `insert into tarefas (casa_id, titulo, modo, responsavel_id, obrigatoria, dias_da_semana)
         values ($1, 'Pagar conta', 'fixo', $2, true, '{1}')`,
        [casa.id, ana],
      ),
    )
    expect(codigoPg(insert)).toBe('42501')

    const daLia = await comoApp(ana, (db) => criaTarefa(db, obrigatoriaDe(lia)))
    const update = await erroDe(
      sqlComoApp(ana, `update tarefas set responsavel_id = $1 where id = $2`, [ana, daLia.id]),
    )
    expect(codigoPg(update)).toBe('42501')
  })

  it('criança não mexe na obrigatória dela: só adulto edita tarefa', async () => {
    const { ana, lia } = await casaComCrianca()
    const daLia = await comoApp(ana, (db) => criaTarefa(db, obrigatoriaDe(lia)))
    const erro = await erroDe(
      comoApp(lia, (db) => editaTarefa(db, daLia.id, obrigatoriaDe(lia, { obrigatoria: false, diasDaSemana: null }))),
    )
    expect(erro).toMatchObject({ status: 403, codigo: 'SO_ADULTO' })
  })

  it('remover a criança não falha por ela ter obrigatória: a tarefa fica sem ninguém', async () => {
    const { ana, lia } = await casaComCrianca()
    const daLia = await comoApp(ana, (db) => criaTarefa(db, obrigatoriaDe(lia)))
    await admin.query(`delete from moradores where id = $1`, [lia])
    const { rows } = await admin.query<{ responsavel_id: string | null; obrigatoria: boolean }>(
      `select responsavel_id, obrigatoria from tarefas where id = $1`,
      [daLia.id],
    )
    expect(rows[0]).toEqual({ responsavel_id: null, obrigatoria: true })
  })
})

describe('obrigatória: a forma no banco', () => {
  it('os CHECKs de 0020 e 0029 recusam o que o contrato já recusa', async () => {
    const { lia, casa } = await casaComCrianca()
    const insere = (colunas: string, valores: string) =>
      erroDe(
        admin.query(
          `insert into tarefas (casa_id, titulo, responsavel_id, ${colunas}) values ($1, 'X', $2, ${valores})`,
          [casa.id, lia],
        ),
      )

    // Rodízio ou única não são obrigatórias.
    expect(codigoPg(await insere(`modo, obrigatoria, dias_da_semana`, `'rodizio', true, '{1}'`))).toBe('23514')
    expect(
      codigoPg(await insere(`modo, recorrencia, obrigatoria, dias_da_semana`, `'fixo', 'unica', true, '{1}'`)),
    ).toBe('23514')
    // Sem dias, com lista vazia, ou com dia fora de 0 a 6.
    expect(codigoPg(await insere(`modo, obrigatoria`, `'fixo', true`))).toBe('23514')
    expect(codigoPg(await insere(`modo, obrigatoria, dias_da_semana`, `'fixo', true, '{}'`))).toBe('23514')
    expect(codigoPg(await insere(`modo, obrigatoria, dias_da_semana`, `'fixo', true, '{7}'`))).toBe('23514')
    // Período numa tarefa comum, e dias numa de uma vez só (0029).
    expect(codigoPg(await insere(`modo, inicio`, `'fixo', '2027-02-01'`))).toBe('23514')
    expect(codigoPg(await insere(`modo, recorrencia, dias_da_semana`, `'fixo', 'unica', '{1}'`))).toBe('23514')
    expect(codigoPg(await insere(`modo, dias_da_semana`, `'fixo', '{}'`))).toBe('23514')
    expect(codigoPg(await insere(`modo, dias_da_semana`, `'fixo', '{7}'`))).toBe('23514')
    // Fim antes do começo.
    expect(
      codigoPg(
        await insere(
          `modo, obrigatoria, dias_da_semana, inicio, fim`,
          `'fixo', true, '{1}', '2027-02-01', '2027-01-01'`,
        ),
      ),
    ).toBe('23514')
  })
})
