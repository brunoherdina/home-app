import type { Tarefa } from '@casa/contracts'
import { describe, expect, it } from 'vitest'
import { tarefasDaCrianca } from '../crianca/listaDaCrianca'
import {
  alternaDia,
  deDia,
  diasPorExtenso,
  paraDia,
  periodoPorExtenso,
  progressoDasObrigatorias,
  resumoDaObrigatoria,
  separaObrigatorias,
} from '../tarefa/obrigatoria'

const LIA = '00000000-0000-4000-8000-000000000003'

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

describe('dias da obrigatória por extenso', () => {
  it('todo dia, dias úteis e fim de semana têm nome', () => {
    expect(diasPorExtenso([0, 1, 2, 3, 4, 5, 6])).toBe('todo dia')
    expect(diasPorExtenso([1, 2, 3, 4, 5])).toBe('seg a sex')
    expect(diasPorExtenso([0, 6])).toBe('fim de semana')
  })

  it('sequência de três ou mais vira intervalo; o resto é lista na ordem da semana', () => {
    expect(diasPorExtenso([4, 2, 3])).toBe('ter a qui')
    expect(diasPorExtenso([5, 1, 3])).toBe('seg, qua e sex')
    expect(diasPorExtenso([1, 2])).toBe('seg e ter')
    expect(diasPorExtenso([0])).toBe('dom')
    // Domingo é o fim da semana da casa, não o começo.
    expect(diasPorExtenso([5, 6, 0])).toBe('sex a dom')
  })

  it('alternar um dia liga ou desliga e mantém a ordem de segunda a domingo', () => {
    expect(alternaDia([1, 2], 0)).toEqual([1, 2, 0])
    expect(alternaDia([1, 2, 0], 1)).toEqual([2, 0])
  })
})

describe('período por extenso', () => {
  it('começo, fim, os dois ou nenhum', () => {
    expect(periodoPorExtenso('2027-02-01', '2027-06-30')).toBe('de 01/02 a 30/06')
    expect(periodoPorExtenso('2027-02-01', null)).toBe('a partir de 01/02')
    expect(periodoPorExtenso(null, '2027-06-30')).toBe('até 30/06')
    expect(periodoPorExtenso('2027-02-01', '2027-02-01')).toBe('só em 01/02')
    expect(periodoPorExtenso(null, null)).toBeNull()
  })

  it('o resumo do cartão junta tudo', () => {
    expect(resumoDaObrigatoria({ diasDaSemana: [1, 2, 3, 4, 5], inicio: null, fim: '2027-06-30' })).toBe(
      'Combinado · seg a sex · até 30/06',
    )
  })

  it('a data do seletor vai e volta como dia da casa, sem passar por fuso', () => {
    expect(paraDia(deDia('2027-02-01'))).toBe('2027-02-01')
    expect(paraDia(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
  })
})

describe('lista do dia da criança', () => {
  const cama = tarefa('cama', { obrigatoria: true, diasDaSemana: [1, 2, 3, 4, 5], hoje: 'feita' })
  const mochila = tarefa('mochila', { obrigatoria: true, diasDaSemana: [1, 2, 3, 4, 5] })
  const sabado = tarefa('sabado', { obrigatoria: true, diasDaSemana: [6], valeHoje: false })
  const regar = tarefa('regar', { modo: 'aberta', responsavelId: null })
  const desenho = tarefa('desenho')

  it('separa as obrigatórias de hoje do "mais pontos"; a que não é de hoje não aparece', () => {
    expect(separaObrigatorias([cama, regar, sabado, mochila, desenho])).toEqual({
      obrigatorias: [cama, mochila],
      opcionais: [regar, desenho],
    })
  })

  it('a lista da criança já deixa de fora a tarefa que não é de hoje, do combinado ou não', () => {
    const banheiro = tarefa('banheiro', { modo: 'aberta', responsavelId: null, diasDaSemana: [6], valeHoje: false })
    expect(tarefasDaCrianca([cama, sabado, banheiro, regar], LIA).map((t) => t.id)).toEqual(['cama', 'regar'])
    expect(separaObrigatorias([cama, banheiro, regar]).opcionais).toEqual([regar])
  })

  it('conta as obrigatórias feitas hoje; esperando um adulto ainda não conta', () => {
    const esperando = tarefa('dentes', { obrigatoria: true, diasDaSemana: [1], hoje: 'esperando' })
    expect(progressoDasObrigatorias([cama, mochila, esperando])).toEqual({ feitas: 1, total: 3 })
  })
})
