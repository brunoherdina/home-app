import type { Pedido, Tarefa } from '@casa/contracts'
import { pedidoDeHoje } from '../crianca/listaDaCrianca'
import { separaObrigatorias } from '../tarefa/obrigatoria'
import { soTrocas } from './rotulos'

/**
 * As regras da troca de hoje (ADR-0031), em funções puras para rodar em
 * vitest: o limite de pontos por dia e as obrigatórias antes de trocar. É a
 * mesma conta que o servidor faz no pedido; a tela só avisa antes, e o
 * servidor continua sendo quem recusa.
 */
export type RegraDoDia = {
  /** Quanto ainda dá para gastar hoje; `null` sem limite. */
  restaHoje: number | null
  /** As obrigatórias de hoje que a criança ainda não fez nem avisou que fez. */
  obrigatoriasQueFaltam: Tarefa[]
}

const mesmoDia = (iso: string, agora: Date) => new Date(iso).toDateString() === agora.toDateString()

/**
 * @param tarefas a lista DA CRIANÇA (`tarefasDaCrianca`), já sem o que não vale hoje
 * @param pedidos os pedidos dela
 */
export function regraDoDia(
  limiteDiario: number | null,
  tarefas: readonly Tarefa[],
  pedidos: readonly Pedido[],
  agora: Date = new Date(),
): RegraDoDia {
  const gastoHoje = soTrocas(pedidos)
    .filter((troca) => troca.estado !== 'recusado' && mesmoDia(troca.criadoEm, agora))
    .reduce((soma, troca) => soma + troca.custo, 0)

  return {
    restaHoje: limiteDiario === null ? null : Math.max(0, limiteDiario - gastoHoje),
    obrigatoriasQueFaltam: separaObrigatorias(tarefas).obrigatorias.filter(
      (tarefa) => tarefa.hoje === 'livre' && pedidoDeHoje(pedidos, tarefa.id, agora) === undefined,
    ),
  }
}

/** O que dá para trocar hoje: o livre do saldo, sem passar do limite, e nada antes das obrigatórias. */
export function livreHoje(livre: number, regra: RegraDoDia): number {
  if (regra.obrigatoriasQueFaltam.length > 0) return 0
  return regra.restaHoje === null ? livre : Math.min(livre, regra.restaHoje)
}

export type SituacaoDaRecompensa =
  | { tipo: 'trocar' }
  | { tipo: 'depois_das_obrigatorias' }
  | { tipo: 'so_amanha' }
  | { tipo: 'faltam'; faltam: number }

/** O que o cartão da recompensa mostra no lugar do botão, na ordem da regra do servidor. */
export function situacaoDaRecompensa(custo: number, livre: number, regra: RegraDoDia): SituacaoDaRecompensa {
  if (custo > livre) return { tipo: 'faltam', faltam: custo - livre }
  if (regra.obrigatoriasQueFaltam.length > 0) return { tipo: 'depois_das_obrigatorias' }
  if (regra.restaHoje !== null && custo > regra.restaHoje) return { tipo: 'so_amanha' }
  return { tipo: 'trocar' }
}
