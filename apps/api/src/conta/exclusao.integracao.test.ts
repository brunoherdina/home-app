import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { criaApp } from '../app.js'
import { pool, poolAuth } from '../db/pool.js'
import type { Correio } from '../email/correio.js'

/**
 * Excluir a conta do adulto (ADR-0040) pelas rotas de verdade: no app
 * (`POST /api/conta/exclusao`) e na página web (`/excluir-conta`).
 *
 * As regras são de `exclui_conta()` (0028): com outro adulto na casa, sai só a
 * conta; o último adulto leva a casa e as crianças junto. Senha errada não
 * apaga nada, e criança não exclui a si mesma.
 */

const DOMINIO = '@exclusao.casa.test'
const SENHA = 'senha-longa-de-teste'

/** Superusuário: FORCE RLS sujeita até o dono às policies. Só semeia, confere e limpa. */
const admin = new pg.Pool({
  host: 'localhost',
  port: Number(process.env.POSTGRES_PORT ?? 5433),
  database: process.env.POSTGRES_DB,
  user: process.env.POSTGRES_SUPERUSER,
  password: process.env.POSTGRES_SUPERUSER_PASSWORD,
  max: 2,
})

const correio: Correio = {
  async enviaCodigoDeRecuperacao() {},
  async enviaCodigoDeVerificacao() {},
  async enviaRelatoDeProblema() {},
}

let app: Awaited<ReturnType<typeof criaApp>>
let contador = 0
// IP próprio por chamada: register, exclusão e página têm limite por IP.
const ip = () => `198.18.0.${++contador}`

type Conta = { id: string; email: string; token: string }

/** Crianças primeiro (não têm e-mail para o filtro), depois casas e adultos. */
async function limpa() {
  const { rows } = await admin.query<{ casa_id: string }>(
    `select distinct casa_id from moradores where email like $1 and casa_id is not null`,
    [`%${DOMINIO}`],
  )
  const casas = rows.map((r) => r.casa_id)
  if (casas.length > 0) {
    await admin.query(`delete from moradores where papel = 'crianca' and casa_id = any($1::uuid[])`, [casas])
  }
  await admin.query(`update moradores set casa_id = null where email like $1`, [`%${DOMINIO}`])
  if (casas.length > 0) await admin.query(`delete from casas where id = any($1::uuid[])`, [casas])
  await admin.query(`delete from moradores where email like $1`, [`%${DOMINIO}`])
}

beforeAll(async () => {
  await limpa()
  app = await criaApp({ proxyConfiavel: 'loopback', correio })
})

afterAll(async () => {
  await app.close()
  await limpa()
  await Promise.all([pool.end(), poolAuth.end(), admin.end()])
})

async function criaConta(apelido: string): Promise<Conta> {
  const email = `e${Date.now()}-${contador}${DOMINIO}`
  const resposta = await app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { apelido, cor: 'moss', email, senha: SENHA },
    headers: { 'x-forwarded-for': ip() },
  })
  expect(resposta.statusCode).toBe(201)
  const token = resposta.json<{ accessToken: string }>().accessToken
  const { rows } = await admin.query<{ id: string }>(`select id from moradores where email = $1`, [email])
  return { id: rows[0]!.id, email, token }
}

function chama(conta: Conta, url: string, payload: object) {
  return app.inject({
    method: 'POST',
    url,
    payload,
    headers: { 'x-forwarded-for': ip(), authorization: `Bearer ${conta.token}` },
  })
}

async function criaCasaCom(dono: Conta): Promise<string> {
  const resposta = await chama(dono, '/api/casas', { nome: 'Casa de teste', tipo: 'familia' })
  expect(resposta.statusCode).toBe(201)
  return resposta.json<{ id: string }>().id
}

async function criaCrianca(adulto: Conta): Promise<string> {
  const resposta = await chama(adulto, '/api/casa/criancas', {
    apelido: 'Lia',
    cor: 'coral',
    souResponsavel: true,
  })
  expect(resposta.statusCode).toBe(201)
  return resposta.json<{ id: string }>().id
}

async function existe(tabela: 'moradores' | 'casas', id: string): Promise<boolean> {
  const { rows } = await admin.query(`select 1 from ${tabela} where id = $1`, [id])
  return rows.length === 1
}

