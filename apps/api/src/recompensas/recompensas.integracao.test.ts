import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sql } from 'drizzle-orm'
import type { CriarTarefa } from '@casa/contracts'
import * as schema from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { criaCasa } from '../casa/servico.js'
import { criaCrianca } from '../casa/crianca.js'
import { lePontosDaCasa } from '../tarefas/conclusao.js'
import { aprovaPedido, listaPedidos, recusaPedido } from '../tarefas/pedido.js'
import { criaTarefa } from '../tarefas/servico.js'
import {
  criaRecompensa,
  editaRecompensa,
  leMeuSaldo,
  leSaldoDaCrianca,
  listaRecompensas,
  pedeTroca,
  removeRecompensa,
} from './servico.js'

/**
 * Recompensas e trocas contra o Postgres de verdade (ADR-0022).
 *
 * O que importa provar: o saldo nunca fica negativo — nem com troca pendente
 * reservando pontos, nem com dois adultos aprovando juntos — e a criança não
 * escolhe o preço. Várias asserções escrevem direto na tabela, por fora dos
 * serviços, porque quem recusa é o banco (policy e trigger).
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


const DOMINIO = '@recompensas.casa.test'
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
  await Promise.all([pool.end(), admin.end()])
})

/** Pontos ganhos pela criança, semeados por fora (como se tarefas aprovadas). */
async function ganha(casa: { id: string }, criancaId: string, tarefaId: string, pontos: number[]) {
  for (const p of pontos) {
    await admin.query(`insert into conclusoes (tarefa_id, casa_id, morador_id, pontos) values ($1, $2, $3, $4)`, [
      tarefaId,
      casa.id,
      criancaId,
      p,
    ])
  }
}

/**
 * Trocas pendentes semeadas pelo superusuário com o trigger desligado: o
 * cenário que o trigger impede na entrada, para provar que ele segura também
 * na aprovação.
 */
async function semeiaTrocas(casaId: string, criancaId: string, recompensaId: string, quantas: number) {
  const cliente = await admin.connect()
  try {
    await cliente.query('BEGIN')
    await cliente.query('alter table pedidos disable trigger saldo_cobre_a_troca')
    const ids: string[] = []
    for (let i = 0; i < quantas; i++) {
      const { rows } = await cliente.query<{ id: string }>(
        `insert into pedidos (casa_id, crianca_id, tipo, recompensa_id, custo, minutos)
         values ($1, $2, 'trocar_recompensa', $3, 8, 30) returning id`,
        [casaId, criancaId, recompensaId],
      )
      ids.push(rows[0]!.id)
    }
    await cliente.query('alter table pedidos enable trigger saldo_cobre_a_troca')
    await cliente.query('COMMIT')
    return ids
  } catch (erro) {
    await cliente.query('ROLLBACK')
    throw erro
  } finally {
    cliente.release()
  }
}

/** Casa com uma criança que já ganhou `pontos`, e uma recompensa de `custo`. */
async function casaComSaldo(pontos: number[], custo: number) {
  const base = await casaComCrianca()
  const cama = await comoApp(base.ana, (db) => criaTarefa(db, tarefa({})))
  await ganha(base.casa, base.lia, cama.id, pontos)
  const tv = await comoApp(base.ana, (db) => criaRecompensa(db, { titulo: 'Videogame', minutos: 30, custo }))
  return { ...base, cama, tv }
}

