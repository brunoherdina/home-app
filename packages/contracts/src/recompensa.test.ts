import { describe, expect, it } from 'vitest'
import { pedidoSchema } from './pedido'
import { criarRecompensaSchema, editarRecompensaSchema, saldoSchema } from './recompensa'

const id = '00000000-0000-4000-8000-000000000001'

describe('recompensa', () => {
  it('apara o título e aceita os limites', () => {
    expect(criarRecompensaSchema.parse({ titulo: ' Videogame ', minutos: 30, custo: 10 })).toEqual({
      titulo: 'Videogame',
      minutos: 30,
      custo: 10,
    })
  })

  it('reprova título vazio, tempo e custo fora da faixa', () => {
    expect(criarRecompensaSchema.safeParse({ titulo: ' ', minutos: 30, custo: 10 }).success).toBe(false)
    expect(criarRecompensaSchema.safeParse({ titulo: 'TV', minutos: 4, custo: 10 }).success).toBe(false)
    expect(criarRecompensaSchema.safeParse({ titulo: 'TV', minutos: 241, custo: 10 }).success).toBe(false)
    expect(criarRecompensaSchema.safeParse({ titulo: 'TV', minutos: 30, custo: 0 }).success).toBe(false)
    expect(criarRecompensaSchema.safeParse({ titulo: 'TV', minutos: 30, custo: 1.5 }).success).toBe(false)
  })

  it('edição precisa de pelo menos um campo', () => {
    expect(editarRecompensaSchema.safeParse({}).success).toBe(false)
    expect(editarRecompensaSchema.parse({ ativa: false })).toEqual({ ativa: false })
  })

  it('tempo é opcional: sem ele (ou nulo) é só a permissão', () => {
    expect(criarRecompensaSchema.parse({ titulo: 'Andar de bicicleta', custo: 3 })).toEqual({
      titulo: 'Andar de bicicleta',
      minutos: null,
      custo: 3,
    })
    expect(criarRecompensaSchema.parse({ titulo: 'Bicicleta', minutos: null, custo: 3 }).minutos).toBeNull()
    expect(editarRecompensaSchema.parse({ minutos: null })).toEqual({ minutos: null })
    expect(editarRecompensaSchema.safeParse({ minutos: 4 }).success).toBe(false)
  })
})

describe('saldo', () => {
  it('só o saldo, sem nenhum campo a mais (§2.1)', () => {
    expect(saldoSchema.parse({ saldo: 7 })).toEqual({ saldo: 7 })
    expect(saldoSchema.safeParse({ saldo: 7, criancaId: id }).success).toBe(false)
    expect(saldoSchema.safeParse({ saldo: -1 }).success).toBe(false)
  })
})

describe('pedido', () => {
  const base = { id, criancaId: id, estado: 'pendente', criadoEm: '2026-12-16T12:00:00.000Z', decididoEm: null }

  it('concluir tarefa leva a tarefa', () => {
    expect(pedidoSchema.parse({ ...base, tipo: 'concluir_tarefa', tarefaId: id }).tipo).toBe('concluir_tarefa')
    expect(pedidoSchema.safeParse({ ...base, tipo: 'concluir_tarefa' }).success).toBe(false)
  })

  it('troca leva recompensa, título, custo e minutos', () => {
    const troca = pedidoSchema.parse({
      ...base,
      tipo: 'trocar_recompensa',
      recompensaId: id,
      titulo: 'Videogame',
      custo: 10,
      minutos: 30,
    })
    expect(troca.tipo === 'trocar_recompensa' && troca.custo).toBe(10)
    expect(pedidoSchema.safeParse({ ...base, tipo: 'trocar_recompensa', recompensaId: id }).success).toBe(false)
  })

  it('troca de recompensa sem tempo leva minutos nulos', () => {
    const troca = pedidoSchema.parse({
      ...base,
      tipo: 'trocar_recompensa',
      recompensaId: id,
      titulo: 'Bicicleta',
      custo: 3,
      minutos: null,
    })
    expect(troca.tipo === 'trocar_recompensa' && troca.minutos).toBeNull()
  })
})
