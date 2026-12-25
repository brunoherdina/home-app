import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import pg from 'pg'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { CriarTarefa } from '@casa/contracts'
import * as schema from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { pool as poolDoApp } from '../db/pool.js'
import { criaCasa } from '../casa/servico.js'
import { criaConvite, entraComConvite } from '../casa/convite.js'
import { criaCrianca, revogaSessoesDaCrianca } from '../casa/crianca.js'
import { criaTarefa } from '../tarefas/servico.js'
import { concluiTarefa } from '../tarefas/conclusao.js'
import { aprovaPedido, pedeConclusao } from '../tarefas/pedido.js'
import { esqueceAparelho, guardaAparelho } from './aparelho.js'
import type { Carteiro, Mensagem } from './carteiro.js'
import { contaMinhasDeHoje, rodaLembretes } from './rodada.js'

/**
 * Os lembretes (ADR-0043) contra o Postgres de verdade, com um carteiro de
 * mentira: nada sai da máquina. O relógio é passado à rodada.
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

const DOMINIO = '@lembretes.casa.test'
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


const poolAuth = new pg.Pool({ connectionString: process.env.AUTH_DATABASE_URL, max: 2 })
afterAll(() => Promise.all([poolAuth.end(), poolDoApp.end()]))

// A reserva olha todas as casas do banco: aparelho de um teste não pode sobrar
// para o outro. Só os daqui, porque outro arquivo roda ao mesmo tempo.
const DAQUI = 'ExponentPushToken[teste-%'
beforeEach(() => admin.query('delete from aparelhos where token like $1', [DAQUI]))

const novoToken = () => `ExponentPushToken[teste-${contador++}]`

/** Hoje (dia de verdade) numa hora do relógio de São Paulo, que não tem horário de verão. */
function hojeAs(hora: number, minuto = 0): Date {
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  return new Date(`${dia}T${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}:00-03:00`)
}

async function roda(agora: Date, sumiram: string[] = []): Promise<Record<string, string>> {
  const saida: Mensagem[] = []
  const carteiro: Carteiro = {
    entrega: vi.fn(async (mensagens: readonly Mensagem[]) => {
      saida.push(...mensagens)
      return sumiram
    }),
    confere: async () => [],
  }
  await rodaLembretes({ poolAuth, carteiro, log: { info: () => {}, error: () => {} }, agora })
  return Object.fromEntries(saida.map(({ token, aviso }) => [token, aviso.corpo]))
}

/** Liga como se fosse ontem: a escolha feita hoje depois da hora só começa amanhã. */
async function liga(moradorId: string, hora: number | null, pedidos = false): Promise<string> {
  const token = novoToken()
  await comoApp(moradorId, (db) => guardaAparelho(db, { token, hora, pedidos }))
  await admin.query(
    `update aparelhos set lembrado_em = null, avisado_em = $2::timestamptz - interval '1 day' where token = $1`,
    [token, hojeAs(8)],
  )
  return token
}

async function pedeAs(pedidoId: string, quando: Date) {
  await admin.query('update pedidos set criado_em = $2 where id = $1', [pedidoId, quando])
}

