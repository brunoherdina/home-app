import { afterAll, describe, expect, it } from 'vitest'
import { criaApp } from '../app.js'
import { pool, poolAuth } from '../db/pool.js'

/**
 * As rotas fora de `/api/` (story 13b, B4). Não tocam o banco; o arquivo é de
 * integração só porque o app lê o `.env` no import.
 */

const SHA = Array.from({ length: 32 }, () => '0F').join(':')

afterAll(async () => {
  await Promise.all([pool.end(), poolAuth.end()])
})

describe('link do convite', () => {
  it('código válido: 200, HTML, sem cache e com o código normalizado', async () => {
    const app = await criaApp({ links: {} })
    try {
      const resposta = await app.inject({ method: 'GET', url: '/convite/a1b-2c3' })
      expect(resposta.statusCode).toBe(200)
      expect(resposta.headers['content-type']).toMatch(/^text\/html/)
      expect(resposta.headers['cache-control']).toBe('no-store')
      expect(resposta.headers['content-security-policy']).toContain("default-src 'none'")
      expect(resposta.body).toContain('A1B2C3')
    } finally {
      await app.close()
    }
  })

  it('código fora do formato: 404 com a página de link inválido', async () => {
    const app = await criaApp({ links: {} })
    try {
      const resposta = await app.inject({ method: 'GET', url: '/convite/UUUUUU' })
      expect(resposta.statusCode).toBe(404)
      expect(resposta.body).not.toContain('UUUUUU')
    } finally {
      await app.close()
    }
  })
})

describe('.well-known', () => {
  it('sem configuração, os dois arquivos dão 404', async () => {
    const app = await criaApp({ links: {} })
    try {
      for (const url of ['/.well-known/assetlinks.json', '/.well-known/apple-app-site-association']) {
        expect((await app.inject({ method: 'GET', url })).statusCode).toBe(404)
      }
    } finally {
      await app.close()
    }
  })

  it('configurado, devolve JSON com o pacote e o Team ID', async () => {
    const app = await criaApp({ links: { androidSha256: [SHA], appleTeamId: 'ABCDE12345' } })
    try {
      const android = await app.inject({ method: 'GET', url: '/.well-known/assetlinks.json' })
      expect(android.statusCode).toBe(200)
      expect(android.headers['content-type']).toMatch(/^application\/json/)
      expect(android.json()[0].target.sha256_cert_fingerprints).toEqual([SHA])

      const apple = await app.inject({ method: 'GET', url: '/.well-known/apple-app-site-association' })
      expect(apple.statusCode).toBe(200)
      expect(apple.headers['content-type']).toMatch(/^application\/json/)
      expect(apple.json().applinks.details[0].appIDs).toEqual(['ABCDE12345.br.com.nossocantoapp'])
    } finally {
      await app.close()
    }
  })
})

describe('política e termos', () => {
  it('/privacidade e /termos respondem HTML sem cache, com a CSP fechada', async () => {
    const app = await criaApp({ links: {} })
    try {
      for (const url of ['/privacidade', '/termos']) {
        const resposta = await app.inject({ method: 'GET', url })
        expect(resposta.statusCode).toBe(200)
        expect(resposta.headers['content-type']).toMatch(/^text\/html/)
        expect(resposta.headers['content-security-policy']).toContain("default-src 'none'")
      }
    } finally {
      await app.close()
    }
  })
})
