import { describe, expect, it } from 'vitest'
import { criarCriancaSchema } from './crianca'

describe('cadastro de criança (ADR-0023)', () => {
  it('passa com a declaração do responsável', () => {
    expect(criarCriancaSchema.parse({ apelido: ' Lia ', cor: 'coral', souResponsavel: true })).toEqual({
      apelido: 'Lia',
      cor: 'coral',
      souResponsavel: true,
    })
  })

  it('reprova sem a declaração, com false ou com texto no lugar', () => {
    expect(criarCriancaSchema.safeParse({ apelido: 'Lia', cor: 'coral' }).success).toBe(false)
    expect(criarCriancaSchema.safeParse({ apelido: 'Lia', cor: 'coral', souResponsavel: false }).success).toBe(false)
    expect(criarCriancaSchema.safeParse({ apelido: 'Lia', cor: 'coral', souResponsavel: 'true' }).success).toBe(false)
  })

  it('explica o que falta quando não há a declaração', () => {
    const resultado = criarCriancaSchema.safeParse({ apelido: 'Lia', cor: 'coral', souResponsavel: false })
    expect(resultado.success).toBe(false)
    if (!resultado.success) {
      expect(resultado.error.issues[0]?.message).toBe(
        'Confirme que você é responsável pela criança para cadastrar.',
      )
    }
  })
})

describe('ajustes da criança (ADR-0031)', () => {
  it('limite de 1 a 500 pontos, ou nulo para sem limite', async () => {
    const { ajustesDaCriancaSchema } = await import('./crianca')
    expect(ajustesDaCriancaSchema.safeParse({ limiteDiario: null }).success).toBe(true)
    expect(ajustesDaCriancaSchema.safeParse({ limiteDiario: 10 }).success).toBe(true)
    expect(ajustesDaCriancaSchema.safeParse({ limiteDiario: 0 }).success).toBe(false)
    expect(ajustesDaCriancaSchema.safeParse({ limiteDiario: 501 }).success).toBe(false)
    expect(ajustesDaCriancaSchema.safeParse({ limiteDiario: 2.5 }).success).toBe(false)
    // Uma criança por resposta: campo a mais é recusado.
    expect(ajustesDaCriancaSchema.safeParse({ limiteDiario: 10, criancaId: 'x' }).success).toBe(false)
  })
})
