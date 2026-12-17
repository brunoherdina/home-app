import { describe, expect, it } from 'vitest'
import { linkDoConvite } from '@casa/contracts'
import { linhasDoQr } from '../qr'

describe('QR do link do convite', () => {
  const { tamanho, linhas } = linhasDoQr(linkDoConvite('A1B2C3'))

  it('é quadrado e tem um tamanho válido de QR (21 + 4 por versão)', () => {
    expect(linhas).toHaveLength(tamanho)
    expect((tamanho - 21) % 4).toBe(0)
  })

  it('começa pelo marcador de canto: sete módulos escuros na primeira linha', () => {
    expect(linhas[0]?.[0]).toEqual({ inicio: 0, tamanho: 7 })
  })

  it('nenhum trecho sai da matriz nem encosta no seguinte', () => {
    for (const trechos of linhas) {
      let fim = -1
      for (const { inicio, tamanho: t } of trechos) {
        expect(inicio).toBeGreaterThan(fim)
        expect(t).toBeGreaterThan(0)
        fim = inicio + t
        expect(fim).toBeLessThanOrEqual(tamanho)
      }
    }
  })

  it('o mesmo link dá sempre o mesmo desenho', () => {
    expect(linhasDoQr(linkDoConvite('A1B2C3'))).toEqual({ tamanho, linhas })
  })
})
