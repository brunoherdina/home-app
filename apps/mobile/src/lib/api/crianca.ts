import {
  criancaSchema,
  pareamentoSchema,
  type Crianca,
  type CriarCrianca,
  type Pareamento,
} from '@casa/contracts'
import { requisita } from './cliente'

/** Um adulto cadastra a criança na casa. Ela nasce sem e-mail e sem senha. */
export function criaCrianca(dados: CriarCrianca): Promise<Crianca> {
  return requisita('/api/casa/criancas', {
    method: 'POST',
    body: JSON.stringify(dados),
    valida: (dado) => criancaSchema.parse(dado),
  })
}

/**
 * O código de seis caracteres que liga o aparelho da criança à conta dela.
 * Vale 15 minutos e uma vez só; o servidor guarda só o hash.
 */
export function geraPareamento(criancaId: string): Promise<Pareamento> {
  return requisita(`/api/casa/criancas/${criancaId}/pareamentos`, {
    method: 'POST',
    body: '{}',
    valida: (dado) => pareamentoSchema.parse(dado),
  })
}

/** Desliga todos os aparelhos ligados à criança (revoga as sessões dela). */
export async function desligaAparelhos(criancaId: string): Promise<void> {
  await requisita(`/api/casa/criancas/${criancaId}/sessoes`, {
    method: 'DELETE',
    valida: () => undefined,
  })
}

/**
 * Remove a criança da casa (ADR-0023): a conta dela, os aparelhos, os pedidos e
 * as trocas. Os pontos das tarefas que ela fez ficam no total da casa, sem nome.
 * Não tem volta.
 */
export async function removeCrianca(criancaId: string): Promise<void> {
  await requisita(`/api/casa/criancas/${criancaId}`, {
    method: 'DELETE',
    valida: () => undefined,
  })
}