describe('excluir a conta pelo app', () => {
  it('senha errada não apaga nada e não derruba a sessão (400, não 401)', async () => {
    const ana = await criaConta('Ana')
    const resposta = await chama(ana, '/api/conta/exclusao', { senha: 'outra-senha-qualquer' })
    expect(resposta.statusCode).toBe(400)
    expect(resposta.json<{ codigo: string }>().codigo).toBe('SENHA_INCORRETA')
    expect(await existe('moradores', ana.id)).toBe(true)
  })

  it('conta sem casa: sai só a conta', async () => {
    const ana = await criaConta('Ana')
    const resposta = await chama(ana, '/api/conta/exclusao', { senha: SENHA })
    expect(resposta.statusCode).toBe(200)
    expect(resposta.json()).toEqual({ saiu: 'conta' })
    expect(await existe('moradores', ana.id)).toBe(false)
  })

  it('com outro adulto na casa: sai só a conta, e a casa e o outro adulto ficam', async () => {
    const ana = await criaConta('Ana')
    const beto = await criaConta('Beto')
    const casa = await criaCasaCom(ana)
    await admin.query(`update moradores set casa_id = $1 where id = $2`, [casa, beto.id])
    const lia = await criaCrianca(ana)

    const resposta = await chama(ana, '/api/conta/exclusao', { senha: SENHA })
    expect(resposta.json()).toEqual({ saiu: 'conta' })
    expect(await existe('moradores', ana.id)).toBe(false)
    expect(await existe('moradores', beto.id)).toBe(true)
    expect(await existe('moradores', lia)).toBe(true)
    expect(await existe('casas', casa)).toBe(true)

    // A criança que Ana cadastrou fica, sem `criado_por` (ADR-0019).
    const { rows } = await admin.query<{ criado_por: string | null }>(
      `select criado_por from moradores where id = $1`,
      [lia],
    )
    expect(rows[0]!.criado_por).toBeNull()
  })

  it('último adulto: a casa sai inteira, com as crianças', async () => {
    const ana = await criaConta('Ana')
    const casa = await criaCasaCom(ana)
    const lia = await criaCrianca(ana)

    const resposta = await chama(ana, '/api/conta/exclusao', { senha: SENHA })
    expect(resposta.json()).toEqual({ saiu: 'casa' })
    expect(await existe('moradores', ana.id)).toBe(false)
    expect(await existe('moradores', lia)).toBe(false)
    expect(await existe('casas', casa)).toBe(false)
  })

  it('criança não exclui a si mesma: o banco recusa com C0013', async () => {
    const ana = await criaConta('Ana')
    await criaCasaCom(ana)
    const lia = await criaCrianca(ana)

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('SET LOCAL ROLE casa_app')
      await client.query("select set_config('app.current_user_id', $1, true)", [lia])
      await expect(client.query('select exclui_conta()')).rejects.toMatchObject({ code: 'C0013' })
    } finally {
      await client.query('ROLLBACK').catch(() => {})
      client.release()
    }
    expect(await existe('moradores', lia)).toBe(true)
  })
})

describe('excluir a conta pela página web', () => {
  function posta(campos: Record<string, string>) {
    return app.inject({
      method: 'POST',
      url: '/excluir-conta',
      payload: new URLSearchParams(campos).toString(),
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': ip() },
    })
  }

  it('a página tem o formulário e libera só o envio para o próprio endereço', async () => {
    const resposta = await app.inject({ method: 'GET', url: '/excluir-conta', headers: { 'x-forwarded-for': ip() } })
    expect(resposta.statusCode).toBe(200)
    expect(resposta.body).toContain('<form method="post" action="/excluir-conta"')
    expect(resposta.headers['content-security-policy']).toContain("form-action 'self'")
  })

  it('senha errada, e-mail desconhecido ou caixa desmarcada dão a mesma recusa', async () => {
    const ana = await criaConta('Ana')
    const tentativas = [
      { email: ana.email, senha: 'outra-senha-qualquer', confirma: 'sim' },
      { email: `ninguem${DOMINIO}`, senha: SENHA, confirma: 'sim' },
      { email: ana.email, senha: SENHA },
    ]
    const corpos = new Set<string>()
    for (const campos of tentativas) {
      const resposta = await posta(campos)
      expect(resposta.statusCode).toBe(400)
      corpos.add(resposta.body)
    }
    expect(corpos.size).toBe(1)
    expect(await existe('moradores', ana.id)).toBe(true)
  })

  it('com e-mail, senha e a caixa: exclui como pelo app', async () => {
    const ana = await criaConta('Ana')
    const casa = await criaCasaCom(ana)
    const resposta = await posta({ email: ana.email, senha: SENHA, confirma: 'sim' })
    expect(resposta.statusCode).toBe(200)
    expect(resposta.body).toContain('Sua conta foi excluída')
    expect(await existe('moradores', ana.id)).toBe(false)
    expect(await existe('casas', casa)).toBe(false)
  })
})
