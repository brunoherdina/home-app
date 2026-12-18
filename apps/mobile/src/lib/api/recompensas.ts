import {
  listaDeRecompensasSchema,
  pedidoDeTrocaSchema,
  recompensaSchema,
  saldoSchema,
  type CriarRecompensa,
  type EditarRecompensa,
  type PedidoDeTroca,
  type Recompensa,
  type Saldo,
} from '@casa/contracts'
import { requisita } from './cliente'

export { chaveDasRecompensas, chaveDoSaldo, depoisDeMudarRecompensas } from './chaves'

/** As recompensas da casa (ADR-0022): a criança recebe só as ativas. */
export function buscaRecompensas(): Promise<Recompensa[]> {
  return requisita('/api/recompensas', { valida: (dado) => listaDeRecompensasSchema.parse(dado) })
}

export function criaRecompensa(dados: CriarRecompensa): Promise<Recompensa> {
  return requisita('/api/recompensas', {
    method: 'POST',
    body: JSON.stringify(dados),
    valida: (dado) => recompensaSchema.parse(dado),
  })
}

export function editaRecompensa(id: string, dados: EditarRecompensa): Promise<Recompensa> {
  return requisita(`/api/recompensas/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(dados),
    valida: (dado) => recompensaSchema.parse(dado),
  })
}

/**
 * Remove a recompensa das listas (ADR-0029). 204 sem corpo, como o DELETE de
 * tarefa. Trocas já pedidas ficam como estão.
 */
export async function removeRecompensa(id: string): Promise<void> {
  await requisita(`/api/recompensas/${id}`, { method: 'DELETE', valida: () => undefined })
}

/** A criança pede a troca; nasce um pedido para um adulto liberar. */
export function pedeTroca(recompensaId: string): Promise<PedidoDeTroca> {
  return requisita(`/api/recompensas/${recompensaId}/trocas`, {
    method: 'POST',
    body: '{}',
    valida: (dado) => pedidoDeTrocaSchema.parse(dado),
  })
}

/** O saldo da própria criança. */
export function buscaMeuSaldo(): Promise<Saldo> {
  return requisita('/api/eu/saldo', { valida: (dado) => saldoSchema.parse(dado) })
}

/** O saldo de UMA criança, lido por um adulto da casa. */
export function buscaSaldoDaCrianca(criancaId: string): Promise<Saldo> {
  return requisita(`/api/casa/criancas/${criancaId}/saldo`, { valida: (dado) => saldoSchema.parse(dado) })
}
