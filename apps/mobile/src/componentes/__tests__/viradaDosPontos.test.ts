import { describe, expect, it } from 'vitest'
import {
  avisoDaVirada,
  avisoPertoDaVirada,
  diaDoMesPorExtenso,
  inicioDeHoje,
  quandoVira,
  viradaDeHoje,
} from '../recompensas/viradaDosPontos'

// Datas no relógio do aparelho, para o teste não depender do fuso da máquina.
const SEXTA_18 = new Date(2026, 11, 18, 15, 0)
const DIA_1 = { zeraEm: 'mes', zeraNoDia: 1 } as const
const DOMINGO = { zeraEm: 'semana', zeraNoDia: 0 } as const
const SABADO = { zeraEm: 'semana', zeraNoDia: 6 } as const
const NUNCA = { zeraEm: 'nunca', zeraNoDia: null } as const

describe('saldo que zera num dia fixo (ADR-0032)', () => {
  it('o período de hoje e a próxima virada', () => {
    expect(inicioDeHoje(DIA_1, SEXTA_18)).toBe('2026-12-01')
    expect(viradaDeHoje(DIA_1, SEXTA_18)).toBe('2027-01-01')
    expect(viradaDeHoje(DOMINGO, SEXTA_18)).toBe('2026-12-20')
    expect(inicioDeHoje(NUNCA, SEXTA_18)).toBeNull()
    // Sem ajustes lidos, o padrão do servidor: dia 1º.
    expect(viradaDeHoje(undefined, SEXTA_18)).toBe('2027-01-01')
  })

  it('quando vira, contado de hoje', () => {
    expect(quandoVira('2026-12-19', SEXTA_18)).toBe('amanhã')
    expect(quandoVira('2026-12-20', SEXTA_18)).toBe('no domingo')
    expect(quandoVira('2026-12-22', SEXTA_18)).toBe('na terça')
    expect(quandoVira('2027-01-01', SEXTA_18)).toBe('em 1º de janeiro')
    expect(diaDoMesPorExtenso('2027-03-15')).toBe('15 de março')
  })

  it('o aviso da criança: só com pontos e com virada', () => {
    expect(avisoDaVirada(5, SABADO, SEXTA_18)).toBe('Amanhã os pontos começam do zero. Se quiser trocar, dá hoje.')
    expect(avisoDaVirada(5, DOMINGO, SEXTA_18)).toBe('Os pontos zeram no domingo.')
    expect(avisoDaVirada(5, DIA_1, SEXTA_18)).toBe('Os pontos zeram em 1º de janeiro.')
    expect(avisoDaVirada(0, SABADO, SEXTA_18)).toBeNull()
    expect(avisoDaVirada(5, NUNCA, SEXTA_18)).toBeNull()
  })

  it('no cartão da aba Tarefas, só quando falta uma semana ou menos', () => {
    expect(avisoPertoDaVirada(5, DOMINGO, SEXTA_18)).toBe('Os pontos zeram no domingo.')
    expect(avisoPertoDaVirada(5, DIA_1, SEXTA_18)).toBeNull()
    expect(avisoPertoDaVirada(5, DIA_1, new Date(2026, 11, 29, 10, 0))).toBe('Os pontos zeram na sexta.')
  })
})
