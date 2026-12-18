import type { MoradorPublico, Tarefa } from '@casa/contracts'

/**
 * O filtro da aba Tarefas: a lista toda, só as Livres, ou o que está com uma
 * pessoa da casa — você ou qualquer outro morador, adulto ou criança.
 *
 * Continua sendo recorte da MESMA lista em cache (story 10): nenhum endpoint
 * novo, nenhuma conta de pontos. Diz de quem é a tarefa, nunca quanto alguém
 * fez (ADR-0010).
 */
export type Filtro = 'todas' | 'livres' | `pessoa:${string}`

export type OpcaoDeFiltro = {
  valor: Filtro
  rotulo: string
  /** Nome da cor do morador (token), para a bolinha do chip. */
  cor?: string
}

export function filtroDaPessoa(moradorId: string): Filtro {
  return `pessoa:${moradorId}`
}

/** O id do morador de um filtro por pessoa, ou null para Todas e Livres. */
export function pessoaDoFiltro(filtro: Filtro): string | null {
  return filtro.startsWith('pessoa:') ? filtro.slice('pessoa:'.length) : null
}

/**
 * Livres = só modo Aberta. Por pessoa = o que está com ela: dona no Fixo, da
 * vez no Rodízio. Aberta nunca tem responsável (CHECK de 0006), então nunca
 * aparece no filtro de alguém.
 */
export function filtraTarefas(tarefas: readonly Tarefa[], filtro: Filtro): Tarefa[] {
  if (filtro === 'livres') return tarefas.filter((tarefa) => tarefa.modo === 'aberta')
  const pessoa = pessoaDoFiltro(filtro)
  if (pessoa) return tarefas.filter((tarefa) => tarefa.responsavelId === pessoa)
  return [...tarefas]
}

/**
 * As feitas hoje descem para o fim da lista (ADR-0028): o que ainda dá para
 * fazer fica em cima, e a feita continua à vista, marcada, até amanhã. O
 * resto mantém a ordem em que veio.
 */
export function feitasPorUltimo(tarefas: readonly Tarefa[]): Tarefa[] {
  return [
    ...tarefas.filter((tarefa) => tarefa.hoje !== 'feita'),
    ...tarefas.filter((tarefa) => tarefa.hoje === 'feita'),
  ]
}

/**
 * Os chips, na ordem: Todas, Livres, Minhas, e depois os outros moradores na
 * ordem da casa. "Minhas" é você — o rótulo de sempre, para quem já usava.
 */
export function opcoesDeFiltro(
  moradores: readonly MoradorPublico[],
  euId: string,
): OpcaoDeFiltro[] {
  const eu = moradores.find((morador) => morador.id === euId)
  const outros = moradores.filter((morador) => morador.id !== euId)
  return [
    { valor: 'todas', rotulo: 'Todas' },
    { valor: 'livres', rotulo: 'Livres' },
    ...(eu ? [{ valor: filtroDaPessoa(eu.id), rotulo: 'Minhas', cor: eu.cor }] : []),
    ...outros.map((morador) => ({
      valor: filtroDaPessoa(morador.id),
      rotulo: morador.apelido,
      cor: morador.cor,
    })),
  ]
}

/**
 * Um filtro de pessoa que saiu da casa (criança removida, por exemplo) volta
 * para Todas, em vez de deixar a lista vazia sem chip escolhido.
 */
export function filtroValido(
  filtro: Filtro,
  moradores: readonly MoradorPublico[],
): Filtro {
  const pessoa = pessoaDoFiltro(filtro)
  if (!pessoa) return filtro
  return moradores.some((morador) => morador.id === pessoa) ? filtro : 'todas'
}

/** O que a lista diz quando o recorte está vazio. */
export function vazioDoFiltro(
  filtro: Filtro,
  moradores: readonly MoradorPublico[],
  euId: string,
): string {
  if (filtro === 'todas') return 'Nenhuma tarefa por aqui ainda. Toque em + para criar a primeira.'
  if (filtro === 'livres') return 'Nenhuma tarefa livre — todas têm alguém.'
  const pessoa = pessoaDoFiltro(filtro)
  if (pessoa === euId) return 'Nada com você agora.'
  const morador = moradores.find((candidato) => candidato.id === pessoa)
  return morador ? `Nada com ${morador.apelido} agora.` : 'Nada com essa pessoa agora.'
}
