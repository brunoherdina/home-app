import type { MetaDaCasa } from '@casa/contracts'
import { pontosPorExtenso } from '../tarefa/rotulos'

/**
 * A meta da semana na língua da casa (ADR-0042), em funções puras para rodar
 * em vitest. Nada aqui sabe de pessoa: a barra é da casa inteira.
 */

/** "60" → 60. Só dígitos, até quatro; o limite de verdade é do contrato. */
export function lePontosDaMeta(texto: string): number | null {
  const limpo = texto.trim()
  return /^\d{1,4}$/.test(limpo) ? Number(limpo) : null
}

export type BarraDaMeta = {
  /** De 0 a 1. Passar da meta não passa da barra. */
  cheia: number
  chegou: boolean
  titulo: string
  recompensa: string
  linha: string
}

/** O que a barra mostra, ou `null` quando a casa não combinou meta nenhuma. */
export function barraDaMeta(dados: MetaDaCasa | undefined): BarraDaMeta | null {
  if (!dados?.meta) return null
  const { pontos, recompensa } = dados.meta
  const chegou = dados.juntos >= pontos
  return {
    cheia: Math.min(dados.juntos / pontos, 1),
    chegou,
    titulo: chegou ? 'A casa chegou lá!' : 'Meta da semana',
    recompensa: comMaiuscula(recompensa),
    linha: chegou
      ? `${pontosPorExtenso(dados.juntos)}, de todo mundo junto.`
      : `${dados.juntos} de ${pontosPorExtenso(pontos)}, de todo mundo junto.`,
  }
}

/** A pessoa escreve "pizza no sábado"; sozinha numa linha, começa maiúscula. */
function comMaiuscula(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1)
}

/**
 * A dica do número, com o que a casa de fato junta. Sem semana passada para
 * olhar, explica quanto vale uma tarefa.
 */
export function dicaDosPontos(semanaPassada: number): string {
  return semanaPassada > 0
    ? `Na semana passada a casa juntou ${pontosPorExtenso(semanaPassada)}. Um pouco mais que isso já é uma boa meta.`
    : 'Cada estrela de tarefa vale 1 ponto. Comecem com um número fácil de alcançar.'
}
