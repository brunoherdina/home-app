import { listaDePedidosSchema, pedidoSchema, type EstadoDePedido, type Pedido } from '@casa/contracts'
import { requisita } from './cliente'

export { chaveDosPedidos } from './chaves'

/**
 * Os pedidos da casa que a pessoa pode ver: o adulto vê os de todas as
 * crianças, a criança vê só os dela (a regra é do banco, ADR-0019).
 */
export function buscaPedidos(estado?: EstadoDePedido): Promise<Pedido[]> {
  const filtro = estado ? `?estado=${estado}` : ''
  return requisita(`/api/pedidos${filtro}`, { valida: (dado) => listaDePedidosSchema.parse(dado) })
}

export function aprovaPedido(id: string): Promise<Pedido> {
  return requisita(`/api/pedidos/${id}/aprovacao`, {
    method: 'POST',
    body: '{}',
    valida: (dado) => pedidoSchema.parse(dado),
  })
}

export function recusaPedido(id: string): Promise<Pedido> {
  return requisita(`/api/pedidos/${id}/recusa`, {
    method: 'POST',
    body: '{}',
    valida: (dado) => pedidoSchema.parse(dado),
  })
}
