import type { MoradorPublico, Tarefa } from '@casa/contracts'
import { describe, expect, it } from 'vitest'
import {
  feitasPorUltimo,
  filtraTarefas,
  filtroDaPessoa,
  filtroValido,
  opcoesDeFiltro,
  pelasMinhasMarcas,
  vazioDoFiltro,
} from '../tarefa/filtro'

const EU = '00000000-0000-4000-8000-000000000001'
const PARCEIRA = '00000000-0000-4000-8000-000000000002'
const CRIANCA = '00000000-0000-4000-8000-000000000003'

const moradores: MoradorPublico[] = [
  { id: EU, apelido: 'Bruno', cor: 'moss', papel: 'adulto' },
  { id: PARCEIRA, apelido: 'Ana', cor: 'amber', papel: 'adulto' },
  { id: CRIANCA, apelido: 'Lia', cor: 'lime', papel: 'crianca' },
]

function tarefa(id: string, modo: Tarefa['modo'], responsavelId: string | null): Tarefa {
  return { id, titulo: id, peso: 2, modo, responsavelId, bonusDetestada: false, bonusAutomatico: false, valorDoBonus: 2, recorrencia: 'recorrente', prazo: null, hoje: 'livre', obrigatoria: false, diasDaSemana: null, inicio: null, fim: null, valeHoje: true }
}

const tarefas: Tarefa[] = [
  tarefa('louca', 'rodizio', EU),
  tarefa('lixo', 'fixo', PARCEIRA),
  tarefa('cama', 'fixo', CRIANCA),
  tarefa('regar', 'aberta', null),
]

describe('feitas hoje por último (ADR-0028)', () => {
  it('desce as feitas para o fim e mantém a ordem do resto', () => {
    const lista: Tarefa[] = [
      { ...tarefa('cama', 'aberta', null), hoje: 'feita' },
      tarefa('louca', 'aberta', null),
      { ...tarefa('lixo', 'aberta', null), hoje: 'esperando' },
      { ...tarefa('roupa', 'aberta', null), hoje: 'feita' },
    ]
    expect(feitasPorUltimo(lista).map((t) => t.id)).toEqual(['louca', 'lixo', 'cama', 'roupa'])
  })
})

describe('filtro da aba Tarefas', () => {
  it('Todas devolve a lista inteira', () => {
    expect(filtraTarefas(tarefas, 'todas').map((t) => t.id)).toEqual(['louca', 'lixo', 'cama', 'regar'])
  })

  it('Livres devolve só as abertas', () => {
    expect(filtraTarefas(tarefas, 'livres').map((t) => t.id)).toEqual(['regar'])
  })

  it('por pessoa devolve o que está com qualquer morador, não só comigo', () => {
    expect(filtraTarefas(tarefas, filtroDaPessoa(EU)).map((t) => t.id)).toEqual(['louca'])
    expect(filtraTarefas(tarefas, filtroDaPessoa(PARCEIRA)).map((t) => t.id)).toEqual(['lixo'])
    expect(filtraTarefas(tarefas, filtroDaPessoa(CRIANCA)).map((t) => t.id)).toEqual(['cama'])
  })

  it('os chips vêm em Todas, Livres, Minhas e depois os outros', () => {
    expect(opcoesDeFiltro(moradores, EU).map((o) => o.rotulo)).toEqual([
      'Todas',
      'Livres',
      'Minhas',
      'Ana',
      'Lia',
    ])
  })

  it('filtro de quem saiu da casa volta para Todas', () => {
    const semCrianca = moradores.filter((m) => m.id !== CRIANCA)
    expect(filtroValido(filtroDaPessoa(CRIANCA), semCrianca)).toBe('todas')
    expect(filtroValido(filtroDaPessoa(PARCEIRA), semCrianca)).toBe(filtroDaPessoa(PARCEIRA))
    expect(filtroValido('livres', semCrianca)).toBe('livres')
  })

  it('o vazio fala o nome da pessoa', () => {
    expect(vazioDoFiltro(filtroDaPessoa(EU), moradores, EU)).toBe('Nada com você agora. Aproveite.')
    expect(vazioDoFiltro(filtroDaPessoa(CRIANCA), moradores, EU)).toBe('Nada com Lia agora.')
  })
})

describe('Livres pelas minhas marcas (ADR-0035, fatia 3)', () => {
  it('curto em cima, detesto embaixo, sem marca no meio, cada grupo na ordem em que veio', () => {
    const lista = ['a', 'b', 'c', 'd', 'e'].map((id) => tarefa(id, 'aberta', null))
    const marcas = new Map([
      ['a', 'detesto'],
      ['c', 'curto'],
      ['e', 'curto'],
    ] as const)
    expect(pelasMinhasMarcas(lista, marcas).map((t) => t.id)).toEqual(['c', 'e', 'b', 'd', 'a'])
  })

  it('sem marcas, a ordem não muda', () => {
    const lista = ['a', 'b', 'c'].map((id) => tarefa(id, 'aberta', null))
    expect(pelasMinhasMarcas(lista, new Map()).map((t) => t.id)).toEqual(['a', 'b', 'c'])
  })
})
