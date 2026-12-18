import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sql } from 'drizzle-orm'
import { criarTarefaSchema, type CriarTarefa } from '@casa/contracts'
import * as schema from '../db/schema.js'
import { conclusoes, pedidos, tarefas } from '../db/schema.js'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { criaCasa, leCasaPovoada } from '../casa/servico.js'
import { criaConvite } from '../casa/convite.js'
import { consomePareamento, criaCrianca, geraPareamento, revogaSessoesDaCrianca } from '../casa/crianca.js'
import { criaTokens } from '../auth/tokens.js'
import { criaServicoDeAuth } from '../auth/servico.js'
import { concluiTarefa, lePontosDaCasa } from './conclusao.js'
import { aprovaPedido, listaPedidos, pedeConclusao, recusaPedido } from './pedido.js'
import { criaTarefa, editaTarefa, listaTarefas } from './servico.js'

/**
 * Criança moradora contra o Postgres de verdade (ADR-0019, fatia 1).
 *
 * Duas famílias de prova aqui. A primeira é o fluxo: a criança pede, o adulto
 * aprova ou recusa, e só a aprovação vira conclusão com pontos. A segunda é a
 * AUTORIDADE: várias asserções escrevem direto na tabela, por fora dos
 * serviços, para mostrar que quem recusa é a policy — o `exigeAdulto` dos
 * serviços só melhora a mensagem.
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

const DOMINIO = '@criancas.casa.test'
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

/** "Amanhã" para a regra de uma vez por dia: as conclusões da tarefa voltam um dia. */
async function viraODia(tarefaId: string) {
  await admin.query(`update conclusoes set concluida_em = concluida_em - interval '1 day' where tarefa_id = $1`, [
    tarefaId,
  ])
}

async function hojeDe(moradorId: string, tarefaId: string) {
  return (await comoApp(moradorId, (db) => listaTarefas(db))).find((t) => t.id === tarefaId)?.hoje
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

describe('cadastro da criança', () => {
  it('nasce na casa do adulto, sem e-mail, com papel de criança — e aparece na casa', async () => {
    const { ana, lia } = await casaComCrianca()
    const { rows } = await admin.query(`select email, papel, criado_por from moradores where id = $1`, [lia])
    expect(rows[0]).toEqual({ email: null, papel: 'crianca', criado_por: ana })

    const povoada = await comoApp(ana, (db) => leCasaPovoada(db))
    expect(povoada?.moradores.find((m) => m.id === lia)?.papel).toBe('crianca')
  })

  it('criança não cadastra criança', async () => {
    const { lia } = await casaComCrianca()
    expect(await erroDe(comoApp(lia, (db) => criaCrianca(db, { apelido: 'Teo', cor: 'moss', souResponsavel: true })))).toMatchObject({
      codigo: 'SO_ADULTO',
    })
  })

  it('adulto sem e-mail não existe (CHECK)', async () => {
    const erro = await erroDe(admin.query(`insert into moradores (apelido, cor) values ('Sem', 'moss')`))
    expect(codigoPg(erro)).toBe('23514')
  })
})

describe('o que é só de adulto', () => {
  it('criança não cria, não edita e não apaga tarefa — a policy recusa mesmo por fora do serviço', async () => {
    const { ana, lia, casa } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))

    expect(await erroDe(comoApp(lia, (db) => criaTarefa(db, tarefa({}))))).toMatchObject({ codigo: 'SO_ADULTO' })

    const insercao = await erroDe(
      comoApp(lia, (db) => db.insert(tarefas).values({ casaId: casa.id, titulo: 'Escondida' })),
    )
    expect(codigoPg(insercao)).toBe('42501')

    const editadas = await comoApp(lia, (db) =>
      db.update(tarefas).set({ titulo: 'Mudei' }).where(sql`id = ${cama.id}`).returning({ id: tarefas.id }),
    )
    expect(editadas).toHaveLength(0)

    const apagadas = await comoApp(lia, (db) =>
      db.delete(tarefas).where(sql`id = ${cama.id}`).returning({ id: tarefas.id }),
    )
    expect(apagadas).toHaveLength(0)
  })

  it('criança não convida', async () => {
    const { lia } = await casaComCrianca()
    expect(await erroDe(comoApp(lia, (db) => criaConvite(db)))).toMatchObject({ codigo: 'SO_ADULTO' })
  })

  it('criança não grava conclusão direto', async () => {
    const { ana, lia, casa } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))
    const erro = await erroDe(
      comoApp(lia, (db) =>
        db.insert(conclusoes).values({ tarefaId: cama.id, casaId: casa.id, moradorId: lia, pontos: 1 }),
      ),
    )
    expect(codigoPg(erro)).toBe('42501')
  })
})

