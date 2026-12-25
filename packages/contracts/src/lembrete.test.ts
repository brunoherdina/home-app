import { describe, expect, it } from 'vitest'
import { guardarAparelhoSchema, tokenDePushSchema } from './lembrete'

const token = 'ExponentPushToken[abc_DEF-123]'

describe('guardarAparelhoSchema', () => {
  it('aceita as horas de fora do silêncio, e nenhuma', () => {
    for (const hora of [8, 17, 20, null]) {
      expect(guardarAparelhoSchema.safeParse({ token, hora, pedidos: false }).success).toBe(true)
    }
  })
  it('recusa hora dentro do silêncio ou quebrada', () => {
    for (const hora of [0, 7, 21, 17.5]) {
      expect(guardarAparelhoSchema.safeParse({ token, hora, pedidos: false }).success).toBe(false)
    }
  })
  it('só aceita endereço do Expo', () => {
    expect(tokenDePushSchema.safeParse('ExpoPushToken[abc]').success).toBe(true)
    for (const ruim of ['', 'abc', 'ExponentPushToken[]', 'ExponentPushToken[a b]', `${token} `]) {
      expect(tokenDePushSchema.safeParse(ruim).success).toBe(false)
    }
  })
})
