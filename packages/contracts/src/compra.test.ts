import { describe, expect, it } from 'vitest'
import {
  criarListaDeCompraSchema,
  listaTerminou,
  novoItemDeCompraSchema,
} from './compra'

describe('lista de compras', () => {
  it('só o nome já é uma lista, sem tarefa ligada', () => {
    expect(criarListaDeCompraSchema.parse({ nome: '  Padaria ' })).toEqual({
      nome: 'Padaria',
      tarefaId: null,
    })
  })

  it('reprova nome vazio, comprido e tarefa que não é uuid', () => {
    expect(criarListaDeCompraSchema.safeParse({ nome: '  ' }).success).toBe(false)
    expect(criarListaDeCompraSchema.safeParse({ nome: 'x'.repeat(31) }).success).toBe(false)
    expect(criarListaDeCompraSchema.safeParse({ nome: 'Mercado', tarefaId: 'x' }).success).toBe(false)
  })
})

describe('item de compra', () => {
  it('apara o nome e transforma quantidade em branco em null', () => {
    expect(novoItemDeCompraSchema.parse({ nome: ' Pão ', quantidade: '  ' })).toEqual({
      nome: 'Pão',
      quantidade: null,
    })
    expect(novoItemDeCompraSchema.parse({ nome: 'Arroz', quantidade: ' 5 kg ' })).toEqual({
      nome: 'Arroz',
      quantidade: '5 kg',
    })
    expect(novoItemDeCompraSchema.parse({ nome: 'Leite' }).quantidade).toBeNull()
  })

  it('reprova nome vazio, nome comprido e quantidade comprida', () => {
    expect(novoItemDeCompraSchema.safeParse({ nome: '' }).success).toBe(false)
    expect(novoItemDeCompraSchema.safeParse({ nome: 'x'.repeat(61) }).success).toBe(false)
    expect(
      novoItemDeCompraSchema.safeParse({ nome: 'Pão', quantidade: 'x'.repeat(31) }).success,
    ).toBe(false)
  })
})

describe('listaTerminou', () => {
  const comprado = { compradoEm: '2026-12-16T10:00:00.000Z' }
  const falta = { compradoEm: null }

  it('lista vazia não terminou: não começou', () => {
    expect(listaTerminou([])).toBe(false)
  })

  it('termina só quando nada falta', () => {
    expect(listaTerminou([comprado, falta])).toBe(false)
    expect(listaTerminou([comprado, comprado])).toBe(true)
  })
})
