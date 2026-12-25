import type { RecorrenciaDeTarefa, Tarefa } from '@casa/contracts'
import { DIAS_DE_SEMANA, diasPorExtenso, paraDia } from './obrigatoria'

/**
 * A frequência da tarefa (ADR-0041), na língua da casa, em funções puras para
 * rodar em vitest: todo dia, em alguns dias da semana ou uma vez só. No banco
 * são dois campos que já existiam, `recorrencia` e `diasDaSemana` (`null` é
 * todo dia); aqui viram uma escolha só no formulário.
 */
export type Frequencia = 'todo_dia' | 'dias' | 'unica'

type CamposDaFrequencia = {
  recorrencia: RecorrenciaDeTarefa
  diasDaSemana: number[] | null
}

/** O dia que "Alguns dias" sugere ao ser escolhido: sábado, um toque para mudar. */
const DIA_SUGERIDO = 6

/**
 * Qual das três opções está valendo. A obrigatória tem sempre os dias escritos
 * no banco, então a dela com os sete é "todo dia"; na comum, os sete marcados
 * continuam em "alguns dias", para o seletor não sumir debaixo do dedo.
 */
export function frequenciaDe(campos: CamposDaFrequencia & { obrigatoria: boolean }): Frequencia {
  if (campos.recorrencia === 'unica') return 'unica'
  if (campos.diasDaSemana === null) return 'todo_dia'
  return campos.obrigatoria && campos.diasDaSemana.length === 7 ? 'todo_dia' : 'dias'
}

/** Os campos que a escolha grava. A obrigatória guarda os dias até em "todo dia". */
export function camposDaFrequencia(nova: Frequencia, obrigatoria: boolean): CamposDaFrequencia {
  if (nova === 'unica') return { recorrencia: 'unica', diasDaSemana: null }
  if (nova === 'todo_dia') {
    return { recorrencia: 'recorrente', diasDaSemana: obrigatoria ? [1, 2, 3, 4, 5, 6, 0] : null }
  }
  return { recorrencia: 'recorrente', diasDaSemana: obrigatoria ? [...DIAS_DE_SEMANA] : [DIA_SUGERIDO] }
}

/** Os dias que ficam quando a obrigatória é desligada: todos os sete é "todo dia". */
export function diasSemObrigatoria(dias: readonly number[] | null): number[] | null {
  return dias === null || dias.length === 0 || dias.length === 7 ? null : [...dias]
}

const NOMES_DOS_DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const

/**
 * Quando a tarefa volta, contando de amanhã: "amanhã", "sábado", ou "sábado que
 * vem" se é só daqui a uma semana. `null` se não volta mais (o período da
 * obrigatória acaba antes) ou se é de uma vez só.
 */
export function quandoVolta(
  tarefa: Pick<Tarefa, 'recorrencia' | 'diasDaSemana' | 'fim'>,
  agora: Date = new Date(),
): string | null {
  if (tarefa.recorrencia === 'unica') return null
  for (let falta = 1; falta <= 7; falta++) {
    const data = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + falta)
    if (tarefa.diasDaSemana !== null && !tarefa.diasDaSemana.includes(data.getDay())) continue
    if (tarefa.fim !== null && paraDia(data) > tarefa.fim) return null
    if (falta === 1) return 'amanhã'
    const nome = NOMES_DOS_DIAS[data.getDay()]!
    return falta === 7 ? `${nome} que vem` : nome
  }
  return null
}

/** "Feita hoje. Volta sábado.", ou só "Feita hoje." se não volta mais. */
export function feitaPorExtenso(tarefa: Pick<Tarefa, 'recorrencia' | 'diasDaSemana' | 'fim'>, agora?: Date): string {
  const volta = quandoVolta(tarefa, agora)
  return volta ? `Feita hoje. Volta ${volta}.` : 'Feita hoje.'
}

/**
 * A linha dos dias no cartão da tarefa comum: "Seg, qua e sex", e fora dos dias
 * também quando ela volta. `null` na de todo dia, que não precisa dizer nada, e
 * na obrigatória, que tem a linha própria.
 */
export function linhaDosDias(
  tarefa: Pick<Tarefa, 'recorrencia' | 'diasDaSemana' | 'fim' | 'obrigatoria' | 'valeHoje'>,
  agora?: Date,
): string | null {
  if (tarefa.obrigatoria || tarefa.diasDaSemana === null || tarefa.diasDaSemana.length === 7) return null
  const dias = diasPorExtenso(tarefa.diasDaSemana)
  const texto = `${dias[0]!.toUpperCase()}${dias.slice(1)}`
  const volta = tarefa.valeHoje ? null : quandoVolta(tarefa, agora)
  // De um dia só, "volta domingo" já diz tudo.
  if (volta && tarefa.diasDaSemana.length === 1) return `Volta ${volta}`
  return volta ? `${texto} · volta ${volta}` : texto
}

/**
 * A lista do adulto com as de outro dia no fim (ADR-0041): hoje é o que importa,
 * e o resto continua à mão para adiantar ou fazer atrasada. Mantém a ordem em
 * que cada grupo veio.
 */
export function outrosDiasPorUltimo(tarefas: readonly Tarefa[]): Tarefa[] {
  return [...tarefas.filter((tarefa) => tarefa.valeHoje), ...tarefas.filter((tarefa) => !tarefa.valeHoje)]
}

/** O id da primeira tarefa de outro dia, onde a lista ganha o título "Outros dias". */
export function primeiraDeOutroDia(lista: readonly Tarefa[]): string | null {
  return lista.find((tarefa) => !tarefa.valeHoje)?.id ?? null
}
