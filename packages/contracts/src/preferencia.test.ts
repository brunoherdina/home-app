import { describe, expect, it } from 'vitest'
import { minhaPreferenciaSchema } from './preferencia'

describe('minha preferência numa tarefa (ADR-0035)', () => {
  it('curto, detesto ou nada (tanto faz)', () => {
    expect(minhaPreferenciaSchema.safeParse({ valor: 'curto' }).success).toBe(true)
    expect(minhaPreferenciaSchema.safeParse({ valor: 'detesto' }).success).toBe(true)
    expect(minhaPreferenciaSchema.safeParse({ valor: null }).success).toBe(true)
    expect(minhaPreferenciaSchema.safeParse({ valor: 'tanto_faz' }).success).toBe(false)
    expect(minhaPreferenciaSchema.safeParse({}).success).toBe(false)
  })

  it('uma pessoa, uma tarefa: campo a mais é recusado', () => {
    expect(minhaPreferenciaSchema.safeParse({ valor: 'detesto', moradorId: 'x' }).success).toBe(false)
    expect(minhaPreferenciaSchema.safeParse({ valor: 'detesto', quantos: 2 }).success).toBe(false)
  })
})
