import { describe, expect, it } from 'vitest'
import {
  faltamNaCasa,
  faltamPorExtenso,
  numeroDoSelo,
  rotuloDoItem,
  separaItens,
} from '../compras/rotulos'

describe('rótulos da lista de compras', () => {
  it('diz quanto falta no singular e no plural', () => {
    expect(faltamPorExtenso(0)).toBe('Nada a comprar')
    expect(faltamPorExtenso(1)).toBe('Falta 1 item')
    expect(faltamPorExtenso(4)).toBe('Faltam 4 itens')
  })

  it('soma o que falta em todas as listas da casa', () => {
    expect(faltamNaCasa([])).toBe(0)
    expect(faltamNaCasa([{ faltam: 2 }, { faltam: 0 }, { faltam: 3 }])).toBe(5)
  })

  it('põe no selo do botão só o que cabe no círculo', () => {
    expect(numeroDoSelo(0)).toBeNull()
    expect(numeroDoSelo(3)).toBe('3')
    expect(numeroDoSelo(9)).toBe('9')
    expect(numeroDoSelo(12)).toBe('9+')
  })

  it('mostra a quantidade só quando tem', () => {
    expect(rotuloDoItem({ nome: 'Pão', quantidade: '6' })).toBe('Pão · 6')
    expect(rotuloDoItem({ nome: 'Leite', quantidade: null })).toBe('Leite')
  })

  it('separa o que falta do que já foi comprado, sem reordenar', () => {
    const itens = [
      { id: 'a', compradoEm: null },
      { id: 'b', compradoEm: '2026-12-16T10:00:00.000Z' },
      { id: 'c', compradoEm: null },
    ]
    const { faltam, comprados } = separaItens(itens)
    expect(faltam.map((item) => item.id)).toEqual(['a', 'c'])
    expect(comprados.map((item) => item.id)).toEqual(['b'])
  })
})