describe('lembrete do dia', () => {
  it('diz quantas tarefas são de quem recebe, na hora escolhida, uma vez por dia', async () => {
    const { ana, beto } = await casaDeTres()
    await comoApp(ana, (db) => criaTarefa(db, tarefa({ titulo: 'Lixo', modo: 'rodizio', responsavelId: ana })))
    await comoApp(ana, (db) => criaTarefa(db, tarefa({ titulo: 'Horta', modo: 'fixo', responsavelId: ana })))
    await comoApp(ana, (db) => criaTarefa(db, tarefa({ titulo: 'Gato', modo: 'fixo', responsavelId: beto })))
    const daAna = await liga(ana, 17)
    const doBeto = await liga(beto, 18)

    expect(await roda(hojeAs(16, 59))).toEqual({})
    expect(await roda(hojeAs(17))).toEqual({ [daAna]: 'Hoje tem 2 tarefas com você.' })
    expect(await roda(hojeAs(17, 1))).toEqual({})
    expect(await roda(hojeAs(18))).toEqual({ [doBeto]: 'Hoje tem 1 tarefa com você.' })
  })

  it('não conta a feita, a livre, a de outro dia nem a que espera confirmar; sem nada, não avisa', async () => {
    const { ana, lia, louca } = await casaDeTres()
    const { rows } = await admin.query<{ dow: number }>(
      `select extract(dow from (now() at time zone 'America/Sao_Paulo')::date)::int as dow`,
    )
    const feita = await comoApp(ana, (db) => criaTarefa(db, tarefa({ modo: 'fixo', responsavelId: ana })))
    await comoApp(ana, (db) => concluiTarefa(db, feita.id))
    await comoApp(ana, (db) =>
      criaTarefa(db, tarefa({ modo: 'fixo', responsavelId: ana, diasDaSemana: [(rows[0]!.dow + 1) % 7] })),
    )
    const daLia = await comoApp(ana, (db) => criaTarefa(db, tarefa({ modo: 'fixo', responsavelId: lia })))
    expect(await comoApp(lia, contaMinhasDeHoje)).toBe(1)
    await comoApp(lia, (db) => pedeConclusao(db, daLia.id))
    expect(louca.responsavelId).toBeNull()

    await liga(ana, 17)
    await liga(lia, 17)
    expect(await roda(hojeAs(17))).toEqual({})
  })

  it('worker que ficou fora do ar não manda o lembrete da manhã à noite', async () => {
    const { ana } = await casaDeTres()
    await comoApp(ana, (db) => criaTarefa(db, tarefa({ modo: 'fixo', responsavelId: ana })))
    const token = await liga(ana, 8)
    expect(await roda(hojeAs(11))).toEqual({})
    expect(await roda(hojeAs(10, 59))).toHaveProperty([token])
  })

  it('abrir o app de novo não repete o aviso; mudar para uma hora que já passou espera amanhã', async () => {
    const { ana } = await casaDeTres()
    await comoApp(ana, (db) => criaTarefa(db, tarefa({ modo: 'fixo', responsavelId: ana })))
    const token = await liga(ana, 17)
    expect(await roda(hojeAs(17))).toHaveProperty([token])
    await comoApp(ana, (db) => guardaAparelho(db, { token, hora: 17, pedidos: false }))
    expect(await roda(hojeAs(17, 5))).toEqual({})
    await comoApp(ana, (db) => guardaAparelho(db, { token, hora: 19, pedidos: false }))
    expect(await roda(hojeAs(19))).toEqual({})
  })

  it('dois celulares da mesma pessoa recebem os dois', async () => {
    const { ana } = await casaDeTres()
    await comoApp(ana, (db) => criaTarefa(db, tarefa({ modo: 'fixo', responsavelId: ana })))
    const um = await liga(ana, 17)
    const dois = await liga(ana, 17)
    expect(Object.keys(await roda(hojeAs(17))).sort()).toEqual([um, dois].sort())
  })
})

describe('aviso de pedido', () => {
  it('junta os pedidos, respeita os 30 minutos e só vai para o adulto que quis', async () => {
    const { ana, beto, lia, louca } = await casaDeTres()
    const daAna = await liga(ana, null, true)
    await liga(beto, null, false)
    const outra = await comoApp(ana, (db) => criaTarefa(db, tarefa({ titulo: 'Horta' })))
    const mais = await comoApp(ana, (db) => criaTarefa(db, tarefa({ titulo: 'Gato' })))

    await pedeAs((await comoApp(lia, (db) => pedeConclusao(db, louca.id))).id, hojeAs(10))
    expect(await roda(hojeAs(10, 1))).toEqual({ [daAna]: 'Tem 1 pedido para você confirmar.' })
    expect(await roda(hojeAs(10, 2))).toEqual({})

    await pedeAs((await comoApp(lia, (db) => pedeConclusao(db, outra.id))).id, hojeAs(10, 5))
    await pedeAs((await comoApp(lia, (db) => pedeConclusao(db, mais.id))).id, hojeAs(10, 6))
    expect(await roda(hojeAs(10, 20))).toEqual({})
    expect(await roda(hojeAs(10, 31))).toEqual({ [daAna]: 'Tem 3 pedidos para você confirmar.' })
    expect(await roda(hojeAs(12))).toEqual({})
  })

  it('pedido da noite espera as 8h, e o já respondido não avisa', async () => {
    const { ana, lia, louca } = await casaDeTres()
    const token = await liga(ana, null, true)
    const outra = await comoApp(ana, (db) => criaTarefa(db, tarefa({ titulo: 'Horta' })))
    const pedido = await comoApp(lia, (db) => pedeConclusao(db, louca.id))
    await pedeAs(pedido.id, hojeAs(7))
    expect(await roda(hojeAs(7, 59))).toEqual({})
    expect(await roda(hojeAs(21))).toEqual({})
    expect(await roda(hojeAs(8))).toHaveProperty([token])

    const segundo = await comoApp(lia, (db) => pedeConclusao(db, outra.id))
    await pedeAs(segundo.id, hojeAs(9))
    await comoApp(ana, (db) => aprovaPedido(db, segundo.id))
    await comoApp(ana, (db) => aprovaPedido(db, pedido.id))
    expect(await roda(hojeAs(10))).toEqual({})
  })

  it('a conta de criança não liga o aviso de pedido, e casa nenhuma recebe o da outra', async () => {
    const a = await casaDeTres()
    const b = await casaDeTres()
    await liga(a.lia, null, true)
    await liga(b.ana, null, true)
    await pedeAs((await comoApp(a.lia, (db) => pedeConclusao(db, a.louca.id))).id, hojeAs(10))
    expect(await roda(hojeAs(10, 1))).toEqual({})
  })
})

