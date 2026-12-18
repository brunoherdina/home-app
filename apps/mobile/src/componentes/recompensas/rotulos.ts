import type { Pedido, PedidoDeTroca } from '@casa/contracts'
import { paraDia } from '../tarefa/obrigatoria'

/** "30 min", "1 h", "1 h 30 min". */
export function minutosPorExtenso(minutos: number): string {
  const horas = Math.floor(minutos / 60)
  const resto = minutos % 60
  if (horas === 0) return `${resto} min`
  return resto === 0 ? `${horas} h` : `${horas} h ${resto} min`
}

/**
 * Como a recompensa aparece em todo lugar: "1 h de TV" quando tem tempo, só
 * "Andar de bicicleta" quando é só a permissão (ADR-0029).
 */
export function nomeDaRecompensa(titulo: string, minutos: number | null): string {
  return minutos === null ? titulo : `${minutosPorExtenso(minutos)} de ${titulo}`
}

/** As escolhas de tempo do formulário. 5 a 240 é o que o servidor aceita. */
export const OPCOES_DE_MINUTOS = [15, 30, 45, 60, 90, 120] as const

/** O chip de "sem tempo": a recompensa é só a permissão. */
export const SEM_TEMPO = 'sem'

/**
 * Os chips de tempo do formulário: "Sem tempo" e as opções de sempre. Um tempo
 * que não está na lista (salvo por outra versão do app) entra no lugar dele,
 * para a edição não trocar o valor sem a pessoa ver.
 */
export function opcoesDeTempo(atual: number | null): { valor: string; rotulo: string }[] {
  const minutos: number[] = [...OPCOES_DE_MINUTOS]
  if (atual !== null && !minutos.includes(atual)) minutos.push(atual)
  minutos.sort((a, b) => a - b)
  return [
    { valor: SEM_TEMPO, rotulo: 'Sem tempo' },
    ...minutos.map((valor) => ({ valor: String(valor), rotulo: minutosPorExtenso(valor) })),
  ]
}

/** Lê o chip escolhido: `null` é sem tempo. */
export function leTempo(valor: string): number | null {
  return valor === SEM_TEMPO ? null : Number(valor)
}

export function soTrocas(pedidos: readonly Pedido[]): PedidoDeTroca[] {
  return pedidos.filter((pedido): pedido is PedidoDeTroca => pedido.tipo === 'trocar_recompensa')
}

/**
 * O que a criança ainda pode gastar: o saldo menos o que já está reservado em
 * troca pendente. É a mesma conta que o servidor faz para aceitar o pedido.
 *
 * `desde` (ADR-0032): o primeiro dia do período de hoje, 'AAAA-MM-DD'. Troca
 * pedida antes dele vale pelo período em que foi pedida e não reserva nada do
 * saldo de agora. `null` (nunca zera) ou ausente: todas reservam.
 */
export function livreParaTrocar(saldo: number, pedidos: readonly Pedido[], desde?: string | null): number {
  const reservado = soTrocas(pedidos)
    .filter((troca) => troca.estado === 'pendente')
    .filter((troca) => !desde || paraDia(new Date(troca.criadoEm)) >= desde)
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
