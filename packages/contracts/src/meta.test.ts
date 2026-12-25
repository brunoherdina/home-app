import { describe, expect, it } from 'vitest'
import { combinarMetaSchema, metaDaCasaSchema, META_MAXIMA } from './meta'

describe('combinarMetaSchema', () => {
  it('aceita pontos e recompensa, sem espaço sobrando', () => {
    expect(combinarMetaSchema.parse({ pontos: 60, recompensa: '  pizza no sábado ' })).toEqual({
      pontos: 60,
      recompensa: 'pizza no sábado',
    })
  })

  it.each([
    { pontos: 0, recompensa: 'pizza' },
    { pontos: META_MAXIMA + 1, recompensa: 'pizza' },
    { pontos: 7.5, recompensa: 'pizza' },
    { pontos: 60, recompensa: '   ' },
    { pontos: 60, recompensa: 'a'.repeat(61) },
  ])('recusa %o', (dados) => {
    expect(combinarMetaSchema.safeParse(dados).success).toBe(false)
  })
})

describe('metaDaCasaSchema', () => {
  const resposta = { meta: { pontos: 60, recompensa: 'pizza' }, juntos: 12, semanaPassada: 40 }

  it('aceita casa com meta e sem meta', () => {
    expect(metaDaCasaSchema.safeParse(resposta).success).toBe(true)
    expect(metaDaCasaSchema.safeParse({ ...resposta, meta: null }).success).toBe(true)
  })

  it('reprova qualquer coisa por pessoa', () => {
    expect(metaDaCasaSchema.safeParse({ ...resposta, porMorador: [] }).success).toBe(false)
    expect(metaDaCasaSchema.safeParse({ ...resposta, suaParte: 3 }).success).toBe(false)
    expect(
      metaDaCasaSchema.safeParse({ ...resposta, meta: { ...resposta.meta, combinadaPor: 'Ana' } }).success,
    ).toBe(false)
  })
})
