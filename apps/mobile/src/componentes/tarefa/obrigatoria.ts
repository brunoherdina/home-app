import type { Tarefa } from '@casa/contracts'

/**
 * Tarefa obrigatória da criança (ADR-0030), na língua da casa, em funções
 * puras para rodar em vitest. O servidor diz se ela vale hoje (`valeHoje`, no
 * relógio da casa); aqui só se escreve e se separa.
 */

/** 0 = domingo a 6 = sábado, o `getDay()` do JavaScript e o `dow` do Postgres. */
export const DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const
const DIAS_EM_MINUSCULA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const

/** A ordem do calendário da casa: segunda primeiro, domingo no fim. */
export const ORDEM_DA_SEMANA = [1, 2, 3, 4, 5, 6, 0] as const

/** Os dias que a obrigatória ganha quando é ligada: de segunda a sexta, o mais comum. */
export const DIAS_DE_SEMANA = [1, 2, 3, 4, 5] as const

const doisDigitos = (n: number) => String(n).padStart(2, '0')

/** Os dias na ordem de segunda a domingo, sem repetir. */
export function ordenaDias(dias: readonly number[]): number[] {
  return ORDEM_DA_SEMANA.filter((dia) => dias.includes(dia))
}

/** Liga ou desliga um dia, mantendo a ordem da semana. */
export function alternaDia(dias: readonly number[], dia: number): number[] {
  return dias.includes(dia) ? ordenaDias(dias.filter((d) => d !== dia)) : ordenaDias([...dias, dia])
}

/**
 * "todo dia", "seg a sex", "fim de semana", ou a lista: "seg, qua e sex".
 * Uma sequência de três dias ou mais vira intervalo ("ter a qui").
 */
export function diasPorExtenso(dias: readonly number[]): string {
  const ordem = ordenaDias(dias)
  if (ordem.length === 7) return 'todo dia'
  if (ordem.length === 0) return 'nenhum dia'
  if (ordem.length === 2 && ordem[0] === 6 && ordem[1] === 0) return 'fim de semana'

  const posicoes = ordem.map((dia) => ORDEM_DA_SEMANA.indexOf(dia as (typeof ORDEM_DA_SEMANA)[number]))
  const seguidos = posicoes.every((posicao, i) => i === 0 || posicao === posicoes[i - 1]! + 1)
  const nomes = ordem.map((dia) => DIAS_EM_MINUSCULA[dia]!)
  if (seguidos && ordem.length >= 3) return `${nomes[0]} a ${nomes[nomes.length - 1]}`
  if (nomes.length === 1) return nomes[0]!
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
}

/** "2027-02-01" → "01/02". A data é do relógio da casa e não passa por fuso. */
function diaEMes(data: string): string {
  const [, mes, dia] = data.split('-')
  return `${dia}/${mes}`
}

/** "de 01/02 a 30/06", "a partir de 01/02", "até 30/06", ou nada sem período. */
export function periodoPorExtenso(inicio: string | null, fim: string | null): string | null {
  if (inicio && fim) return inicio === fim ? `só em ${diaEMes(inicio)}` : `de ${diaEMes(inicio)} a ${diaEMes(fim)}`
  if (inicio) return `a partir de ${diaEMes(inicio)}`
  if (fim) return `até ${diaEMes(fim)}`
  return null
}

/** A linha do cartão: "Combinado · seg a sex · até 30/06". */
export function resumoDaObrigatoria(tarefa: Pick<Tarefa, 'diasDaSemana' | 'inicio' | 'fim'>): string {
  const partes = ['Combinado', diasPorExtenso(tarefa.diasDaSemana ?? [])]
  const periodo = periodoPorExtenso(tarefa.inicio, tarefa.fim)
  if (periodo) partes.push(periodo)
  return partes.join(' · ')
}

/** A data do aparelho como dia da casa: `Date` → "2027-02-01". */
export function paraDia(data: Date): string {
  return `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}`
}

/** "2027-02-01" → `Date` à meia-noite do aparelho, para o seletor de data. */
export function deDia(dia: string): Date {
  const [ano, mes, d] = dia.split('-').map(Number)
  return new Date(ano!, mes! - 1, d!)
}

export type ListaDoDia = {
  /** As obrigatórias de hoje: o combinado do dia. */
  obrigatorias: Tarefa[]
  /** O resto: o "mais pontos", que a criança escolhe fazer ou não. */
  opcionais: Tarefa[]
}

/**
 * Separa a lista da criança em obrigatórias de hoje e opcionais. A tarefa que
 * não vale hoje (fora dos dias ou do período) não entra em nenhuma das duas:
 * hoje não é dia dela.
 */
export function separaObrigatorias(tarefas: readonly Tarefa[]): ListaDoDia {
  return {
    obrigatorias: tarefas.filter((tarefa) => tarefa.obrigatoria && tarefa.valeHoje),
    opcionais: tarefas.filter((tarefa) => !tarefa.obrigatoria && tarefa.valeHoje),
  }
}

/** Quantas obrigatórias de hoje já estão feitas: "1 de 3". */
export function progressoDasObrigatorias(obrigatorias: readonly Tarefa[]): { feitas: number; total: number } {
  return {
    feitas: obrigatorias.filter((tarefa) => tarefa.hoje === 'feita').length,
    total: obrigatorias.length,
  }
}
