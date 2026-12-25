import { describe, expect, it } from 'vitest'
import { barraDaMeta, dicaDosPontos, lePontosDaMeta } from '../meta/meta'

const meta = { pontos: 60, recompensa: 'pizza no sábado' }

describe('barraDaMeta', () => {
  it('não mostra nada sem meta, ou sem resposta do servidor', () => {
    expect(barraDaMeta(undefined)).toBeNull()
    expect(barraDaMeta({ meta: null, juntos: 12, semanaPassada: 0 })).toBeNull()
  })

  it('enche com o que a casa juntou', () => {
    expect(barraDaMeta({ meta, juntos: 15, semanaPassada: 0 })).toEqual({
      cheia: 0.25,
      chegou: false,
      titulo: 'Meta da semana',
      recompensa: 'Pizza no sábado',
      linha: '15 de 60 pontos, de todo mundo junto.',
    })
  })

  it('chega no ponto exato e não passa da barra', () => {
    expect(barraDaMeta({ meta, juntos: 59, semanaPassada: 0 })?.chegou).toBe(false)
    expect(barraDaMeta({ meta, juntos: 60, semanaPassada: 0 })?.chegou).toBe(true)
    expect(barraDaMeta({ meta, juntos: 90, semanaPassada: 0 })).toMatchObject({
      cheia: 1,
      titulo: 'A casa chegou lá!',
      linha: '90 pontos, de todo mundo junto.',
    })
  })
})

describe('lePontosDaMeta', () => {
  it('lê só número inteiro', () => {
    expect(lePontosDaMeta(' 60 ')).toBe(60)
    expect(lePontosDaMeta('2000')).toBe(2000)
    for (const texto of ['', '6,5', '-3', '60 pontos', '12345']) expect(lePontosDaMeta(texto)).toBeNull()
  })
})

describe('dicaDosPontos', () => {
  it('usa a semana passada quando ela existe', () => {
    expect(dicaDosPontos(42)).toContain('juntou 42 pontos')
    expect(dicaDosPontos(0)).toContain('Cada estrela')
  })
})