describe('pedido de conclusão', () => {
  it('a criança pede, nada pontua até um adulto aprovar; aprovado vira UMA conclusão com os pontos dela', async () => {
    const { ana, lia } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({ peso: 2 })))

    const pedido = await comoApp(lia, (db) => pedeConclusao(db, cama.id))
    expect(pedido).toMatchObject({ estado: 'pendente', tarefaId: cama.id, criancaId: lia, decididoEm: null })
    expect(await comoApp(lia, (db) => lePontosDaCasa(db))).toEqual({ suaParte: 0, total: 0 })

    const aprovado = await comoApp(ana, (db) => aprovaPedido(db, pedido.id))
    expect(aprovado.estado).toBe('aprovado')
    expect(await comoApp(lia, (db) => lePontosDaCasa(db))).toEqual({ suaParte: 2, total: 2 })

    // Aprovar de novo não grava a segunda conclusão.
    expect(await erroDe(comoApp(ana, (db) => aprovaPedido(db, pedido.id)))).toMatchObject({
      codigo: 'PEDIDO_JA_DECIDIDO',
    })
    const { rows } = await admin.query(`select count(*)::int as n from conclusoes where pedido_id = $1`, [pedido.id])
    expect(rows[0].n).toBe(1)
  })

  it('um pedido por tarefa por dia; recusado libera pedir de novo', async () => {
    const { ana, lia } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))

    const primeiro = await comoApp(lia, (db) => pedeConclusao(db, cama.id))
    expect(await erroDe(comoApp(lia, (db) => pedeConclusao(db, cama.id)))).toMatchObject({ codigo: 'JA_PEDIU_HOJE' })

    await comoApp(ana, (db) => recusaPedido(db, primeiro.id))
    const segundo = await comoApp(lia, (db) => pedeConclusao(db, cama.id))
    expect(segundo.estado).toBe('pendente')
    expect(await comoApp(lia, (db) => lePontosDaCasa(db))).toEqual({ suaParte: 0, total: 0 })
  })

  it('criança pede Aberta e Fixo dela; Fixo de outra pessoa e a vez de outra pessoa no rodízio, não', async () => {
    const { ana, lia } = await casaComCrianca()
    const dela = await comoApp(ana, (db) => criaTarefa(db, tarefa({ modo: 'fixo', responsavelId: lia })))
    const daAna = await comoApp(ana, (db) => criaTarefa(db, tarefa({ modo: 'fixo', responsavelId: ana })))
    const louca = await comoApp(ana, (db) => criaTarefa(db, tarefa({ modo: 'rodizio', responsavelId: ana })))

    expect((await comoApp(lia, (db) => pedeConclusao(db, dela.id))).estado).toBe('pendente')
    expect(await erroDe(comoApp(lia, (db) => pedeConclusao(db, daAna.id)))).toMatchObject({
      codigo: 'TAREFA_DE_OUTRA_PESSOA',
    })
    expect(await erroDe(comoApp(lia, (db) => pedeConclusao(db, louca.id)))).toMatchObject({
      codigo: 'TAREFA_DE_OUTRA_PESSOA',
    })
  })

  it('qualquer adulto aprova; criança não decide, nem por fora do serviço', async () => {
    const { ana, beto, lia } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))
    const pedido = await comoApp(lia, (db) => pedeConclusao(db, cama.id))

    expect(await erroDe(comoApp(lia, (db) => aprovaPedido(db, pedido.id)))).toMatchObject({ codigo: 'SO_ADULTO' })
    const mudados = await comoApp(lia, (db) =>
      db
        .update(pedidos)
        .set({ estado: 'aprovado', decididoPor: lia, decididoEm: new Date() })
        .where(sql`id = ${pedido.id}`)
        .returning({ id: pedidos.id }),
    )
    expect(mudados).toHaveLength(0)

    expect((await comoApp(beto, (db) => aprovaPedido(db, pedido.id))).estado).toBe('aprovado')
  })

  it('adulto não dá pontos à criança sem pedido, nem com o pedido que outro adulto aprovou', async () => {
    const { ana, beto, lia, casa } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))

    const semPedido = await erroDe(
      comoApp(ana, (db) =>
        db.insert(conclusoes).values({ tarefaId: cama.id, casaId: casa.id, moradorId: lia, pontos: 1 }),
      ),
    )
    expect(codigoPg(semPedido)).toBe('42501')

    // Ana aprova pela linha, sem gravar a conclusão (simula um serviço que
    // parou no meio); Beto tenta usar o pedido dela.
    const pedido = await comoApp(lia, (db) => pedeConclusao(db, cama.id))
    await comoApp(ana, (db) =>
      db
        .update(pedidos)
        .set({ estado: 'aprovado', decididoPor: ana, decididoEm: new Date() })
        .where(sql`id = ${pedido.id}`),
    )
    const pedidoAlheio = await erroDe(
      comoApp(beto, (db) =>
        db
          .insert(conclusoes)
          .values({ tarefaId: cama.id, casaId: casa.id, moradorId: lia, pontos: 1, pedidoId: pedido.id }),
      ),
    )
    expect(codigoPg(pedidoAlheio)).toBe('42501')
  })

  it('adulto vê os pedidos da casa; criança vê só os dela; outra casa não vê nenhum', async () => {
    const { ana, lia } = await casaComCrianca()
    const teo = (await comoApp(ana, (db) => criaCrianca(db, { apelido: 'Teo', cor: 'moss', souResponsavel: true }))).id
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))
    await comoApp(lia, (db) => pedeConclusao(db, cama.id))
    await comoApp(teo, (db) => pedeConclusao(db, cama.id))

    expect(await comoApp(ana, (db) => listaPedidos(db, 'pendente'))).toHaveLength(2)
    const daLia = await comoApp(lia, (db) => listaPedidos(db))
    expect(daLia.map((p) => p.criancaId)).toEqual([lia])

    const { ana: outraAna } = await casaComCrianca()
    expect(await comoApp(outraAna, (db) => listaPedidos(db))).toHaveLength(0)
  })
})

