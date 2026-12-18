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

describe('ajustes da criança (ADR-0031, ADR-0032)', () => {
  const zera = { zeraEm: 'mes', zeraNoDia: 1 } as const

  it('limite de 1 a 500 pontos, ou nulo para sem limite', async () => {
    const { ajustesDaCriancaSchema } = await import('./crianca')
    expect(ajustesDaCriancaSchema.safeParse({ limiteDiario: null, ...zera }).success).toBe(true)
    expect(ajustesDaCriancaSchema.safeParse({ limiteDiario: 10, ...zera }).success).toBe(true)
    expect(ajustesDaCriancaSchema.safeParse({ limiteDiario: 0, ...zera }).success).toBe(false)
    expect(ajustesDaCriancaSchema.safeParse({ limiteDiario: 501, ...zera }).success).toBe(false)
    expect(ajustesDaCriancaSchema.safeParse({ limiteDiario: 2.5, ...zera }).success).toBe(false)
    // Uma criança por resposta: campo a mais é recusado.
    expect(ajustesDaCriancaSchema.safeParse({ limiteDiario: 10, ...zera, criancaId: 'x' }).success).toBe(false)
  })

  it('o dia de zerar combina com mês, semana ou nunca', async () => {
    const { ajustesDaCriancaSchema } = await import('./crianca')
    const ok = (zeraEm: string, zeraNoDia: number | null) =>
      ajustesDaCriancaSchema.safeParse({ limiteDiario: null, zeraEm, zeraNoDia }).success
    expect(ok('mes', 1)).toBe(true)
    expect(ok('mes', 31)).toBe(true)
    expect(ok('mes', 0)).toBe(false)
    expect(ok('mes', null)).toBe(false)
    expect(ok('semana', 0)).toBe(true)
    expect(ok('semana', 6)).toBe(true)
    expect(ok('semana', 7)).toBe(false)
    expect(ok('nunca', null)).toBe(true)
    expect(ok('nunca', 1)).toBe(false)
    expect(ok('ano', 1)).toBe(false)
    // Sem os campos novos não passa: o PUT manda os ajustes inteiros.
    expect(ajustesDaCriancaSchema.safeParse({ limiteDiario: null }).success).toBe(false)
  })
})

describe('período dos pontos (ADR-0032)', () => {
  it('todo dia 1º: do dia 1º deste mês ao dia 1º do próximo', async () => {
    const { inicioDoPeriodo, proximaVirada } = await import('./crianca')
    const z = { zeraEm: 'mes', zeraNoDia: 1 } as const
    expect(inicioDoPeriodo('2026-12-18', z)).toBe('2026-12-01')
    expect(proximaVirada('2026-12-18', z)).toBe('2027-01-01')
    expect(inicioDoPeriodo('2027-01-01', z)).toBe('2027-01-01')
    expect(proximaVirada('2026-12-31', z)).toBe('2027-01-01')
  })

  it('dia 15: antes do dia 15 o período começou no mês passado', async () => {
    const { inicioDoPeriodo, proximaVirada } = await import('./crianca')
    const z = { zeraEm: 'mes', zeraNoDia: 15 } as const
    expect(inicioDoPeriodo('2027-01-10', z)).toBe('2026-12-15')
    expect(proximaVirada('2027-01-10', z)).toBe('2027-01-15')
    expect(inicioDoPeriodo('2027-01-15', z)).toBe('2027-01-15')
  })

  it('dia 31: em mês mais curto, zera no último dia', async () => {
    const { inicioDoPeriodo, proximaVirada } = await import('./crianca')
    const z = { zeraEm: 'mes', zeraNoDia: 31 } as const
    expect(proximaVirada('2027-02-10', z)).toBe('2027-02-28')
    expect(inicioDoPeriodo('2027-02-10', z)).toBe('2027-01-31')
    expect(inicioDoPeriodo('2027-03-01', z)).toBe('2027-02-28')
    expect(proximaVirada('2027-03-01', z)).toBe('2027-03-31')
    expect(proximaVirada('2028-02-10', z)).toBe('2028-02-29')
  })

  it('toda semana: no dia escolhido, contando o próprio dia', async () => {
    const { inicioDoPeriodo, proximaVirada } = await import('./crianca')
    // 2026-12-18 é sexta (5); domingo = 0.
    const domingo = { zeraEm: 'semana', zeraNoDia: 0 } as const
    expect(inicioDoPeriodo('2026-12-18', domingo)).toBe('2026-12-13')
    expect(proximaVirada('2026-12-18', domingo)).toBe('2026-12-20')
    expect(inicioDoPeriodo('2026-12-20', domingo)).toBe('2026-12-20')
    const sexta = { zeraEm: 'semana', zeraNoDia: 5 } as const
    expect(inicioDoPeriodo('2026-12-18', sexta)).toBe('2026-12-18')
    expect(proximaVirada('2026-12-18', sexta)).toBe('2026-12-25')
  })

  it('nunca: sem começo nem virada', async () => {
    const { inicioDoPeriodo, proximaVirada } = await import('./crianca')
    const nunca = { zeraEm: 'nunca', zeraNoDia: null } as const
    expect(inicioDoPeriodo('2026-12-18', nunca)).toBeNull()
    expect(proximaVirada('2026-12-18', nunca)).toBeNull()
  })
})
