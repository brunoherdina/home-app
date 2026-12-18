import type { Pedido } from '@casa/contracts'
import { describe, expect, it } from 'vitest'
import { leCusto, leTempo, livreParaTrocar, minutosPorExtenso, nomeDaRecompensa, opcoesDeTempo } from '../recompensas/rotulos'

const base = {
  criancaId: '00000000-0000-4000-8000-000000000001',
  criadoEm: '2026-12-16T12:00:00.000Z',
  decididoEm: null,
}

function troca(id: string, custo: number, estado: Pedido['estado']): Pedido {
  return { ...base, id, tipo: 'trocar_recompensa', recompensaId: id, titulo: 'TV', custo, minutos: 30, estado }
}

describe('recompensas', () => {
  it('escreve o tempo como se fala', () => {
    expect(minutosPorExtenso(30)).toBe('30 min')
    expect(minutosPorExtenso(60)).toBe('1 h')
    expect(minutosPorExtenso(90)).toBe('1 h 30 min')
  })

  it('o que está reservado em troca pendente não pode ser gasto de novo', () => {
    const pedidos: Pedido[] = [
      troca('a', 5, 'pendente'),
      troca('b', 3, 'aprovado'),
      troca('c', 4, 'recusado'),
      { ...base, id: 'd', tipo: 'concluir_tarefa', tarefaId: 'x', estado: 'pendente' },
    ]
    expect(livreParaTrocar(12, pedidos)).toBe(7)
    expect(livreParaTrocar(3, pedidos)).toBe(0)
  })

  it('custo só aceita inteiro', () => {
    expect(leCusto(' 12 ')).toBe(12)
    expect(leCusto('1.5')).toBeNull()
    expect(leCusto('-3')).toBeNull()
    expect(leCusto('')).toBeNull()
  })
})

describe('recompensa com tempo ou sem (ADR-0029)', () => {
  it('o nome leva o tempo só quando tem', () => {
    expect(nomeDaRecompensa('TV', 60)).toBe('1 h de TV')
    expect(nomeDaRecompensa('Andar de bicicleta', null)).toBe('Andar de bicicleta')
  })

  it('"Sem tempo" é o primeiro chip e vira null', () => {
    const opcoes = opcoesDeTempo(30)
    expect(opcoes[0]).toEqual({ valor: 'sem', rotulo: 'Sem tempo' })
    expect(leTempo('sem')).toBeNull()
    expect(leTempo('90')).toBe(90)
  })

  it('um tempo fora da lista entra nela, em ordem, para a edição não trocá-lo', () => {
    const valores = opcoesDeTempo(20).map((opcao) => opcao.valor)
    expect(valores).toEqual(['sem', '15', '20', '30', '45', '60', '90', '120'])
    expect(opcoesDeTempo(null).map((opcao) => opcao.valor)).toHaveLength(7)
  })
})
