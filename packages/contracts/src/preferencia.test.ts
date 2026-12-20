import { describe, expect, it } from 'vitest'
import { compartilhamentoSchema, marcasDaCasaSchema, minhaPreferenciaSchema, minhasPreferenciasSchema } from './preferencia'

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

describe('todas as minhas marcas (ADR-0035, fatia 3)', () => {
  const tarefaId = '11111111-1111-4111-8111-111111111111'

  it('uma lista de tarefa e valor, sem tanto faz', () => {
    expect(minhasPreferenciasSchema.safeParse({ preferencias: [] }).success).toBe(true)
    expect(minhasPreferenciasSchema.safeParse({ preferencias: [{ tarefaId, valor: 'curto' }] }).success).toBe(true)
    expect(minhasPreferenciasSchema.safeParse({ preferencias: [{ tarefaId, valor: null }] }).success).toBe(false)
  })

  it('sem quem marcou: campo a mais é recusado', () => {
    expect(
      minhasPreferenciasSchema.safeParse({ preferencias: [{ tarefaId, valor: 'curto', moradorId: tarefaId }] }).success,
    ).toBe(false)
  })
})

describe('quem vê as marcas (ADR-0037)', () => {
  const id = '11111111-1111-4111-8111-111111111111'

  it('a chave é um booleano, e nada mais', () => {
    expect(compartilhamentoSchema.safeParse({ outrosVeem: true }).success).toBe(true)
    expect(compartilhamentoSchema.safeParse({ outrosVeem: 'sim' }).success).toBe(false)
    expect(compartilhamentoSchema.safeParse({ outrosVeem: false, moradorId: id }).success).toBe(false)
  })

  it('as marcas da casa: pessoa e valor, sem contagem', () => {
    expect(marcasDaCasaSchema.safeParse({ marcas: [{ moradorId: id, valor: 'detesto' }] }).success).toBe(true)
    expect(marcasDaCasaSchema.safeParse({ marcas: [], quantosDetestam: 1 }).success).toBe(false)
  })
})
