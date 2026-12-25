import type { Tarefa } from '@casa/contracts'
import { describe, expect, it } from 'vitest'
import {
  camposDaFrequencia,
  diasSemObrigatoria,
  feitaPorExtenso,
  frequenciaDe,
  linhaDosDias,
  outrosDiasPorUltimo,
  primeiraDeOutroDia,
  quandoVolta,
} from '../tarefa/frequencia'

/** Sexta, 25/12/2026, às 14h. */
const SEXTA = new Date(2026, 11, 25, 14, 0)

function tarefa(id: string, campos: Partial<Tarefa> = {}): Tarefa {
  return {
    id,
    titulo: id,
    peso: 2,
    modo: 'aberta',
    responsavelId: null,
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

describe('a escolha do formulário (ADR-0041)', () => {
  it('vai e volta entre a escolha e os campos', () => {
    for (const obrigatoria of [false, true]) {
      for (const escolha of ['todo_dia', 'dias'] as const) {
        expect(frequenciaDe({ ...camposDaFrequencia(escolha, obrigatoria), obrigatoria })).toBe(escolha)
      }
    }
    expect(frequenciaDe({ ...camposDaFrequencia('unica', false), obrigatoria: false })).toBe('unica')
  })

  it('todo dia da comum é null; o da obrigatória tem os sete escritos, como o banco pede', () => {
    expect(camposDaFrequencia('todo_dia', false).diasDaSemana).toBeNull()
    expect(camposDaFrequencia('todo_dia', true).diasDaSemana).toHaveLength(7)
  })

  it('marcar os sete na comum não faz o seletor sumir, e desmarcar todos também não', () => {
    const base = { recorrencia: 'recorrente', obrigatoria: false } as const
    expect(frequenciaDe({ ...base, diasDaSemana: [1, 2, 3, 4, 5, 6, 0] })).toBe('dias')
    expect(frequenciaDe({ ...base, diasDaSemana: [] })).toBe('dias')
  })

  it('desligar a obrigatória mantém os dias; os sete viram todo dia', () => {
    expect(diasSemObrigatoria([1, 3])).toEqual([1, 3])
    expect(diasSemObrigatoria([0, 1, 2, 3, 4, 5, 6])).toBeNull()
    expect(diasSemObrigatoria([])).toBeNull()
    expect(diasSemObrigatoria(null)).toBeNull()
  })
})

describe('quando volta', () => {
  it('amanhã, o próximo dia da lista, ou daqui a uma semana', () => {
    expect(quandoVolta(tarefa('louca'), SEXTA)).toBe('amanhã')
    expect(quandoVolta(tarefa('banheiro', { diasDaSemana: [6] }), SEXTA)).toBe('amanhã')
    expect(quandoVolta(tarefa('lixo', { diasDaSemana: [1, 3, 5] }), SEXTA)).toBe('segunda')
    expect(quandoVolta(tarefa('cozinha', { diasDaSemana: [5] }), SEXTA)).toBe('sexta que vem')
  })

  it('a única não volta, nem a do combinado que acaba antes do próximo dia', () => {
    expect(quandoVolta(tarefa('conserto', { recorrencia: 'unica' }), SEXTA)).toBeNull()
    const mochila = tarefa('mochila', { obrigatoria: true, diasDaSemana: [1], fim: '2026-12-27' })
    expect(quandoVolta(mochila, SEXTA)).toBeNull()
    expect(quandoVolta({ ...mochila, fim: '2026-12-28' }, SEXTA)).toBe('segunda')
    expect(feitaPorExtenso(mochila, SEXTA)).toBe('Feita hoje.')
    expect(feitaPorExtenso(tarefa('lixo', { diasDaSemana: [1] }), SEXTA)).toBe('Feita hoje. Volta segunda.')
  })
})

describe('no cartão e na lista', () => {
  it('a linha dos dias só aparece quando há o que dizer', () => {
    expect(linhaDosDias(tarefa('louca'), SEXTA)).toBeNull()
    expect(linhaDosDias(tarefa('louca', { diasDaSemana: [0, 1, 2, 3, 4, 5, 6] }), SEXTA)).toBeNull()
    expect(linhaDosDias(tarefa('mochila', { obrigatoria: true, diasDaSemana: [1] }), SEXTA)).toBeNull()
    expect(linhaDosDias(tarefa('lixo', { diasDaSemana: [1, 3, 5] }), SEXTA)).toBe('Seg, qua e sex')
    expect(linhaDosDias(tarefa('roupa', { diasDaSemana: [0, 3], valeHoje: false }), SEXTA)).toBe(
      'Qua e dom · volta domingo',
    )
    expect(linhaDosDias(tarefa('cama', { diasDaSemana: [0], valeHoje: false }), SEXTA)).toBe('Volta domingo')
  })

  it('as de outro dia vão para o fim, sem sumir, e o título entra na primeira delas', () => {
    const lista = outrosDiasPorUltimo([
      tarefa('cama', { diasDaSemana: [0], valeHoje: false }),
      tarefa('louca'),
      tarefa('banheiro', { diasDaSemana: [6], valeHoje: false }),
      tarefa('lixo', { diasDaSemana: [5], hoje: 'feita' }),
    ])
    expect(lista.map((t) => t.id)).toEqual(['louca', 'lixo', 'cama', 'banheiro'])
    expect(primeiraDeOutroDia(lista)).toBe('cama')
    expect(primeiraDeOutroDia([tarefa('louca')])).toBeNull()
  })
})