describe('rodízio', () => {
  it('a fila só tem adultos: a vez pula a criança', async () => {
    const { ana, beto } = await casaComCrianca()
    const louca = await comoApp(ana, (db) => criaTarefa(db, tarefa({ modo: 'rodizio', responsavelId: beto })))

    // Beto é o último adulto; a criança entrou depois dele, mas não está na fila.
    await comoApp(beto, (db) => concluiTarefa(db, louca.id))
    const { rows } = await admin.query(`select responsavel_id from tarefas where id = $1`, [louca.id])
    expect(rows[0].responsavel_id).toBe(ana)
  })
  it('criança não fica com a vez: o serviço explica, e a policy recusa mesmo por fora dele', async () => {
    const { ana, lia, casa } = await casaComCrianca()
    expect(
      await erroDe(comoApp(ana, (db) => criaTarefa(db, tarefa({ modo: 'rodizio', responsavelId: lia })))),
    ).toMatchObject({ codigo: 'CRIANCA_FORA_DO_RODIZIO' })

    const fixa = await comoApp(ana, (db) => criaTarefa(db, tarefa({ modo: 'fixo', responsavelId: lia })))
    expect(
      await erroDe(
        comoApp(ana, (db) => editaTarefa(db, fixa.id, { ...tarefa({ modo: 'rodizio', responsavelId: lia }) })),
      ),
    ).toMatchObject({ codigo: 'CRIANCA_FORA_DO_RODIZIO' })

    const direto = await erroDe(
      comoApp(ana, (db) =>
        db.insert(tarefas).values({ casaId: casa.id, titulo: 'Louça', modo: 'rodizio', responsavelId: lia }),
      ),
    )
    expect(codigoPg(direto)).toBe('42501')
  })
})

