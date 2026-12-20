import type { Pedido, Recompensa, Tarefa } from '@casa/contracts'
import { describe, expect, it } from 'vitest'
import {
  alcanceDaRecompensa,
  pedidoDeHoje,
  pedidosDaCrianca,
  pontosParaGanharHoje,
  recompensasDaCrianca,
  tarefasDaCrianca,
} from '../crianca/listaDaCrianca'

const LIA = '00000000-0000-4000-8000-000000000003'
const LEO = '00000000-0000-4000-8000-000000000004'
const ADULTO = '00000000-0000-4000-8000-000000000001'

function tarefa(id: string, modo: Tarefa['modo'], responsavelId: string | null, peso = 2): Tarefa {
  return { id, titulo: id, peso, modo, responsavelId, bonusDetestada: false, bonusAutomatico: false, valorDoBonus: 2, recorrencia: 'recorrente', prazo: null, hoje: 'livre', obrigatoria: false, diasDaSemana: null, inicio: null, fim: null, valeHoje: true }
}

function pedido(tarefaId: string, criancaId: string, criadoEm: string): Pedido {
  return {
    id: `${tarefaId}-${criancaId}`,
    criancaId,
    estado: 'pendente',
    criadoEm,
    decididoEm: null,
    tipo: 'concluir_tarefa',
    tarefaId,
  }
}

const AGORA = new Date('2026-12-18T15:00:00-03:00')

const tarefas: Tarefa[] = [
  tarefa('cama', 'fixo', LIA, 3),
  tarefa('regar', 'aberta', null, 1),
  tarefa('louca', 'rodizio', ADULTO, 4),
  tarefa('mochila', 'fixo', LEO, 2),
]

describe('lista da criança', () => {
  it('mostra as abertas e as que são dela, e nada de outra criança ou adulto', () => {
    expect(tarefasDaCrianca(tarefas, LIA).map((t) => t.id)).toEqual(['cama', 'regar'])
  })

  it('no aparelho do adulto, separa os pedidos de cada criança', () => {
    const pedidos = [pedido('cama', LIA, '2026-12-18T10:00:00-03:00'), pedido('mochila', LEO, '2026-12-18T10:00:00-03:00')]
    expect(pedidosDaCrianca(pedidos, LIA).map((p) => p.criancaId)).toEqual([LIA])
  })

  it('o pedido de ontem não conta como pedido de hoje', () => {
    const ontem = [pedido('cama', LIA, '2026-12-17T10:00:00-03:00')]
    expect(pedidoDeHoje(ontem, 'cama', AGORA)).toBeUndefined()
    const hoje = [pedido('cama', LIA, '2026-12-18T10:00:00-03:00')]
    expect(pedidoDeHoje(hoje, 'cama', AGORA)?.id).toBe(`cama-${LIA}`)
  })

  it('soma o que ela ainda pode ganhar hoje, sem o que já pediu', () => {
    const lista = tarefasDaCrianca(tarefas, LIA)
    expect(pontosParaGanharHoje(lista, [], AGORA)).toBe(4)
    const jaPediuACama = [pedido('cama', LIA, '2026-12-18T10:00:00-03:00')]
    expect(pontosParaGanharHoje(lista, jaPediuACama, AGORA)).toBe(1)
  })

  it('não conta o que já foi feito hoje nem o que espera um adulto (ADR-0028)', () => {
    const lista = tarefasDaCrianca(tarefas, LIA).map((t) =>
      t.id === 'cama' ? { ...t, hoje: 'feita' as const } : t,
    )
    expect(pontosParaGanharHoje(lista, [], AGORA)).toBe(1)
    const esperando = lista.map((t) => ({ ...t, hoje: 'esperando' as const }))
    expect(pontosParaGanharHoje(esperando, [], AGORA)).toBe(0)
  })
})

describe('recompensas do dia', () => {
  it('já dá, dá hoje fazendo as tarefas, ou ainda falta', () => {
    expect(alcanceDaRecompensa(5, 6, 4)).toEqual({ tipo: 'ja_da' })
    expect(alcanceDaRecompensa(8, 6, 4)).toEqual({ tipo: 'da_hoje', falta: 2 })
    expect(alcanceDaRecompensa(10, 6, 4)).toEqual({ tipo: 'da_hoje', falta: 4 })
    expect(alcanceDaRecompensa(11, 6, 4)).toEqual({ tipo: 'falta', falta: 5 })
  })

  it('mostra só as ativas, da mais barata para a mais cara', () => {
    const recompensas: Recompensa[] = [
      { id: 'a', titulo: 'tablet', minutos: 30, custo: 10, ativa: true },
      { id: 'b', titulo: 'bicicleta', minutos: 30, custo: 4, ativa: true },
      { id: 'c', titulo: 'videogame', minutos: 30, custo: 2, ativa: false },
    ]
    expect(recompensasDaCrianca(recompensas).map((r) => r.id)).toEqual(['b', 'a'])
  })
})