describe('recompensas da casa', () => {
  it('adulto cria e edita; a criança vê só as ativas e não escreve, nem por fora do serviço', async () => {
    const { ana, beto, lia } = await casaComCrianca()
    const tv = await comoApp(ana, (db) => criaRecompensa(db, { titulo: 'Videogame', minutos: 30, custo: 10 }))
    const bici = await comoApp(beto, (db) => criaRecompensa(db, { titulo: 'Bicicleta', minutos: 60, custo: 15 }))
    expect(tv).toMatchObject({ titulo: 'Videogame', minutos: 30, custo: 10, ativa: true })

    await comoApp(beto, (db) => editaRecompensa(db, bici.id, { ativa: false }))
    expect((await comoApp(ana, (db) => listaRecompensas(db))).map((r) => r.titulo)).toEqual(['Videogame', 'Bicicleta'])
    expect((await comoApp(lia, (db) => listaRecompensas(db))).map((r) => r.titulo)).toEqual(['Videogame'])

    expect(
      await erroDe(comoApp(lia, (db) => criaRecompensa(db, { titulo: 'Doce', minutos: 5, custo: 1 }))),
    ).toMatchObject({ codigo: 'SO_ADULTO' })
    expect(await erroDe(comoApp(lia, (db) => editaRecompensa(db, tv.id, { custo: 1 })))).toMatchObject({
      codigo: 'SO_ADULTO',
    })
    const porFora = await erroDe(
      comoApp(lia, (db) =>
        db.execute(sql`insert into recompensas (casa_id, titulo, minutos, custo) values (casa_atual(), 'Doce', 5, 1)`),
      ),
    )
    expect(codigoPg(porFora)).toBe('42501')
    const editadas = await comoApp(lia, (db) => db.execute(sql`update recompensas set custo = 1 returning id`))
    expect(editadas.rows).toHaveLength(0)
  })

  it('outra casa não vê nem edita a recompensa', async () => {
    const { ana } = await casaComCrianca()
    const outra = await casaComCrianca()
    const tv = await comoApp(ana, (db) => criaRecompensa(db, { titulo: 'Videogame', minutos: 30, custo: 10 }))
    expect(await comoApp(outra.ana, (db) => listaRecompensas(db))).toEqual([])
    expect(await erroDe(comoApp(outra.ana, (db) => editaRecompensa(db, tv.id, { custo: 1 })))).toMatchObject({
      codigo: 'RECOMPENSA_NAO_ENCONTRADA',
    })
  })
})

describe('tempo opcional (ADR-0030)', () => {
  it('recompensa sem tempo: a criança vê, pede e um adulto libera; o pedido vai sem minutos', async () => {
    const base = await casaComCrianca()
    const cama = await comoApp(base.ana, (db) => criaTarefa(db, tarefa({})))
    await ganha(base.casa, base.lia, cama.id, [5])
    const bici = await comoApp(base.ana, (db) => criaRecompensa(db, { titulo: 'Andar de bicicleta', minutos: null, custo: 3 }))
    expect(bici).toMatchObject({ titulo: 'Andar de bicicleta', minutos: null, custo: 3, ativa: true })
    expect(await comoApp(base.lia, (db) => listaRecompensas(db))).toEqual([bici])

    const troca = await comoApp(base.lia, (db) => pedeTroca(db, bici.id))
    expect(troca).toMatchObject({ estado: 'pendente', custo: 3, minutos: null, titulo: 'Andar de bicicleta' })
    expect(await comoApp(base.ana, (db) => listaPedidos(db, 'pendente'))).toEqual([troca])
    const aprovada = await comoApp(base.ana, (db) => aprovaPedido(db, troca.id))
    expect(aprovada).toMatchObject({ estado: 'aprovado', minutos: null })
    expect(await comoApp(base.lia, (db) => leMeuSaldo(db))).toEqual({ saldo: 2 })
  })

  it('tirar e pôr o tempo pela edição não muda a troca já pedida', async () => {
    const { ana, lia, tv } = await casaComSaldo([5, 5], 4)
    const troca = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    expect(await comoApp(ana, (db) => editaRecompensa(db, tv.id, { minutos: null }))).toMatchObject({ minutos: null })
    expect((await comoApp(ana, (db) => listaPedidos(db, 'pendente')))[0]).toMatchObject({ id: troca.id, minutos: 30 })

    const semTempo = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    expect(semTempo.minutos).toBeNull()
    expect(await comoApp(ana, (db) => editaRecompensa(db, tv.id, { minutos: 60 }))).toMatchObject({ minutos: 60 })
  })

  it('a criança não pede sem tempo uma recompensa que tem tempo, nem por fora do serviço', async () => {
    const { lia, tv } = await casaComSaldo([5, 5], 8)
    const semTempo = await erroDe(
      comoApp(lia, (db) =>
        db.execute(sql`
          insert into pedidos (casa_id, crianca_id, tipo, recompensa_id, custo, minutos)
          values (casa_atual(), ${lia}, 'trocar_recompensa', ${tv.id}, 8, null)
        `),
      ),
    )
    expect(codigoPg(semTempo)).toBe('42501')
  })
})

