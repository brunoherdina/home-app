import { afterAll, beforeAll, expect, it } from 'vitest'
import pg from 'pg'
import { criaApp } from '../app.js'
import { pool, poolAuth } from '../db/pool.js'
import type { Correio } from '../email/correio.js'

/** `/api/eu/aparelho` por HTTP (ADR-0043): PUT e DELETE com corpo, e quem fica de fora. */
const DOMINIO = '@rota-lembretes.casa.test'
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
const ip = () => `198.18.7.${++contador}`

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
  const email = `l${Date.now()}-${contador}${DOMINIO}`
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

it('liga, ajusta e desliga o celular de quem pediu', async () => {
  const conta = await criaConta('Ana')
  const token = `ExponentPushToken[rota-${Date.now()}]`
  const chama = (method: 'PUT' | 'DELETE', payload: object, autorizado = true) =>
    app.inject({
      method,
      url: '/api/eu/aparelho',
      payload,
      headers: { 'x-forwarded-for': ip(), ...(autorizado ? { authorization: `Bearer ${conta.token}` } : {}) },
    })
  const linha = async () =>
    (await admin.query('select morador_id, hora from aparelhos where token = $1', [token])).rows

  expect((await chama('PUT', { token, hora: 17, pedidos: false }, false)).statusCode).toBe(401)
  expect((await chama('PUT', { token, hora: 23, pedidos: false })).statusCode).toBe(400)
  // Sem casa ainda: não há de quem ser a vez, mas ligar não dá erro.
  expect((await chama('PUT', { token, hora: 17, pedidos: false })).statusCode).toBe(204)
  expect((await chama('PUT', { token, hora: 8, pedidos: false })).statusCode).toBe(204)
  expect(await linha()).toEqual([{ morador_id: conta.id, hora: 8 }])
  expect((await chama('DELETE', { token })).statusCode).toBe(204)
  expect(await linha()).toEqual([])
})
