import type { QueryClient } from '@tanstack/react-query'

/**
 * Chaves do cache do TanStack Query (ADR-0006) — num módulo sem `expo-*`, para
 * a regra de invalidação rodar em vitest, em Node.
 *
 * Cada recurso tem UMA chave, e a tela e o boot leem a mesma entrada.
 */
export const chaveDaCasa = ['casa'] as const
export const chaveDasTarefas = ['tarefas'] as const
export const chaveDosPontos = ['pontos'] as const
export const chaveDosPedidos = ['pedidos'] as const
/** As listas de compras; o detalhe de uma lista é `[...chaveDasCompras, id]`. */
export const chaveDasCompras = ['compras'] as const
/** As recompensas da casa (ADR-0022). */
export const chaveDasRecompensas = ['recompensas'] as const
/**
 * Saldo de pontos de UMA criança: `[...chaveDoSaldo, 'eu']` no aparelho dela,
 * `[...chaveDoSaldo, criancaId]` no do adulto. Nunca uma lista.
 */
export const chaveDoSaldo = ['saldo'] as const
/**
 * Os ajustes de UMA criança (ADR-0031): `[...chaveDosAjustes, 'eu']` no
 * aparelho dela, `[...chaveDosAjustes, criancaId]` no do adulto.
 */
export const chaveDosAjustes = ['ajustes'] as const
/**
 * A MINHA marca numa tarefa (ADR-0035): `[...chaveDaPreferencia, tarefaId]`.
 * É só de quem marcou; não existe entrada com a marca de outra pessoa.
 */
export const chaveDaPreferencia = ['preferencia'] as const
/** Todas as MINHAS marcas (fatia 3), ao lado das de cada tarefa. */
export const chaveDasMinhasPreferencias = [...chaveDaPreferencia, 'minhas'] as const
/**
 * Se outros veem as marcas de curto e detesto (ADR-0037):
 * `[...chaveDoCompartilhamento, 'eu']` para a minha, `[..., criancaId]` para a
 * de uma criança (no aparelho do adulto).
 */
export const chaveDoCompartilhamento = ['compartilhamento'] as const
/** O bônus da tarefa detestada como ajuste da casa (ADR-0038). */
export const chaveDoBonus = ['casa', 'bonus'] as const
/** O registro das mudanças do bônus e a proposta que espera (só adulto). */
export const chaveDasMudancasDoBonus = [...chaveDoBonus, 'mudancas'] as const
/**
 * A meta da semana (ADR-0042). Embaixo de `casa` de propósito: tudo o que
 * mexe em pontos já invalida `casa`, e a barra enche junto.
 */
export const chaveDaMeta = ['casa', 'meta'] as const
/** O e-mail da própria conta e se já foi confirmado (ADR-0025). */
export const chaveDoEmail = ['conta', 'email'] as const

/**
 * O que fica velho quando uma tarefa muda — e é a MESMA resposta para criar,
 * editar, apagar e concluir, de propósito:
 *
 * - `tarefas`: a lista, óbvio — inclusive o responsável que o rodízio passou
 *   adiante numa conclusão;
 * - `casa`: `GET /api/casa` também carrega as tarefas (é o contrato da Fase 0),
 *   e deixá-la velha mostraria tarefa apagada em quem lê por ela;
 * - `pontos`: concluir soma, e apagar também mexe — as conclusões da tarefa
 *   saem por cascade (migration 0007), e o total da casa encolhe junto;
 * - `compras`: a lista ligada a uma tarefa apagada perde a ligação (0013), e
 *   a tela da lista não pode continuar oferecendo concluir uma tarefa que sumiu;
 * - `saldo`: confirmar o pedido de uma criança soma no saldo dela, e liberar
 *   uma troca (que passa pelo mesmo "Para confirmar") desconta.
 *
 * Uma regra só, e não uma por mutação: quatro listas quase iguais são onde a
 * próxima mutação esquece uma chave e a tela passa a mentir até o staleTime.
 */
export function depoisDeMudarTarefas(cache: QueryClient): Promise<void> {
  return Promise.all([
    cache.invalidateQueries({ queryKey: chaveDasTarefas }),
    cache.invalidateQueries({ queryKey: chaveDaCasa }),
    cache.invalidateQueries({ queryKey: chaveDosPontos }),
    cache.invalidateQueries({ queryKey: chaveDosPedidos }),
    cache.invalidateQueries({ queryKey: chaveDasCompras }),
    cache.invalidateQueries({ queryKey: chaveDoSaldo }),
  ]).then(() => undefined)
}

/**
 * Depois de mexer numa recompensa ou pedir uma troca: as recompensas, os
 * pedidos (a troca nasce pendente) e o saldo. Tarefas e pontos da casa não
 * mudam — gastar não tira nada do que foi feito.
 */
export function depoisDeMudarRecompensas(cache: QueryClient): Promise<void> {
  return Promise.all([
    cache.invalidateQueries({ queryKey: chaveDasRecompensas }),
    cache.invalidateQueries({ queryKey: chaveDosPedidos }),
    cache.invalidateQueries({ queryKey: chaveDoSaldo }),
  ]).then(() => undefined)
}

/**
 * Depois de mexer numa lista ou num item: a chave é prefixo, então leva junto
 * a lista de listas (o "faltam N" do atalho) e o detalhe de cada uma.
 */
export function depoisDeMudarCompras(cache: QueryClient): Promise<void> {
  return cache.invalidateQueries({ queryKey: chaveDasCompras })
}