describe('remover recompensa (ADR-0030)', () => {
  it('some das duas listas; a criança não pede mais, nem por fora do serviço; a troca liberada fica', async () => {
    const { ana, lia, tv } = await casaComSaldo([5, 5, 5], 4)
    const liberada = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    await comoApp(ana, (db) => aprovaPedido(db, liberada.id))

    await comoApp(ana, (db) => removeRecompensa(db, tv.id))
    expect(await comoApp(ana, (db) => listaRecompensas(db))).toEqual([])
    expect(await comoApp(lia, (db) => listaRecompensas(db))).toEqual([])
    expect(await erroDe(comoApp(lia, (db) => pedeTroca(db, tv.id)))).toMatchObject({
      codigo: 'RECOMPENSA_NAO_ENCONTRADA',
    })
    const porFora = await erroDe(
      comoApp(lia, (db) =>
        db.execute(sql`
          insert into pedidos (casa_id, crianca_id, tipo, recompensa_id, custo, minutos)
          values (casa_atual(), ${lia}, 'trocar_recompensa', ${tv.id}, 4, 30)
        `),
      ),
    )
    expect(codigoPg(porFora)).toBe('42501')

    // O histórico e o saldo continuam: a linha existe, o pedido aponta para ela.
    expect(await comoApp(lia, (db) => leMeuSaldo(db))).toEqual({ saldo: 11 })
    expect(await comoApp(lia, (db) => listaPedidos(db))).toMatchObject([
      { id: liberada.id, estado: 'aprovado', titulo: 'Videogame', custo: 4 },
    ])
  })

  it('a troca pendente continua para um adulto decidir, com o preço do pedido', async () => {
    const { ana, lia, tv } = await casaComSaldo([5, 5], 4)
    const pendente = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    const outra = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    await comoApp(ana, (db) => removeRecompensa(db, tv.id))

    expect((await comoApp(ana, (db) => listaPedidos(db, 'pendente'))).map((p) => p.id)).toEqual([pendente.id, outra.id])
    await comoApp(ana, (db) => aprovaPedido(db, pendente.id))
    await comoApp(ana, (db) => recusaPedido(db, outra.id))
    expect(await comoApp(lia, (db) => leMeuSaldo(db))).toEqual({ saldo: 6 })
  })

  it('removida não se edita, não volta e não se remove de novo, nem por fora do serviço', async () => {
    const { ana, tv } = await casaComSaldo([5], 4)
    await comoApp(ana, (db) => removeRecompensa(db, tv.id))
    expect(await erroDe(comoApp(ana, (db) => editaRecompensa(db, tv.id, { ativa: true })))).toMatchObject({
      codigo: 'RECOMPENSA_NAO_ENCONTRADA',
    })
    expect(await erroDe(comoApp(ana, (db) => removeRecompensa(db, tv.id)))).toMatchObject({
      codigo: 'RECOMPENSA_NAO_ENCONTRADA',
    })
    const reativou = await comoApp(ana, (db) =>
      db.execute(sql`update recompensas set ativa = true, removida_em = null where id = ${tv.id} returning id`),
    )
    expect(reativou.rows).toHaveLength(0)
    // Nem o superusuário deixa uma removida ativa: é CHECK.
    const ativaRemovida = await admin
      .query(`update recompensas set ativa = true where id = $1`, [tv.id])
      .catch((erro: unknown) => erro)
    expect(codigoPg(ativaRemovida)).toBe('23514')
  })

  it('só adulto da casa remove; a criança nem por fora do serviço', async () => {
    const { ana, lia, tv } = await casaComSaldo([5], 4)
    const outra = await casaComCrianca()
    expect(await erroDe(comoApp(lia, (db) => removeRecompensa(db, tv.id)))).toMatchObject({ codigo: 'SO_ADULTO' })
    expect(await erroDe(comoApp(outra.ana, (db) => removeRecompensa(db, tv.id)))).toMatchObject({
      codigo: 'RECOMPENSA_NAO_ENCONTRADA',
    })
    const porFora = await comoApp(lia, (db) =>
      db.execute(sql`update recompensas set ativa = false, removida_em = now() where id = ${tv.id} returning id`),
    )
    expect(porFora.rows).toHaveLength(0)
    expect(await comoApp(ana, (db) => listaRecompensas(db))).toHaveLength(1)
  })
})