describe('pareamento do aparelho', () => {
  it('o código abre sessão da criança uma vez só', async () => {
    const { ana, lia } = await casaComCrianca()
    const { codigo, expiraEm } = await comoApp(ana, (db) => geraPareamento(db, lia))
    expect(new Date(expiraEm).getTime() - Date.now()).toBeGreaterThan(14 * 60 * 1000)

    const par = await comoAuth((db) => auth.pareia(db, codigo))
    expect(par.accessToken).toBeTruthy()
    const { rows } = await admin.query(`select count(*)::int as n from sessoes where morador_id = $1`, [lia])
    expect(rows[0].n).toBe(1)

    expect(await erroDe(comoAuth((db) => consomePareamento(db, codigo)))).toMatchObject({
      codigo: 'PAREAMENTO_INVALIDO',
    })
  })

  it('código vencido não vale', async () => {
    const { ana, lia } = await casaComCrianca()
    const { codigo } = await comoApp(ana, (db) => geraPareamento(db, lia))
    await admin.query(`update pareamentos set expira_em = now() - interval '1 second' where crianca_id = $1`, [lia])
    expect(await erroDe(comoAuth((db) => consomePareamento(db, codigo)))).toMatchObject({
      codigo: 'PAREAMENTO_INVALIDO',
    })
  })

  it('só adulto gera, e só para criança da própria casa', async () => {
    const { ana, beto, lia } = await casaComCrianca()
    expect(await erroDe(comoApp(lia, (db) => geraPareamento(db, lia)))).toMatchObject({ codigo: 'SO_ADULTO' })
    // Código para um ADULTO seria login sem senha na conta dele.
    expect(await erroDe(comoApp(ana, (db) => geraPareamento(db, beto)))).toMatchObject({
      codigo: 'CRIANCA_NAO_ENCONTRADA',
    })
    const { ana: deFora } = await casaComCrianca()
    expect(await erroDe(comoApp(deFora, (db) => geraPareamento(db, lia)))).toMatchObject({
      codigo: 'CRIANCA_NAO_ENCONTRADA',
    })
  })

  it('a policy recusa código para adulto mesmo por fora do serviço', async () => {
    const { ana, beto, casa } = await casaComCrianca()
    const erro = await erroDe(
      comoApp(ana, (db) =>
        db.execute(sql`
          insert into pareamentos (casa_id, crianca_id, codigo_hash, criado_por)
          values (${casa.id}, ${beto}, 'hash', ${ana})
        `),
      ),
    )
    expect(codigoPg(erro)).toBe('42501')
  })

  it('um adulto desliga o aparelho da criança', async () => {
    const { ana, beto, lia } = await casaComCrianca()
    const { codigo } = await comoApp(ana, (db) => geraPareamento(db, lia))
    await comoAuth((db) => auth.pareia(db, codigo))

    await comoApp(beto, (db) => revogaSessoesDaCrianca(db, lia))
    const { rows } = await admin.query(
      `select count(*)::int as n from sessoes where morador_id = $1 and revogada_em is null`,
      [lia],
    )
    expect(rows[0].n).toBe(0)

    // Criança não desliga ninguém, e adulto não desliga outro adulto por aqui.
    expect(await erroDe(comoApp(lia, (db) => revogaSessoesDaCrianca(db, lia)))).toMatchObject({ codigo: 'SO_ADULTO' })
    expect(await erroDe(comoApp(ana, (db) => revogaSessoesDaCrianca(db, beto)))).toMatchObject({
      codigo: 'CRIANCA_NAO_ENCONTRADA',
    })
  })
})

