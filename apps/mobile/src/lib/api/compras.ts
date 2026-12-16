import {
  detalheDaListaDeCompraSchema,
  itemDeCompraSchema,
  listaDeCompraSchema,
  listasDeCompraSchema,
  type CriarListaDeCompra,
  type DetalheDaListaDeCompra,
  type ItemDeCompra,
  type ListaDeCompra,
  type NovoItemDeCompra,
} from '@casa/contracts'
import { requisita } from './cliente'

export { chaveDasCompras, depoisDeMudarCompras } from './chaves'

/** As listas da casa, com quantos itens faltam em cada uma (ADR-0021). */
export function buscaListas(): Promise<ListaDeCompra[]> {
  return requisita('/api/compras', { valida: (dado) => listasDeCompraSchema.parse(dado) })
}

/** Uma lista com os itens: os que faltam primeiro, os comprados depois. */
export function buscaLista(id: string): Promise<DetalheDaListaDeCompra> {
  return requisita(`/api/compras/${id}`, {
    valida: (dado) => detalheDaListaDeCompraSchema.parse(dado),
  })
}

export function criaLista(dados: CriarListaDeCompra): Promise<ListaDeCompra> {
  return requisita('/api/compras', {
    method: 'POST',
    body: JSON.stringify(dados),
    valida: (dado) => listaDeCompraSchema.parse(dado),
  })
}

/** O formulário inteiro (nome e tarefa), como em `editaTarefa`. */
export function editaLista(id: string, dados: CriarListaDeCompra): Promise<ListaDeCompra> {
  return requisita(`/api/compras/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(dados),
    valida: (dado) => listaDeCompraSchema.parse(dado),
  })
}

export function apagaLista(id: string): Promise<void> {
  return requisita(`/api/compras/${id}`, { method: 'DELETE', valida: () => undefined })
}

export function adicionaItem(listaId: string, dados: NovoItemDeCompra): Promise<ItemDeCompra> {
  return requisita(`/api/compras/${listaId}/itens`, {
    method: 'POST',
    body: JSON.stringify(dados),
    valida: (dado) => itemDeCompraSchema.parse(dado),
  })
}

/** Marcar (`true`) ou devolver para a lista (`false`). A hora quem grava é o servidor. */
export function marcaComprado(
  listaId: string,
  itemId: string,
  comprado: boolean,
): Promise<ItemDeCompra> {
  return requisita(`/api/compras/${listaId}/itens/${itemId}/compra`, {
    method: comprado ? 'PUT' : 'DELETE',
    valida: (dado) => itemDeCompraSchema.parse(dado),
  })
}

export function apagaItem(listaId: string, itemId: string): Promise<void> {
  return requisita(`/api/compras/${listaId}/itens/${itemId}`, {
    method: 'DELETE',
    valida: () => undefined,
  })
}

export function limpaComprados(listaId: string): Promise<void> {
  return requisita(`/api/compras/${listaId}/comprados`, {
    method: 'DELETE',
    valida: () => undefined,
  })
}
