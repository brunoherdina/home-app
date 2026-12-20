import type { MoradorPublico, MudancaDoBonus } from '@casa/contracts'
import { describe, expect, it } from 'vitest'
import {
  descreveMudanca,
  linhaDoRegistro,
  listaDeNomes,
  nomeDe,
  quemFaltaAprovar,
} from '../tarefa/mudancaDoBonus'

const ANA = '00000000-0000-4000-8000-000000000001'
const BETO = '00000000-0000-4000-8000-000000000002'
const LIA = '00000000-0000-4000-8000-000000000003'
const SAIU = '00000000-0000-4000-8000-000000000009'

const moradores: MoradorPublico[] = [
  { id: ANA, apelido: 'Ana', cor: 'moss', papel: 'adulto' },
  { id: BETO, apelido: 'Beto', cor: 'coral', papel: 'adulto' },
  { id: LIA, apelido: 'Lia', cor: 'amber', papel: 'crianca' },
]

function mudanca(campos: Partial<MudancaDoBonus> = {}): MudancaDoBonus {
  return {
    id: '00000000-0000-4000-8000-0000000000aa',
    de: { ativo: true, pontos: 2 },
    para: { ativo: true, pontos: 4 },
    estado: 'pendente',
    propostaPor: ANA,
    aprovadaPor: [ANA],
    decididaPor: null,
    criadaEm: '2026-12-19T15:00:00.000Z',
    decididaEm: null,
    expiraEm: '2026-12-26T15:00:00.000Z',
    ...campos,
  }
}

describe('mudança do bônus (ADR-0038)', () => {
  it('diz o que muda em palavras', () => {
    expect(descreveMudanca(mudanca())).toBe('de +2 pontos para +4 pontos')
    expect(descreveMudanca(mudanca({ para: { ativo: false, pontos: 2 } }))).toBe('desligar o bônus')
    expect(descreveMudanca(mudanca({ de: { ativo: false, pontos: 2 }, para: { ativo: true, pontos: 1 } }))).toBe(
      'ligar o bônus valendo +1 ponto',
    )
  })

  it('falta só adulto que não aprovou; criança nunca é esperada', () => {
    expect(quemFaltaAprovar(mudanca(), moradores).map((m) => m.apelido)).toEqual(['Beto'])
    expect(quemFaltaAprovar(mudanca({ aprovadaPor: [ANA, BETO] }), moradores)).toEqual([])
  })

  it('quem saiu da casa aparece sem nome', () => {
    expect(nomeDe(SAIU, moradores)).toBe('alguém que saiu da casa')
    expect(nomeDe(null, moradores)).toBe('alguém que saiu da casa')
    expect(listaDeNomes(['Ana', 'Beto', 'Carla'])).toBe('Ana, Beto e Carla')
  })

  it('a linha do registro conta quando, o quê e quem decidiu', () => {
    const aprovada = mudanca({
      estado: 'aprovada',
      aprovadaPor: [ANA, BETO],
      decididaEm: '2026-12-19T18:00:00.000Z',
    })
    expect(linhaDoRegistro(aprovada, moradores)).toBe('sex., 19/12 · de +2 pontos para +4 pontos · aprovada por Ana e Beto')
    const recusada = mudanca({ estado: 'recusada', decididaPor: BETO, decididaEm: '2026-12-19T18:00:00.000Z' })
    expect(linhaDoRegistro(recusada, moradores)).toBe('sex., 19/12 · de +2 pontos para +4 pontos · recusada por Beto')
  })
})