describe('de quem é o aparelho', () => {
  const donos = async () =>
    Object.fromEntries((await admin.query('select token, morador_id from aparelhos where token like $1', [DAQUI])).rows.map((r) => [r.token, r.morador_id]))

  it('o mesmo celular com outra conta passa a ser só da nova', async () => {
    const a = await casaDeTres()
    const b = await casaDeTres()
    const token = await liga(a.ana, 17)
    await comoApp(b.ana, (db) => guardaAparelho(db, { token, hora: 18, pedidos: false }))
    expect(await donos()).toEqual({ [token]: b.ana })
    // E quem saiu não desliga mais o que não é dele.
    await comoApp(a.ana, (db) => esqueceAparelho(db, { token }))
    expect(await donos()).toEqual({ [token]: b.ana })
    await comoApp(b.ana, (db) => esqueceAparelho(db, { token }))
    expect(await donos()).toEqual({})
  })

  it('ninguém lê nem desliga o de outro adulto, nem escreve direto na tabela', async () => {
    const { ana, beto } = await casaDeTres()
    const token = await liga(ana, 17)
    expect(await comoApp(beto, (db) => db.select().from(schema.aparelhos))).toEqual([])
    await comoApp(beto, (db) => esqueceAparelho(db, { token }))
    expect(await donos()).toEqual({ [token]: ana })
    const erro = await erroDe(
      comoApp(beto, (db) =>
        db.insert(schema.aparelhos).values({ token: novoToken(), moradorId: ana, avisadoEm: sql`now()` }),
      ),
    )
    expect(codigoPg(erro)).toBe('42501')
  })

  it('a API não alcança as funções do worker', async () => {
    const { ana } = await casaDeTres()
    for (const chamada of ['reserva_lembretes_do_dia(now())', 'reserva_avisos_de_pedido(now())', "esquece_aparelhos('{}')"]) {
      const erro = await erroDe(comoApp(ana, (db) => db.execute(sql.raw(`select * from ${chamada}`))))
      expect(codigoPg(erro)).toBe('42501')
    }
  })

  it('desligar o celular da criança desliga os avisos dela', async () => {
    const { ana, lia } = await casaDeTres()
    const token = await liga(ana, 17)
    await liga(lia, 17)
    await comoApp(ana, (db) => revogaSessoesDaCrianca(db, lia))
    expect(await donos()).toEqual({ [token]: ana })
  })

  it('endereço que não existe mais sai da tabela, e ninguém passa de dez celulares', async () => {
    const { ana } = await casaDeTres()
    await comoApp(ana, (db) => criaTarefa(db, tarefa({ modo: 'fixo', responsavelId: ana })))
    const sumiu = await liga(ana, 17)
    await roda(hojeAs(17), [sumiu])
    expect(await donos()).toEqual({})
    for (let i = 0; i < 12; i++) await liga(ana, 17)
    expect(Object.keys(await donos())).toHaveLength(10)
  })
})