describe('tarefa única e prazo (ADR-0026)', () => {
  const PRAZO = '2026-12-19T19:00:00.000Z'

  it('volta com o prazo; depois de feita sai da lista e não se conclui de novo', async () => {
    const { ana, beto, lia } = await casaComCrianca()
    const celular = await comoApp(ana, (db) =>
      criaTarefa(db, tarefa({ titulo: 'Buscar o celular no conserto', recorrencia: 'unica', prazo: PRAZO })),
    )
    expect(celular).toMatchObject({ recorrencia: 'unica', prazo: PRAZO })

    const lista = await comoApp(beto, (db) => listaTarefas(db))
    expect(lista.find((t) => t.id === celular.id)).toMatchObject({ prazo: PRAZO })

    await comoApp(beto, (db) => concluiTarefa(db, celular.id))

    expect((await comoApp(ana, (db) => listaTarefas(db))).map((t) => t.id)).not.toContain(celular.id)
    expect((await comoApp(lia, (db) => leCasaPovoada(db)))?.tarefas.map((t) => t.id)).not.toContain(celular.id)
    expect(await erroDe(comoApp(ana, (db) => concluiTarefa(db, celular.id)))).toMatchObject({
      codigo: 'TAREFA_UNICA_JA_FEITA',
    })
    expect(await erroDe(comoApp(lia, (db) => pedeConclusao(db, celular.id)))).toMatchObject({
      codigo: 'TAREFA_UNICA_JA_FEITA',
    })
  })

  it('a criança pede a única; aprovada, sai da lista com os pontos dela', async () => {
    const { ana, lia } = await casaComCrianca()
    const presente = await comoApp(ana, (db) =>
      criaTarefa(db, tarefa({ titulo: 'Embrulhar o presente', peso: 3, recorrencia: 'unica' })),
    )

    const pedido = await comoApp(lia, (db) => pedeConclusao(db, presente.id))
    expect((await comoApp(lia, (db) => listaTarefas(db))).map((t) => t.id)).toContain(presente.id)

    await comoApp(ana, (db) => aprovaPedido(db, pedido.id))
    expect((await comoApp(lia, (db) => listaTarefas(db))).map((t) => t.id)).not.toContain(presente.id)
    expect(await comoApp(lia, (db) => lePontosDaCasa(db))).toMatchObject({ suaParte: 3 })
  })

  it('a recorrente continua voltando depois de feita', async () => {
    const { ana } = await casaComCrianca()
    const louca = await comoApp(ana, (db) => criaTarefa(db, tarefa({ titulo: 'Louça' })))
    await comoApp(ana, (db) => concluiTarefa(db, louca.id))
    // Feita hoje, continua na lista, marcada como feita (ADR-0028).
    const naLista = (await comoApp(ana, (db) => listaTarefas(db))).find((t) => t.id === louca.id)
    expect(naLista?.hoje).toBe('feita')
  })

  it('prazo só em tarefa única: o contrato recusa, e o CHECK também', async () => {
    expect(criarTarefaSchema.safeParse({ titulo: 'Louça', prazo: PRAZO }).success).toBe(false)
    expect(criarTarefaSchema.safeParse({ titulo: 'Celular', recorrencia: 'unica', prazo: PRAZO }).success).toBe(true)
    expect(criarTarefaSchema.safeParse({ titulo: 'Celular', recorrencia: 'unica', prazo: 'amanhã' }).success).toBe(false)

    const { ana } = await casaComCrianca()
    const louca = await comoApp(ana, (db) => criaTarefa(db, tarefa({ titulo: 'Louça' })))
    const erro = await erroDe(admin.query(`update tarefas set prazo = now() where id = $1`, [louca.id]))
    expect(codigoPg(erro)).toBe('23514')
  })
})

