import type { PedidoDeTroca } from '@casa/contracts'
import { describe, expect, it } from 'vitest'
import {
  paraUsar,
  relogio,
  restantePorExtenso,
  rodando,
  segundosQueFaltam,
  usada,
} from '../recompensas/tempoDaTroca'

const id = '00000000-0000-4000-8000-000000000001'

function troca(uso: PedidoDeTroca['uso'], estado: PedidoDeTroca['estado'] = 'aprovado'): PedidoDeTroca {
  return {
    id,
    criancaId: id,
    recompensaId: id,
    tipo: 'trocar_recompensa',
    titulo: 'TV',
    custo: 5,
    minutos: 30,
    estado,
    criadoEm: '2026-12-20T12:00:00.000Z',
    decididoEm: '2026-12-20T12:05:00.000Z',
    uso,
  }
}

describe('tempo da troca (ADR-0034)', () => {
  it('parada, o tempo não anda; rodando, conta a partir de quando a resposta chegou', () => {
    const parada = { segundosRestantes: 1200, rodandoAte: null, usada: false }
    expect(segundosQueFaltam(parada, 0, 90_000)).toBe(1200)

    // rodandoAte no passado do aparelho não importa: só o tempo desde a resposta.
    const contando = { segundosRestantes: 1200, rodandoAte: '2000-01-01T00:00:00.000Z', usada: false }
    expect(segundosQueFaltam(contando, 10_000, 10_000)).toBe(1200)
    expect(segundosQueFaltam(contando, 10_000, 75_500)).toBe(1135)
    expect(segundosQueFaltam(contando, 10_000, 10_000 + 2_000_000)).toBe(0)
    // Relógio do aparelho voltando não dá tempo a mais.
    expect(segundosQueFaltam(contando, 10_000, 5_000)).toBe(1200)
  })

  it('troca sem tempo não tem contagem', () => {
    expect(segundosQueFaltam({ segundosRestantes: null, rodandoAte: null, usada: false }, 0, 1000)).toBeNull()
  })

  it('escreve o relógio e o que resta como se fala', () => {
    expect(relogio(245)).toBe('4:05')
    expect(relogio(1500)).toBe('25:00')
    expect(relogio(3723)).toBe('1:02:03')
    expect(relogio(-3)).toBe('0:00')
    expect(restantePorExtenso(1500)).toBe('Restam 25 min')
    expect(restantePorExtenso(1441)).toBe('Restam 25 min')
    expect(restantePorExtenso(3600)).toBe('Restam 1 h')
    expect(restantePorExtenso(5400)).toBe('Restam 1 h 30 min')
    expect(restantePorExtenso(30)).toBe('Resta menos de 1 min')
  })

  it('separa o que dá para usar do que já foi usado', () => {
    const livre = troca({ segundosRestantes: 1800, rodandoAte: null, usada: false })
    const contando = troca({ segundosRestantes: 600, rodandoAte: '2026-12-20T12:30:00.000Z', usada: false })
    const acabou = troca({ segundosRestantes: 0, rodandoAte: null, usada: true })
    const pendente = troca(null, 'pendente')
    const servidorAntigo = troca(undefined)

    expect([livre, contando, acabou, pendente, servidorAntigo].map(paraUsar)).toEqual([true, true, false, false, false])
    expect([livre, contando, acabou, pendente, servidorAntigo].map(usada)).toEqual([false, false, true, false, false])
    expect([livre, contando, acabou].map(rodando)).toEqual([false, true, false])
  })
})
