import { describe, expect, it } from 'vitest'
import { horaDoPareamento } from '../horaDoPareamento'

describe('horaDoPareamento', () => {
  it('mostra hora e minuto com dois dígitos', () => {
    const local = new Date(2026, 11, 16, 9, 5)
    expect(horaDoPareamento(local.toISOString())).toBe('09:05')
  })

  it('usa o relógio de 24 horas', () => {
    const local = new Date(2026, 11, 16, 21, 40)
    expect(horaDoPareamento(local.toISOString())).toBe('21:40')
  })
})
