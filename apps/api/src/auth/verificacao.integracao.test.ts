import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { criaApp } from '../app.js'
import { pool, poolAuth } from '../db/pool.js'
import type { Correio, PedidoDeEnvio } from '../email/correio.js'

/**
 * Confirmar o e-mail (ADR-0025) pela rota de verdade, contra o Postgres.
 *
 * Pela rota pelo motivo da recuperação: o palpite errado só conta se COMMITAR
 * o incremento, e o e-mail só pode sair depois do commit do cadastro.
 */

const DOMINIO = '@verificacao.casa.test'

/** Superusuário: `FORCE RLS` sujeita até o dono às policies. Só limpeza e relógio. */
const admin = new pg.Pool({
  host: 'localhost',
  port: Number(process.env.POSTGRES_PORT ?? 5433),
  database: process.env.POSTGRES_DB,
  user: process.env.POSTGRES_SUPERUSER,
  password: process.env.POSTGRES_SUPERUSER_PASSWORD,
  max: 1,
})

/** Caixa de e-mail em memória. Só a confirmação conta aqui. */
const enviados: PedidoDeEnvio[] = []
const correio: Correio = {
  async enviaCodigoDeRecuperacao() {},
  async enviaCodigoDeVerificacao(pedido) {
    enviados.push(pedido)
  },
  async enviaRelatoDeProblema() {},
}

let app: Awaited<ReturnType<typeof criaApp>>
let contador = 0
// IP próprio por chamada de cadastro: o limite de /register é 10 por hora.
const ip = () => `198.51.100.${++contador}`

async function limpa() {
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

type Conta = { email: string; token: string; origem: string }

async function criaConta(): Promise<Conta> {
  const email = `v${Date.now()}-${contador}${DOMINIO}`
  const origem = ip()
  const resposta = await app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { apelido: 'Teste', cor: 'verde-musgo', email, senha: 'senha-longa-de-teste' },
    headers: { 'x-forwarded-for': origem },
  })
  expect(resposta.statusCode).toBe(201)
  return { email, token: resposta.json<{ accessToken: string }>().accessToken, origem }
}

function chama(conta: Conta | null, method: 'GET' | 'POST', url: string, payload?: object) {
  return app.inject({
    method,
    url,
    ...(payload ? { payload } : {}),
    headers: {
      'x-forwarded-for': conta?.origem ?? ip(),
      ...(conta ? { authorization: `Bearer ${conta.token}` } : {}),
    },
  })
}

const estado = (conta: Conta) => chama(conta, 'GET', '/api/conta/email')
const confirma = (conta: Conta, codigo: string) =>
  chama(conta, 'POST', '/api/conta/email/confirmacao', { codigo })
const reenvia = (conta: Conta) => chama(conta, 'POST', '/api/conta/email/codigo')

/** O último código enviado para `email`. */
function ultimoCodigo(email: string): string {
  const pedido = enviados.filter((p) => p.para === email).at(-1)
  expect(pedido).toBeDefined()
  return pedido!.codigo
}

/** Envelhece os códigos da conta: o limite de 1 por minuto deixa de valer. */
async function envelhece(email: string) {
  await admin.query(
    `update verificacoes_email set criado_em = now() - interval '2 minutes'
      where morador_id = (select id from moradores where email = $1)`,
    [email],
  )
}

const outroCodigo = (codigo: string) => String((Number(codigo) + 1) % 1_000_000).padStart(6, '0')

describe('confirmar o e-mail', () => {
  it('o cadastro manda um código de 6 números que vale 24 horas', async () => {
    const conta = await criaConta()
    const codigo = ultimoCodigo(conta.email)
    expect(codigo).toMatch(/^\d{6}$/)
    expect(enviados.at(-1)!.minutosDeValidade).toBe(24 * 60)

    const resposta = await estado(conta)
    expect(resposta.statusCode).toBe(200)
    expect(resposta.json()).toEqual({ email: conta.email, verificado: false })
  })

  it('o código certo confirma, e confirmar de novo não dá erro', async () => {
    const conta = await criaConta()
    const codigo = ultimoCodigo(conta.email)

    const resposta = await confirma(conta, codigo)
    expect(resposta.statusCode).toBe(200)
    expect(resposta.json()).toEqual({ email: conta.email, verificado: true })
    expect((await estado(conta)).json()).toMatchObject({ verificado: true })

    // Tocar duas vezes no botão não vira erro na tela.
    expect((await confirma(conta, codigo)).statusCode).toBe(200)
    // E pedir outro código depois de confirmado é 409.
    const reenvio = await reenvia(conta)
    expect(reenvio.statusCode).toBe(409)
    expect(reenvio.json()).toMatchObject({ codigo: 'EMAIL_JA_CONFIRMADO' })
  })

  it('código errado é 400 e não confirma', async () => {
    const conta = await criaConta()
    const codigo = ultimoCodigo(conta.email)

    const resposta = await confirma(conta, outroCodigo(codigo))
    expect(resposta.statusCode).toBe(400)
    expect(resposta.json()).toMatchObject({ codigo: 'CODIGO_INVALIDO' })
    expect((await estado(conta)).json()).toMatchObject({ verificado: false })
  })

  it('5 palpites errados matam o código, mesmo o certo depois', async () => {
    const conta = await criaConta()
    const codigo = ultimoCodigo(conta.email)
    for (let i = 0; i < 5; i++) {
      expect((await confirma(conta, outroCodigo(codigo))).statusCode).toBe(400)
    }
    expect((await confirma(conta, codigo)).statusCode).toBe(400)
  })

  it('reenviar antes de 1 minuto é 429; depois, o código novo vale e o antigo não', async () => {
    const conta = await criaConta()
    const antigo = ultimoCodigo(conta.email)

    const cedo = await reenvia(conta)
    expect(cedo.statusCode).toBe(429)
    expect(cedo.json()).toMatchObject({ codigo: 'ESPERE_UM_MINUTO' })

    await envelhece(conta.email)
    const antes = enviados.length
    expect((await reenvia(conta)).statusCode).toBe(202)
    expect(enviados.length).toBe(antes + 1)
    const novo = ultimoCodigo(conta.email)

    if (novo !== antigo) expect((await confirma(conta, antigo)).statusCode).toBe(400)
    expect((await confirma(conta, novo)).statusCode).toBe(200)
  })

  it('código vencido não vale', async () => {
    const conta = await criaConta()
    const codigo = ultimoCodigo(conta.email)
    await admin.query(
      `update verificacoes_email set expira_em = now() - interval '1 second'
        where morador_id = (select id from moradores where email = $1)`,
      [conta.email],
    )
    expect((await confirma(conta, codigo)).statusCode).toBe(400)
  })

  it('conta de antes (sem código nenhum) segue entrando, e pode pedir um', async () => {
    const conta = await criaConta()
    await admin.query(
      `delete from verificacoes_email where morador_id = (select id from moradores where email = $1)`,
      [conta.email],
    )
    expect((await estado(conta)).json()).toMatchObject({ verificado: false })
    expect((await reenvia(conta)).statusCode).toBe(202)
    expect((await confirma(conta, ultimoCodigo(conta.email))).statusCode).toBe(200)
  })

  it('sem token, as três rotas são 401', async () => {
    expect((await chama(null, 'GET', '/api/conta/email')).statusCode).toBe(401)
    expect((await chama(null, 'POST', '/api/conta/email/codigo')).statusCode).toBe(401)
    expect(
      (await chama(null, 'POST', '/api/conta/email/confirmacao', { codigo: '123456' })).statusCode,
    ).toBe(401)
  })
})
