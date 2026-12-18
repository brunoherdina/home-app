import { pontosDaTarefa, type Pedido, type Recompensa, type Tarefa } from '@casa/contracts'

/**
 * O que a tela da criança mostra, em funções puras: a mesma conta serve o
 * aparelho dela (aba Tarefas) e o "Ver como" do adulto, e roda em vitest.
 */

/**
 * As tarefas da criança (C3): só o que ela pode pedir, que é a Aberta e o que
 * está com ela. O resto o banco recusaria, e um cartão sem botão só faria ela
 * perguntar por quê. A obrigatória fora dos dias ou do período dela também
 * fica de fora (ADR-0030): hoje não é dia dela.
 */
export function tarefasDaCrianca(tarefas: readonly Tarefa[], criancaId: string): Tarefa[] {
  return tarefas.filter(
    (tarefa) => tarefa.valeHoje && (tarefa.modo === 'aberta' || tarefa.responsavelId === criancaId),
  )
}

/** Os pedidos de UMA criança. No aparelho dela o banco já recorta; no do adulto, não. */
export function pedidosDaCrianca(pedidos: readonly Pedido[], criancaId: string): Pedido[] {
  return pedidos.filter((pedido) => pedido.criancaId === criancaId)
}

/**
 * O pedido que a criança fez HOJE para esta tarefa e ainda espera um adulto.
 * O servidor aceita um por tarefa por dia (ADR-0019); o de ontem não segura o
 * botão de hoje.
 */
export function pedidoDeHoje(
  pedidos: readonly Pedido[],
  tarefaId: string,
  agora: Date = new Date(),
): Pedido | undefined {
  const hoje = agora.toDateString()
  return pedidos.find(
    (pedido) =>
      pedido.tipo === 'concluir_tarefa' &&
      pedido.tarefaId === tarefaId &&
      new Date(pedido.criadoEm).toDateString() === hoje,
  )
}

/**
 * Quanto a criança ainda pode ganhar hoje: a soma das tarefas da lista dela
 * que ainda estão livres hoje (nem feitas, nem esperando um adulto — ADR-0028)
 * e que ela ainda não pediu. É uma promessa de "dá", não de "vai": numa
 * Aberta, outra pessoa pode fazer antes.
 */
export function pontosParaGanharHoje(
  tarefas: readonly Tarefa[],
  pedidos: readonly Pedido[],
  agora: Date = new Date(),
): number {
  return tarefas
    .filter((tarefa) => tarefa.hoje === 'livre' && pedidoDeHoje(pedidos, tarefa.id, agora) === undefined)
    .reduce((soma, tarefa) => soma + pontosDaTarefa(tarefa), 0)
}

export type AlcanceDaRecompensa =
  | { tipo: 'ja_da' }
  | { tipo: 'da_hoje'; falta: number }
  | { tipo: 'falta'; falta: number }

/**
 * Onde cada recompensa está para a criança: já dá para trocar, dá hoje se ela
 * fizer as tarefas, ou ainda falta mais do que o dia rende.
 */
export function alcanceDaRecompensa(custo: number, livre: number, paraGanharHoje: number): AlcanceDaRecompensa {
  const falta = custo - livre
  if (falta <= 0) return { tipo: 'ja_da' }
  if (falta <= paraGanharHoje) return { tipo: 'da_hoje', falta }
  return { tipo: 'falta', falta }
}

/** As recompensas que a criança vê: só as ativas, da mais barata para a mais cara. */
export function recompensasDaCrianca(recompensas: readonly Recompensa[]): Recompensa[] {
  return recompensas.filter((recompensa) => recompensa.ativa).sort((a, b) => a.custo - b.custo)
}
