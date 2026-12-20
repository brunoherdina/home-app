import {
  ajustesDaCriancaSchema,
  listaDeRecompensasSchema,
  pedidoDeTrocaSchema,
  recompensaSchema,
  saldoSchema,
  type AjustesDaCrianca,
  type CriarRecompensa,
  type EditarRecompensa,
  type PedidoDeTroca,
  type Recompensa,
  type Saldo,
} from '@casa/contracts'
import { requisita } from './cliente'

export { chaveDasRecompensas, chaveDosAjustes, chaveDoSaldo, depoisDeMudarRecompensas } from './chaves'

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

/**
 * Um adulto pede a troca em nome da criança, da tela "Ver como" (ADR-0033):
 * nasce o mesmo pedido pendente, e um adulto libera em "Para confirmar".
 */
export function pedeTrocaPelaCrianca(criancaId: string, recompensaId: string): Promise<PedidoDeTroca> {
  return requisita(`/api/casa/criancas/${criancaId}/recompensas/${recompensaId}/trocas`, {
    method: 'POST',
    body: '{}',
    valida: (dado) => pedidoDeTrocaSchema.parse(dado),
  })
}

/**
 * Começar a usar o tempo de uma troca liberada (ADR-0034). Na troca sem tempo,
 * é o "Usei". A criança, nas dela; o adulto, em qualquer troca da casa.
 */
export function comecaUsoDaTroca(trocaId: string): Promise<PedidoDeTroca> {
  return requisita(`/api/trocas/${trocaId}/usos`, {
    method: 'POST',
    body: '{}',
    valida: (dado) => pedidoDeTrocaSchema.parse(dado),
  })
}

/** Pausar: o que sobrar fica para depois. */
export function pausaUsoDaTroca(trocaId: string): Promise<PedidoDeTroca> {
  return requisita(`/api/trocas/${trocaId}/pausa`, {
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

/** Os ajustes da própria criança (ADR-0031): o limite de pontos por dia. */
export function buscaMeusAjustes(): Promise<AjustesDaCrianca> {
  return requisita('/api/eu/ajustes', { valida: (dado) => ajustesDaCriancaSchema.parse(dado) })
}

/** Os ajustes de UMA criança, lidos por um adulto da casa. */
export function buscaAjustesDaCrianca(criancaId: string): Promise<AjustesDaCrianca> {
  return requisita(`/api/casa/criancas/${criancaId}/ajustes`, {
    valida: (dado) => ajustesDaCriancaSchema.parse(dado),
  })
}

/** Um adulto grava os ajustes inteiros de uma criança. */
export function gravaAjustesDaCrianca(criancaId: string, dados: AjustesDaCrianca): Promise<AjustesDaCrianca> {
  return requisita(`/api/casa/criancas/${criancaId}/ajustes`, {
    method: 'PUT',
    body: JSON.stringify(dados),
    valida: (dado) => ajustesDaCriancaSchema.parse(dado),
  })
}
