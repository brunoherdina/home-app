import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { criaApp } from '../app.js'
import { pool, poolAuth } from '../db/pool.js'
import type { Correio, EnvioDeRelato } from '../email/correio.js'

/**
 * "Reportar um problema" pela rota de verdade: o relato chega ao contato com
 * o id de quem mandou (do token), e sem contato a pessoa sabe que não chegou.
 */

const DOMINIO = '@problemas.casa.test'
const CONTATO = 'contato@exemplo.com'

/** Superusuário: só para a limpeza. */
const admin = new pg.Pool({
  host: 'localhost',
  port: Number(process.env.POSTGRES_PORT ?? 5433),
  database: process.env.POSTGRES_DB,
  user: process.env.POSTGRES_SUPERUSER,
  password: process.env.POSTGRES_SUPERUSER_PASSWORD,
  max: 1,
})

const relatos: EnvioDeRelato[] = []
let falhaNoEnvio = false
const correio: Correio = {
  async enviaCodigoDeRecuperacao() {},
  async enviaCodigoDeVerificacao() {},
  async enviaRelatoDeProblema(envio) {
    if (falhaNoEnvio) throw new Error('Resend fora do ar')
    relatos.push(envio)
  },
}

let app: Awaited<ReturnType<typeof criaApp>>
let semContato: Awaited<ReturnType<typeof criaApp>>
let contador = 0
// IP próprio por chamada: o limite do relato é 5 por hora, e o do register 10.
const ip = () => `192.0.2.${++contador}`

async function limpa() {
  await admin.query(`delete from moradores where email like $1`, [`%${DOMINIO}`])
}

beforeAll(async () => {
  await limpa()
  app = await criaApp({ proxyConfiavel: 'loopback', correio, problemas: { contato: CONTATO } })
  semContato = await criaApp({ proxyConfiavel: 'loopback', correio, problemas: { contato: undefined } })
})

afterAll(async () => {
  await Promise.all([app.close(), semContato.close()])
  await limpa()
  await Promise.all([pool.end(), poolAuth.end(), admin.end()])
})

async function criaConta(): Promise<{ token: string; id: string }> {
  const email = `p${Date.now()}-${contador}${DOMINIO}`
  const resposta = await app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { apelido: 'Teste', cor: 'verde-musgo', email, senha: 'senha-longa-de-teste' },
    headers: { 'x-forwarded-for': ip() },
  })
  expect(resposta.statusCode).toBe(201)
  const token = resposta.json<{ accessToken: string }>().accessToken
  const { rows } = await admin.query<{ id: string }>(`select id from moradores where email = $1`, [email])
  return { token, id: rows[0]!.id }
}

function relata(alvo: typeof app, token: string | null, payload: object) {
  return alvo.inject({
    method: 'POST',
    url: '/api/problemas',
    payload,
    headers: { 'x-forwarded-for': ip(), ...(token ? { authorization: `Bearer ${token}` } : {}) },
  })
}

describe('POST /api/problemas', () => {
  it('manda o relato ao contato com o id de quem relatou, tirado do token', async () => {
    const conta = await criaConta()
    const resposta = await relata(app, conta.token, {
      texto: '  Apareceu uma tarefa com palavrão na nossa casa.  ',
      moradorId: 'outro-id-qualquer',
    })
    expect(resposta.statusCode).toBe(202)
    expect(relatos.at(-1)).toEqual({
      para: CONTATO,
      texto: 'Apareceu uma tarefa com palavrão na nossa casa.',
      moradorId: conta.id,
    })
  })

  it('sem token não passa', async () => {
    const resposta = await relata(app, null, { texto: 'Um relato sem ninguém por trás.' })
    expect(resposta.statusCode).toBe(401)
  })

  it('texto curto demais é payload inválido', async () => {
    const conta = await criaConta()
    const resposta = await relata(app, conta.token, { texto: 'oi' })
    expect(resposta.statusCode).toBe(400)
  })

  it('sem contato configurado, ou com o envio falhando, responde 503 e não finge que chegou', async () => {
    const conta = await criaConta()
    const antes = relatos.length
    const sem = await relata(semContato, conta.token, { texto: 'Um relato que não tem para onde ir.' })
    expect(sem.statusCode).toBe(503)
    expect(sem.json<{ codigo: string }>().codigo).toBe('RELATO_INDISPONIVEL')

    falhaNoEnvio = true
    try {
      const falhou = await relata(app, conta.token, { texto: 'Um relato num dia de e-mail fora do ar.' })
      expect(falhou.statusCode).toBe(503)
      expect(falhou.json<{ codigo: string }>().codigo).toBe('RELATO_NAO_ENVIADO')
    } finally {
      falhaNoEnvio = false
    }
    expect(relatos.length).toBe(antes)
  })
})
