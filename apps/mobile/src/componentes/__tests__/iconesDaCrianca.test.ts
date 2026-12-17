import { describe, expect, it } from 'vitest'
import {
  ICONE_PADRAO_DE_RECOMPENSA,
  ICONE_PADRAO_DE_TAREFA,
  iconeDaRecompensa,
  iconeDaTarefa,
} from '../crianca/icones'

describe('ícone grande da tarefa da criança', () => {
  it('acha a figura pela palavra, com ou sem acento e maiúscula', () => {
    expect(iconeDaTarefa('Lavar a louça')).toBe('restaurant')
    expect(iconeDaTarefa('LAVAR A LOUCA')).toBe('restaurant')
    expect(iconeDaTarefa('Arrumar a cama')).toBe('bed')
    expect(iconeDaTarefa('Levar o lixo')).toBe('trash')
    expect(iconeDaTarefa('Guardar os brinquedos')).toBe('cube')
    expect(iconeDaTarefa('Dar ração pro Totó')).toBe('paw')
    expect(iconeDaTarefa('Regar as plantas')).toBe('leaf')
    expect(iconeDaTarefa('Fazer a lição')).toBe('book')
    expect(iconeDaTarefa('Estudar 20 minutos')).toBe('book')
    expect(iconeDaTarefa('Varrer a sala')).toBe('brush')
  })

  it('só conta do começo de uma palavra: "cão" não acha "organização"', () => {
    expect(iconeDaTarefa('Organização do armário')).toBe(ICONE_PADRAO_DE_TAREFA)
    expect(iconeDaTarefa('Passear com o cão')).toBe('paw')
  })

  it('sem palavra conhecida, usa o ícone padrão', () => {
    expect(iconeDaTarefa('Ajudar o vovô')).toBe(ICONE_PADRAO_DE_TAREFA)
    expect(iconeDaTarefa('')).toBe(ICONE_PADRAO_DE_TAREFA)
  })
})

describe('ícone grande da recompensa', () => {
  it('acha a figura pela palavra', () => {
    expect(iconeDaRecompensa('Videogame')).toBe('game-controller')
    expect(iconeDaRecompensa('Ver desenho')).toBe('tv')
    expect(iconeDaRecompensa('Tablet')).toBe('phone-portrait')
    expect(iconeDaRecompensa('Andar de bicicleta')).toBe('bicycle')
    expect(iconeDaRecompensa('Sorvete no sábado')).toBe('ice-cream')
  })

  it('sem palavra conhecida, um presente', () => {
    expect(iconeDaRecompensa('Escolher o jantar')).toBe(ICONE_PADRAO_DE_RECOMPENSA)
  })
})
