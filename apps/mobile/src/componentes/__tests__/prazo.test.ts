import { describe, expect, it } from 'vitest'
import {
  comDia,
  comHora,
  dataCurta,
  diaPorExtenso,
  horaPorExtenso,
  prazoSugerido,
  situacaoDoPrazo,
} from '../tarefa/prazo'

// Sexta, 18/12/2026, 10h no relógio de quem roda o teste.
const AGORA = new Date(2026, 11, 18, 10, 0)

describe('prazo de tarefa única', () => {
  it('diz o dia como a casa fala', () => {
    expect(diaPorExtenso(new Date(2026, 11, 18, 23, 59), AGORA)).toBe('hoje')
    expect(diaPorExtenso(new Date(2026, 11, 19, 0, 1), AGORA)).toBe('amanhã')
    expect(diaPorExtenso(new Date(2026, 11, 17, 16), AGORA)).toBe('ontem')
    expect(diaPorExtenso(new Date(2026, 11, 22, 16), AGORA)).toBe('terça')
    expect(diaPorExtenso(new Date(2026, 11, 25, 16), AGORA)).toBe('25/12')
    expect(diaPorExtenso(new Date(2027, 0, 2, 16), AGORA)).toBe('02/01')
  })

  it('diz a hora sem minutos quando é hora cheia', () => {
    expect(horaPorExtenso(new Date(2026, 11, 19, 16, 0))).toBe('16h')
    expect(horaPorExtenso(new Date(2026, 11, 19, 9, 5))).toBe('9h05')
  })

  it('o cartão diz até quando, ou que passou', () => {
    expect(situacaoDoPrazo(new Date(2026, 11, 19, 16).toISOString(), AGORA)).toEqual({
      texto: 'Até amanhã às 16h',
      passou: false,
    })
    expect(situacaoDoPrazo(new Date(2026, 11, 18, 9, 30).toISOString(), AGORA)).toEqual({
      texto: 'Passou do prazo (era hoje às 9h30)',
      passou: true,
    })
  })

  it('o formulário sugere amanhã às 18h e troca dia e hora sem perder o outro', () => {
    const sugerido = prazoSugerido(AGORA)
    expect(sugerido).toEqual(new Date(2026, 11, 19, 18, 0))
    expect(dataCurta(sugerido)).toBe('sáb., 19/12')
    expect(comDia(sugerido, new Date(2026, 11, 23, 0, 0))).toEqual(new Date(2026, 11, 23, 18, 0))
    expect(comHora(sugerido, new Date(2000, 0, 1, 16, 0))).toEqual(new Date(2026, 11, 19, 16, 0))
  })
})
