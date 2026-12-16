import type { Pedido, PedidoDeTroca } from '@casa/contracts'

/** "30 min", "1 h", "1 h 30 min". */
export function minutosPorExtenso(minutos: number): string {
  const horas = Math.floor(minutos / 60)
  const resto = minutos % 60
  if (horas === 0) return `${resto} min`
  return resto === 0 ? `${horas} h` : `${horas} h ${resto} min`
}

/** As escolhas de tempo do formulário. 5 a 240 é o que o servidor aceita. */
export const OPCOES_DE_MINUTOS = [15, 30, 45, 60, 90, 120] as const

export function soTrocas(pedidos: readonly Pedido[]): PedidoDeTroca[] {
  return pedidos.filter((pedido): pedido is PedidoDeTroca => pedido.tipo === 'trocar_recompensa')
}

/**
 * O que a criança ainda pode gastar: o saldo menos o que já está reservado em
 * troca pendente. É a mesma conta que o servidor faz para aceitar o pedido.
 */
export function livreParaTrocar(saldo: number, pedidos: readonly Pedido[]): number {
  const reservado = soTrocas(pedidos)
    .filter((troca) => troca.estado === 'pendente')
    .reduce((soma, troca) => soma + troca.custo, 0)
  return Math.max(0, saldo - reservado)
}

/**
 * Lê o custo digitado: só inteiro, sem sinal. `null` quando não é número —
 * o formulário diz o que está errado em vez de mandar lixo.
 */
export function leCusto(texto: string): number | null {
  const limpo = texto.trim()
  if (!/^\d{1,3}$/.test(limpo)) return null
  return Number(limpo)
}
