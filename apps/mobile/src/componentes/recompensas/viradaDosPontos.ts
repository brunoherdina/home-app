import { ZERA_PADRAO, inicioDoPeriodo, proximaVirada, type ZeraOsPontos } from '@casa/contracts'
import { deDia, paraDia } from '../tarefa/obrigatoria'

/**
 * O saldo que zera num dia fixo (ADR-0032), na língua da casa, em funções
 * puras para rodar em vitest. O servidor já devolve o saldo do período de
 * hoje; aqui só se diz à criança quando ele zera, e se deixa de reservar
 * troca pedida num período que já virou.
 */

const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const

/** "no domingo", "na segunda", … — cada dia com o seu artigo. */
const NO_DIA_DA_SEMANA = ['no domingo', 'na segunda', 'na terça', 'na quarta', 'na quinta', 'na sexta', 'no sábado'] as const

/** Os dias por extenso, para a escolha do adulto. 0 = domingo, como `getDay()`. */
export const DIAS_POR_EXTENSO = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'] as const

const DIA_EM_MS = 24 * 60 * 60 * 1000

/** Sem ajustes lidos (servidor antigo, rede), vale o padrão do servidor: dia 1º. */
function zeraDe(ajustes: ZeraOsPontos | undefined): ZeraOsPontos {
  return ajustes ?? ZERA_PADRAO
}

/** O primeiro dia do período de hoje, 'AAAA-MM-DD'; `null` quando nunca zera. */
export function inicioDeHoje(ajustes: ZeraOsPontos | undefined, agora: Date = new Date()): string | null {
  return inicioDoPeriodo(paraDia(agora), zeraDe(ajustes))
}

/** O dia da próxima virada, 'AAAA-MM-DD'; `null` quando nunca zera. */
export function viradaDeHoje(ajustes: ZeraOsPontos | undefined, agora: Date = new Date()): string | null {
  return proximaVirada(paraDia(agora), zeraDe(ajustes))
}

/** "1º de janeiro", "15 de março". */
export function diaDoMesPorExtenso(dia: string): string {
  const data = deDia(dia)
  const numero = data.getDate() === 1 ? '1º' : String(data.getDate())
  return `${numero} de ${MESES[data.getMonth()]}`
}

/**
 * Quando a virada chega, contada de hoje: "amanhã", "no domingo" (dentro de
 * uma semana) ou "em 1º de janeiro".
 */
export function quandoVira(virada: string, agora: Date = new Date()): string {
  const hoje = deDia(paraDia(agora))
  const dias = Math.round((deDia(virada).getTime() - hoje.getTime()) / DIA_EM_MS)
  if (dias <= 1) return 'amanhã'
  if (dias <= 6) return NO_DIA_DA_SEMANA[deDia(virada).getDay()]!
  return `em ${diaDoMesPorExtenso(virada)}`
}

/**
 * A linha da criança embaixo do saldo. Os pontos somem à meia-noite que abre
 * o dia da virada, então o último dia para trocar é a véspera. Sem pontos ou
 * sem virada, nada a dizer.
 */
export function avisoDaVirada(saldo: number, ajustes: ZeraOsPontos | undefined, agora: Date = new Date()): string | null {
  const virada = viradaDeHoje(ajustes, agora)
  if (saldo <= 0 || virada === null) return null
  const quando = quandoVira(virada, agora)
  return quando === 'amanhã' ? 'Amanhã os pontos começam do zero. Se quiser trocar, dá hoje.' : `Os pontos zeram ${quando}.`
}

/**
 * O mesmo aviso, só quando a virada está a uma semana ou menos: o cartão do
 * saldo na aba Tarefas não repete "zeram em 1º de janeiro" o mês inteiro.
 */
export function avisoPertoDaVirada(
  saldo: number,
  ajustes: ZeraOsPontos | undefined,
  agora: Date = new Date(),
): string | null {
  const virada = viradaDeHoje(ajustes, agora)
  if (virada === null || quandoVira(virada, agora).startsWith('em ')) return null
  return avisoDaVirada(saldo, ajustes, agora)
}