describe('troca', () => {
  it('a criança pede, nada desconta até um adulto liberar; liberar desconta do saldo e não dos pontos da casa', async () => {
    const { ana, lia, tv } = await casaComSaldo([5, 5, 2], 10)
    expect(await comoApp(lia, (db) => leMeuSaldo(db))).toEqual({ saldo: 12 })

    const troca = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    expect(troca).toMatchObject({ tipo: 'trocar_recompensa', estado: 'pendente', custo: 10, minutos: 30, titulo: 'Videogame' })
    expect(await comoApp(lia, (db) => leMeuSaldo(db))).toEqual({ saldo: 12 })

    const aprovada = await comoApp(ana, (db) => aprovaPedido(db, troca.id))
    expect(aprovada).toMatchObject({ estado: 'aprovado', tipo: 'trocar_recompensa', titulo: 'Videogame' })
    expect(await comoApp(lia, (db) => leMeuSaldo(db))).toEqual({ saldo: 2 })
    expect(await comoApp(ana, (db) => leSaldoDaCrianca(db, lia))).toEqual({ saldo: 2 })
    // Os pontos da casa contam o que foi feito, não o que foi gasto.
    expect(await comoApp(lia, (db) => lePontosDaCasa(db))).toEqual({ suaParte: 12, total: 12 })

    const { rows } = await admin.query(`select count(*)::int as n from conclusoes where morador_id = $1`, [lia])
    expect(rows[0].n).toBe(3)
  })

  it('sem saldo não pede; troca pendente reserva os pontos', async () => {
    const { ana, lia, tv } = await casaComSaldo([5, 4], 6)
    const primeira = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    expect(await erroDe(comoApp(lia, (db) => pedeTroca(db, tv.id)))).toMatchObject({ codigo: 'SALDO_INSUFICIENTE' })

    await comoApp(ana, (db) => recusaPedido(db, primeira.id))
    expect(await comoApp(lia, (db) => leMeuSaldo(db))).toEqual({ saldo: 9 })
    const segunda = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    expect(segunda.estado).toBe('pendente')
  })

  it('a criança não escolhe o preço nem pede recompensa desativada, nem por fora do serviço', async () => {
    const { ana, lia, tv } = await casaComSaldo([5, 5], 8)
    const barato = await erroDe(
      comoApp(lia, (db) =>
        db.execute(sql`
          insert into pedidos (casa_id, crianca_id, tipo, recompensa_id, custo, minutos)
          values (casa_atual(), ${lia}, 'trocar_recompensa', ${tv.id}, 1, 30)
        `),
      ),
    )
    expect(codigoPg(barato)).toBe('42501')
    const maisTempo = await erroDe(
      comoApp(lia, (db) =>
        db.execute(sql`
          insert into pedidos (casa_id, crianca_id, tipo, recompensa_id, custo, minutos)
          values (casa_atual(), ${lia}, 'trocar_recompensa', ${tv.id}, 8, 240)
        `),
      ),
    )
    expect(codigoPg(maisTempo)).toBe('42501')

    const troca = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    const mexeu = await comoApp(lia, (db) =>
      db.execute(sql`update pedidos set custo = 1 where id = ${troca.id} returning id`),
    ).catch((erro: unknown) => erro)
    expect(codigoPg(mexeu)).toBe('42501')

    await comoApp(ana, (db) => editaRecompensa(db, tv.id, { ativa: false }))
    expect(await erroDe(comoApp(lia, (db) => pedeTroca(db, tv.id)))).toMatchObject({
      codigo: 'RECOMPENSA_NAO_ENCONTRADA',
    })
  })

  it('mudar o preço depois não muda a troca já pedida', async () => {
    const { ana, lia, tv } = await casaComSaldo([5, 5], 8)
    const troca = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    await comoApp(ana, (db) => editaRecompensa(db, tv.id, { custo: 2 }))
    await comoApp(ana, (db) => aprovaPedido(db, troca.id))
    expect(await comoApp(lia, (db) => leMeuSaldo(db))).toEqual({ saldo: 2 })
  })

  it('adulto não pede troca; criança não libera a própria troca, nem por fora do serviço', async () => {
    const { ana, lia, tv } = await casaComSaldo([5, 5], 8)
    expect(await erroDe(comoApp(ana, (db) => pedeTroca(db, tv.id)))).toMatchObject({ codigo: 'SO_CRIANCA' })
    const troca = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    expect(await erroDe(comoApp(lia, (db) => aprovaPedido(db, troca.id)))).toMatchObject({ codigo: 'SO_ADULTO' })
    const porFora = await comoApp(lia, (db) =>
      db.execute(sql`update pedidos set estado = 'aprovado' where id = ${troca.id} returning id`),
    ).catch((erro: unknown) => erro)
    expect(codigoPg(porFora) === '42501' || (porFora as { rows?: unknown[] }).rows?.length === 0).toBe(true)
    expect(await comoApp(lia, (db) => leMeuSaldo(db))).toEqual({ saldo: 10 })
  })

  it('o banco não libera além do saldo, nem com o pedido semeado por fora', async () => {
    const { ana, lia, tv, casa } = await casaComSaldo([5, 5], 8)
    const primeira = await comoApp(lia, (db) => pedeTroca(db, tv.id))
    // Segunda troca semeada por fora, como se as duas tivessem passado juntas.
    const [segunda] = await semeiaTrocas(casa.id, lia, tv.id, 1)
    await comoApp(ana, (db) => aprovaPedido(db, primeira.id))
    expect(await erroDe(comoApp(ana, (db) => aprovaPedido(db, segunda!)))).toMatchObject({
      codigo: 'SALDO_INSUFICIENTE',
    })
    expect(await comoApp(lia, (db) => leMeuSaldo(db))).toEqual({ saldo: 2 })
  })

  it('dois adultos liberando juntos não deixam o saldo negativo', async () => {
    const { ana, beto, lia, tv, casa } = await casaComSaldo([5, 5], 8)
    const ids = await semeiaTrocas(casa.id, lia, tv.id, 2)
    const resultados = await Promise.allSettled([
      comoApp(ana, (db) => aprovaPedido(db, ids[0]!)),
      comoApp(beto, (db) => aprovaPedido(db, ids[1]!)),
    ])
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const recusa = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(recusa.reason).toMatchObject({ codigo: 'SALDO_INSUFICIENTE' })
    expect(await comoApp(lia, (db) => leMeuSaldo(db))).toEqual({ saldo: 2 })
  })

  it('a troca aparece nos pedidos com título e custo; quem vê é o mesmo de sempre', async () => {
    const { ana, lia, tv } = await casaComSaldo([5, 5], 8)
    const outra = await casaComCrianca()
    await comoApp(lia, (db) => pedeTroca(db, tv.id))
    const doAdulto = await comoApp(ana, (db) => listaPedidos(db, 'pendente'))
    expect(doAdulto).toEqual([expect.objectContaining({ tipo: 'trocar_recompensa', titulo: 'Videogame', custo: 8 })])
    expect(await comoApp(lia, (db) => listaPedidos(db))).toHaveLength(1)
    expect(await comoApp(outra.ana, (db) => listaPedidos(db))).toEqual([])
  })
})

describe('saldo', () => {
  it('adulto lê o saldo de UMA criança da casa; não de adulto, não de outra casa; criança não lê o de ninguém', async () => {
    const { ana, beto, lia } = await casaComSaldo([3], 8)
    const outra = await casaComCrianca()
    expect(await comoApp(beto, (db) => leSaldoDaCrianca(db, lia))).toEqual({ saldo: 3 })
    expect(await erroDe(comoApp(ana, (db) => leSaldoDaCrianca(db, beto)))).toMatchObject({
      codigo: 'CRIANCA_NAO_ENCONTRADA',
    })
    expect(await erroDe(comoApp(outra.ana, (db) => leSaldoDaCrianca(db, lia)))).toMatchObject({
      codigo: 'CRIANCA_NAO_ENCONTRADA',
    })
    expect(await erroDe(comoApp(lia, (db) => leSaldoDaCrianca(db, lia)))).toMatchObject({ codigo: 'SO_ADULTO' })
    expect(await erroDe(comoApp(ana, (db) => leMeuSaldo(db)))).toMatchObject({ codigo: 'SO_CRIANCA' })
  })
})
