import { describe, expect, it } from 'vitest'
import { transicaoDaTela } from '../transicoes'

describe('transicaoDaTela', () => {
  it('no Android, formulário sobe de baixo e tela empurrada desliza da direita', () => {
    expect(transicaoDaTela('tarefa/nova', 'android', false)).toBe('slide_from_bottom')
    expect(transicaoDaTela('compras/editar/[id]', 'android', false)).toBe('slide_from_bottom')
    expect(transicaoDaTela('compras/[id]', 'android', false)).toBe('ios_from_right')
    expect(transicaoDaTela('ver-como/[id]', 'android', false)).toBe('ios_from_right')
  })

  it('no iOS fica o padrão do sistema', () => {
    expect(transicaoDaTela('tarefa/nova', 'ios', false)).toBe('default')
    expect(transicaoDaTela('compras/[id]', 'ios', false)).toBe('default')
  })

  it('entrar no app e chegar às abas esmaece', () => {
    expect(transicaoDaTela('(abas)', 'android', false)).toBe('fade')
    expect(transicaoDaTela('entrar', 'ios', false)).toBe('fade')
  })

  it('com reduzir movimento, só esmaece', () => {
    expect(transicaoDaTela('tarefa/nova', 'android', true)).toBe('fade')
    expect(transicaoDaTela('compras/[id]', 'ios', true)).toBe('fade')
  })
})
