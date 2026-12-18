import type { MoradorPublico, Tarefa } from '@casa/contracts'
import { describe, expect, it } from 'vitest'
import {
  filtraTarefas,
  filtroDaPessoa,
  filtroValido,
  opcoesDeFiltro,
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
  return { id, titulo: id, peso: 'medio', modo, responsavelId, bonusDetestada: false, recorrencia: 'recorrente', prazo: null }
}

const tarefas: Tarefa[] = [
  tarefa('louca', 'rodizio', EU),
  tarefa('lixo', 'fixo', PARCEIRA),
  tarefa('cama', 'fixo', CRIANCA),
  tarefa('regar', 'aberta', null),
]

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
    expect(vazioDoFiltro(filtroDaPessoa(EU), moradores, EU)).toBe('Nada com você agora.')
    expect(vazioDoFiltro(filtroDaPessoa(CRIANCA), moradores, EU)).toBe('Nada com Lia agora.')
  })
})
