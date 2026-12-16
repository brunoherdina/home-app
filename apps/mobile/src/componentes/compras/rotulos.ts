import type { ItemDeCompra, ListaDeCompra } from '@casa/contracts'

/** "Nada a comprar", "Falta 1 item", "Faltam 3 itens". */
export function faltamPorExtenso(faltam: number): string {
  if (faltam === 0) return 'Nada a comprar'
  if (faltam === 1) return 'Falta 1 item'
  return `Faltam ${faltam} itens`
}

/** O total do atalho na aba Tarefas: somado por LISTA, nunca por pessoa. */
export function faltamNaCasa(listas: readonly Pick<ListaDeCompra, 'faltam'>[]): number {
  return listas.reduce((soma, lista) => soma + lista.faltam, 0)
}

/** "Pão · 6" quando tem quantidade; só o nome quando não tem. */
export function rotuloDoItem(item: Pick<ItemDeCompra, 'nome' | 'quantidade'>): string {
  return item.quantidade ? `${item.nome} · ${item.quantidade}` : item.nome
}

/** Separa a resposta do servidor nas duas seções da tela, mantendo a ordem dele. */
export function separaItens<T extends Pick<ItemDeCompra, 'compradoEm'>>(
  itens: readonly T[],
): { faltam: T[]; comprados: T[] } {
  return {
    faltam: itens.filter((item) => item.compradoEm === null),
    comprados: itens.filter((item) => item.compradoEm !== null),
  }
}
