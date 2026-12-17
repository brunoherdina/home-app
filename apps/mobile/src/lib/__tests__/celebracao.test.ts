import { describe, expect, it } from 'vitest'
import { detalheDaCelebracao, fraseDaCelebracao, oQueCelebrar, type TrocaLiberada } from '../celebracao'

function troca(id: string, decididoEm: string, titulo = 'Videogame', minutos = 30): TrocaLiberada {
  return { id, titulo, minutos, decididoEm }
}

describe('o que a criança ainda não comemorou', () => {
  it('na primeira vez só marca o ponto de partida, sem festa', () => {
    const r = oQueCelebrar(null, { suaParte: 12, trocasLiberadas: [troca('a', '2026-12-16T10:00:00Z')] })
    expect(r.celebrar).toEqual([])
    expect(r.visto).toEqual({ suaParte: 12, ultimaTroca: '2026-12-16T10:00:00Z' })
  })

  it('pontos confirmados desde a última vez viram um "+N"', () => {
    const r = oQueCelebrar({ suaParte: 5, ultimaTroca: null }, { suaParte: 8, trocasLiberadas: [] })
    expect(r.celebrar).toEqual([{ tipo: 'pontos', pontos: 3 }])
    expect(r.visto.suaParte).toBe(8)
  })

  it('nada novo, nada a comemorar', () => {
    const visto = { suaParte: 8, ultimaTroca: '2026-12-16T10:00:00Z' }
    const r = oQueCelebrar(visto, { suaParte: 8, trocasLiberadas: [troca('a', '2026-12-16T10:00:00Z')] })
    expect(r.celebrar).toEqual([])
    expect(r.visto).toEqual(visto)
  })

  it('só a troca liberada depois da última vista, da mais antiga para a mais nova', () => {
    const r = oQueCelebrar(
      { suaParte: 8, ultimaTroca: '2026-12-16T10:00:00Z' },
      {
        suaParte: 8,
        trocasLiberadas: [
          troca('c', '2026-12-17T09:00:00Z', 'Tablet', 20),
          troca('a', '2026-12-16T10:00:00Z'),
          troca('b', '2026-12-16T18:00:00Z', 'Bicicleta', 60),
        ],
      },
    )
    expect(r.celebrar).toEqual([
      { tipo: 'troca', id: 'b', titulo: 'Bicicleta', minutos: 60 },
      { tipo: 'troca', id: 'c', titulo: 'Tablet', minutos: 20 },
    ])
    expect(r.visto.ultimaTroca).toBe('2026-12-17T09:00:00Z')
  })

  it('a sua parte que chega menor (leitura velha) não apaga o que já foi visto', () => {
    const r = oQueCelebrar({ suaParte: 10, ultimaTroca: null }, { suaParte: 7, trocasLiberadas: [] })
    expect(r.celebrar).toEqual([])
    expect(r.visto.suaParte).toBe(10)
  })

  it('pontos e troca juntos: os dois aparecem, pontos primeiro', () => {
    const r = oQueCelebrar(
      { suaParte: 2, ultimaTroca: null },
      { suaParte: 4, trocasLiberadas: [troca('a', '2026-12-17T09:00:00Z')] },
    )
    expect(r.celebrar.map((c) => c.tipo)).toEqual(['pontos', 'troca'])
  })
})

describe('as frases da festa', () => {
  it('fala em ponto no singular e no plural', () => {
    expect(fraseDaCelebracao({ tipo: 'pontos', pontos: 1 })).toBe('+1 ponto!')
    expect(fraseDaCelebracao({ tipo: 'pontos', pontos: 3 })).toBe('+3 pontos!')
  })

  it('diz o que foi liberado e por quanto tempo', () => {
    const tv = { tipo: 'troca', id: 'a', titulo: 'Videogame', minutos: 30 } as const
    expect(fraseDaCelebracao(tv)).toBe('Troca liberada!')
    expect(detalheDaCelebracao(tv)).toBe('Videogame: pode aproveitar 30 minutos.')
  })
})
