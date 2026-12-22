import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { criaApp } from '../app.js'
import { pool, poolAuth } from '../db/pool.js'
import type { Correio, PedidoDeEnvio } from '../email/correio.js'

/**
 * Recuperar senha (ADR-0020) pela rota de verdade, contra o Postgres.
 *
 * Pela rota, e não pelo serviço: os dois comportamentos que mais importam aqui
 * só existem com a transação do `semIdentidade` em volta — o palpite errado
 * precisa COMMITAR o incremento de `tentativas` (senão o limite de 5 vira
 * infinito), e o e-mail só pode sair depois do commit.
 */

const DOMINIO = '@recuperacao.casa.test'
const SENHA_ANTIGA = 'senha-antiga-longa'
const SENHA_NOVA = 'nova1234' // 8 caracteres: o mínimo novo

/** Superusuário: `FORCE RLS` sujeita até o dono às policies. Só limpeza e relógio. */
const admin = new pg.Pool({
  host: 'localhost',
  port: Number(process.env.POSTGRES_PORT ?? 5433),
  database: process.env.POSTGRES_DB,
  user: process.env.POSTGRES_SUPERUSER,
  password: process.env.POSTGRES_SUPERUSER_PASSWORD,
  max: 1,
})

/** Caixa de e-mail em memória. Só a recuperação conta aqui; a confirmação do cadastro fica de fora. */
const enviados: PedidoDeEnvio[] = []
const correio: Correio = {
  async enviaCodigoDeRecuperacao(pedido) {
    enviados.push(pedido)
  },
  async enviaCodigoDeVerificacao() {},
  async enviaRelatoDeProblema() {},
}

let app: Awaited<ReturnType<typeof criaApp>>
let contador = 0
// IP próprio por teste: o limite de /esqueci é 5 por 15 min, e os testes juntos
// passam disso. Cada um ganha o próprio balde, como pessoas diferentes.
const ip = () => `203.0.113.${++contador}`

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

async function post(url: string, payload: object, origem = ip()) {
  return app.inject({ method: 'POST', url, payload, headers: { 'x-forwarded-for': origem } })
}

async function criaConta() {
  const email = `r${Date.now()}-${contador}${DOMINIO}`
  const resposta = await post('/api/auth/register', {
    apelido: 'Teste',
    cor: 'verde-musgo',
    email,
    senha: SENHA_ANTIGA,
  })
  expect(resposta.statusCode).toBe(201)
  return { email, refreshToken: resposta.json<{ refreshToken: string }>().refreshToken }
}

async function pedeCodigo(email: string): Promise<string> {
  const antes = enviados.length
  const resposta = await post('/api/auth/senha/esqueci', { email })
  expect(resposta.statusCode).toBe(202)
  expect(enviados.length).toBe(antes + 1)
  const pedido = enviados.at(-1)!
  expect(pedido.para).toBe(email)
  return pedido.codigo
}

const redefine = (email: string, codigo: string, novaSenha = SENHA_NOVA) =>
  post('/api/auth/senha/redefinir', { email, codigo, novaSenha })

/** Um código de 6 números que com certeza não é `codigo`. */
const outroCodigo = (codigo: string) => String((Number(codigo) + 1) % 1_000_000).padStart(6, '0')

describe('recuperar senha', () => {
  it('e-mail sem conta responde 202 igual, e nada é enviado', async () => {
    const antes = enviados.length
    const resposta = await post('/api/auth/senha/esqueci', { email: `ninguem${DOMINIO}` })
    expect(resposta.statusCode).toBe(202)
    expect(resposta.body).toBe('')
    expect(enviados.length).toBe(antes)
  })

  it('o código troca a senha, já entra, e derruba as sessões antigas', async () => {
    const { email, refreshToken: refreshAntigo } = await criaConta()
    const codigo = await pedeCodigo(email)
    expect(codigo).toMatch(/^\d{6}$/)

    const resposta = await redefine(email, codigo)
    expect(resposta.statusCode).toBe(200)
    expect(resposta.json()).toHaveProperty('refreshToken')

    // A senha antiga morreu, a nova vale.
    expect((await post('/api/auth/login', { email, senha: SENHA_ANTIGA })).statusCode).toBe(401)
    expect((await post('/api/auth/login', { email, senha: SENHA_NOVA })).statusCode).toBe(200)

    // O aparelho que estava logado antes da troca perdeu a sessão.
    expect((await post('/api/auth/refresh', { refreshToken: refreshAntigo })).statusCode).toBe(401)
  })

  it('o código serve uma vez só', async () => {
    const { email } = await criaConta()
    const codigo = await pedeCodigo(email)
    expect((await redefine(email, codigo)).statusCode).toBe(200)

    const deNovo = await redefine(email, codigo, 'outra-senha-boa')
    expect(deNovo.statusCode).toBe(400)
    expect(deNovo.json()).toMatchObject({ codigo: 'CODIGO_INVALIDO' })
  })

  it('cinco palpites errados matam o código — o incremento é commitado', async () => {
    const { email } = await criaConta()
    const codigo = await pedeCodigo(email)

    for (let i = 0; i < 5; i++) {
      expect((await redefine(email, outroCodigo(codigo))).statusCode).toBe(400)
    }
    // Se o 400 desse ROLLBACK no incremento, o código certo ainda passaria aqui.
    expect((await redefine(email, codigo)).statusCode).toBe(400)
    expect((await post('/api/auth/login', { email, senha: SENHA_ANTIGA })).statusCode).toBe(200)
  })

  it('dentro de um minuto não manda outro código; depois, o novo invalida o anterior', async () => {
    const { email } = await criaConta()
    const primeiro = await pedeCodigo(email)

    const antes = enviados.length
    expect((await post('/api/auth/senha/esqueci', { email })).statusCode).toBe(202)
    expect(enviados.length).toBe(antes)

    // Empurra o primeiro pedido para dois minutos atrás, em vez de esperar.
    await admin.query(
      `update recuperacoes_senha set criado_em = now() - interval '2 minutes'
        where morador_id = (select id from moradores where email = $1)`,
      [email],
    )
    const segundo = await pedeCodigo(email)

    if (primeiro !== segundo) expect((await redefine(email, primeiro)).statusCode).toBe(400)
    expect((await redefine(email, segundo)).statusCode).toBe(200)
  })

  it('código vencido não vale', async () => {
    const { email } = await criaConta()
    const codigo = await pedeCodigo(email)
    await admin.query(
      `update recuperacoes_senha set expira_em = now() - interval '1 second'
        where morador_id = (select id from moradores where email = $1)`,
      [email],
    )
    expect((await redefine(email, codigo)).statusCode).toBe(400)
  })

  it('senha nova abaixo do mínimo é payload inválido, e não gasta o código', async () => {
    const { email } = await criaConta()
    const codigo = await pedeCodigo(email)
    expect((await redefine(email, codigo, 'curta')).statusCode).toBe(400)
    expect((await redefine(email, codigo)).statusCode).toBe(200)
  })
})