describe('recorrente uma vez por dia com a criança (ADR-0028)', () => {
  it('pedido esperando segura a tarefa; aprovado, vira feita para todos até amanhã', async () => {
    const { ana, beto, lia } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))

    const pedido = await comoApp(lia, (db) => pedeConclusao(db, cama.id))
    expect(await hojeDe(ana, cama.id)).toBe('esperando')
    expect(await hojeDe(lia, cama.id)).toBe('esperando')

    // O adulto não conclui por cima do pedido: ele confirma, e os pontos são dela.
    expect(await erroDe(comoApp(beto, (db) => concluiTarefa(db, cama.id)))).toMatchObject({
      status: 409,
      codigo: 'TAREFA_ESPERANDO_CONFIRMAR',
    })

    await comoApp(beto, (db) => aprovaPedido(db, pedido.id))
    expect(await hojeDe(ana, cama.id)).toBe('feita')
    expect(await hojeDe(lia, cama.id)).toBe('feita')
    expect(await comoApp(lia, (db) => lePontosDaCasa(db))).toMatchObject({ suaParte: 1 })

    expect(await erroDe(comoApp(lia, (db) => pedeConclusao(db, cama.id)))).toMatchObject({
      codigo: 'TAREFA_JA_FEITA_HOJE',
    })
    expect(await erroDe(comoApp(ana, (db) => concluiTarefa(db, cama.id)))).toMatchObject({
      codigo: 'TAREFA_JA_FEITA_HOJE',
    })

    await viraODia(cama.id)
    await admin.query(`update pedidos set criado_em = criado_em - interval '1 day' where id = $1`, [pedido.id])
    expect(await hojeDe(lia, cama.id)).toBe('livre')
    expect((await comoApp(lia, (db) => pedeConclusao(db, cama.id))).estado).toBe('pendente')
  })

  it('adulto fez primeiro: a criança ouve que já foi feita, e nenhum pedido nasce', async () => {
    const { ana, lia } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))
    await comoApp(ana, (db) => concluiTarefa(db, cama.id))

    expect(await erroDe(comoApp(lia, (db) => pedeConclusao(db, cama.id)))).toMatchObject({
      status: 409,
      codigo: 'TAREFA_JA_FEITA_HOJE',
    })
    expect(await comoApp(ana, (db) => listaPedidos(db, 'pendente'))).toHaveLength(0)
  })

  it('duas crianças avisam a mesma Aberta: a primeira aprovada leva; a segunda não aprova, mas recusa', async () => {
    const { ana, lia } = await casaComCrianca()
    const teo = (await comoApp(ana, (db) => criaCrianca(db, { apelido: 'Teo', cor: 'moss', souResponsavel: true }))).id
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))
    const daLia = await comoApp(lia, (db) => pedeConclusao(db, cama.id))
    const doTeo = await comoApp(teo, (db) => pedeConclusao(db, cama.id))

    await comoApp(ana, (db) => aprovaPedido(db, daLia.id))
    expect(await erroDe(comoApp(ana, (db) => aprovaPedido(db, doTeo.id)))).toMatchObject({
      codigo: 'TAREFA_JA_FEITA_HOJE',
    })
    expect((await comoApp(ana, (db) => recusaPedido(db, doTeo.id))).estado).toBe('recusado')
    expect(await comoApp(ana, (db) => listaPedidos(db, 'pendente'))).toHaveLength(0)
  })

  it('pedido de ontem ainda sem resposta continua segurando a tarefa', async () => {
    const { ana, lia } = await casaComCrianca()
    const cama = await comoApp(ana, (db) => criaTarefa(db, tarefa({})))
    const pedido = await comoApp(lia, (db) => pedeConclusao(db, cama.id))
    await admin.query(`update pedidos set criado_em = criado_em - interval '1 day' where id = $1`, [pedido.id])

    expect(await hojeDe(lia, cama.id)).toBe('esperando')
    expect(await erroDe(comoApp(lia, (db) => pedeConclusao(db, cama.id)))).toMatchObject({ codigo: 'JA_PEDIU_HOJE' })
    await comoApp(ana, (db) => aprovaPedido(db, pedido.id))
    expect(await hojeDe(ana, cama.id)).toBe('feita')
  })
})
