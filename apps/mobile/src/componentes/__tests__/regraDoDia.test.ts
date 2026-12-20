import type { Pedido, Tarefa } from '@casa/contracts'
import { describe, expect, it } from 'vitest'
import { livreHoje, regraDoDia, situacaoDaRecompensa } from '../recompensas/regraDoDia'

const LIA = '00000000-0000-4000-8000-000000000003'
const AGORA = new Date('2026-12-18T15:00:00-03:00')
const HOJE = '2026-12-18T13:00:00.000Z'
const ONTEM = '2026-12-17T13:00:00.000Z'

function tarefa(id: string, campos: Partial<Tarefa> = {}): Tarefa {
  return {
    id,
    titulo: id,
    peso: 2,
    modo: 'fixo',
    responsavelId: LIA,
    bonusDetestada: false,
    bonusAutomatico: false,
    valorDoBonus: 2,
    recorrencia: 'recorrente',
    prazo: null,
    hoje: 'livre',
    obrigatoria: false,
    diasDaSemana: null,
    inicio: null,
    fim: null,
    valeHoje: true,
    ...campos,
  }
}

function troca(id: string, custo: number, estado: Pedido['estado'], criadoEm = HOJE): Pedido {
  return {
    id,
    criancaId: LIA,
    estado,
    criadoEm,
    decididoEm: null,
    tipo: 'trocar_recompensa',
    recompensaId: '00000000-0000-4000-8000-0000000000aa',
    titulo: 'Videogame',
    custo,
    minutos: 30,
  }
}

function fiz(tarefaId: string): Pedido {
  return { id: `fiz-${tarefaId}`, criancaId: LIA, estado: 'pendente', criadoEm: HOJE, decididoEm: null, tipo: 'concluir_tarefa', tarefaId }
}

describe('limite de pontos por dia', () => {
  it('sem limite, não conta nada', () => {
    expect(regraDoDia(null, [], [troca('a', 5, 'aprovado')], AGORA).restaHoje).toBeNull()
  })

  it('conta liberadas e pendentes de hoje; recusada e de ontem ficam de fora', () => {
    const pedidos = [
      troca('a', 3, 'aprovado'),
      troca('b', 2, 'pendente'),
      troca('c', 4, 'recusado'),
      troca('d', 4, 'aprovado', ONTEM),
    ]
    expect(regraDoDia(10, [], pedidos, AGORA).restaHoje).toBe(5)
    expect(regraDoDia(4, [], pedidos, AGORA).restaHoje).toBe(0)
  })
})

describe('obrigatórias antes da troca', () => {
  const mochila = tarefa('mochila', { obrigatoria: true, diasDaSemana: [5] })
  const cama = tarefa('cama', { obrigatoria: true, diasDaSemana: [5], hoje: 'feita' })
  const regar = tarefa('regar')

  it('falta a obrigatória livre; a feita, a esperando um adulto e a opcional não faltam', () => {
    expect(regraDoDia(null, [mochila, cama, regar], [], AGORA).obrigatoriasQueFaltam.map((t) => t.id)).toEqual([
      'mochila',
    ])
    expect(regraDoDia(null, [mochila, cama], [fiz('mochila')], AGORA).obrigatoriasQueFaltam).toEqual([])
    expect(
      regraDoDia(null, [tarefa('mochila', { obrigatoria: true, diasDaSemana: [5], hoje: 'esperando' })], [], AGORA)
        .obrigatoriasQueFaltam,
    ).toEqual([])
  })
})

describe('o que dá para trocar hoje', () => {
  const livre = { restaHoje: null, obrigatoriasQueFaltam: [] }

  it('o livre do saldo, sem passar do limite, e zero antes das obrigatórias', () => {
    expect(livreHoje(12, livre)).toBe(12)
    expect(livreHoje(12, { ...livre, restaHoje: 5 })).toBe(5)
    expect(livreHoje(12, { ...livre, obrigatoriasQueFaltam: [tarefa('mochila')] })).toBe(0)
  })

  it('o cartão diz o motivo: faltam pontos, depois das obrigatórias, só amanhã, ou trocar', () => {
    expect(situacaoDaRecompensa(10, 4, livre)).toEqual({ tipo: 'faltam', faltam: 6 })
    expect(situacaoDaRecompensa(3, 4, { ...livre, obrigatoriasQueFaltam: [tarefa('m')] })).toEqual({
      tipo: 'depois_das_obrigatorias',
    })
    expect(situacaoDaRecompensa(3, 4, { ...livre, restaHoje: 2 })).toEqual({ tipo: 'so_amanha' })
    expect(situacaoDaRecompensa(3, 4, { ...livre, restaHoje: 3 })).toEqual({ tipo: 'trocar' })
  })
})
