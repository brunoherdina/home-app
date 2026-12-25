import { avisosDoAparelhoSchema } from '@casa/contracts'
import { describe, expect, it } from 'vitest'
import {
  avisosSugeridos,
  leHora,
  NENHUM_AVISO,
  OPCOES_DE_HORA,
  textoDoConvite,
  valorDaHora,
} from '../lembretes/lembretes'

describe('lembretes', () => {
  it('toda opção vira uma escolha que o servidor aceita, e volta para a mesma opção', () => {
    for (const { valor } of OPCOES_DE_HORA) {
      const hora = leHora(valor)
      expect(avisosDoAparelhoSchema.safeParse({ hora, pedidos: false }).success).toBe(true)
      expect(valorDaHora(hora)).toBe(valor)
    }
  })

  it('o convite só liga pedidos para quem confirma pedidos', () => {
    expect(avisosSugeridos(true)).toEqual({ hora: 17, pedidos: true })
    expect(avisosSugeridos(false)).toEqual({ hora: 17, pedidos: false })
    expect(NENHUM_AVISO).toEqual({ hora: null, pedidos: false })
  })

  it('o texto da criança é curto e não fala de confirmar', () => {
    expect(textoDoConvite(true, false).split(' ').length).toBeLessThanOrEqual(8)
    expect(textoDoConvite(false, true)).toContain('confirmar')
    expect(textoDoConvite(false, false)).not.toContain('confirmar')
  })
})
