import type { PedidoDeTroca, UsoDaTroca } from '@casa/contracts'

/**
 * O tempo da troca liberada na tela (ADR-0034). Quem conta de verdade é o
 * servidor; aqui só se desenha a contagem entre uma resposta e a próxima.
 *
 * A contagem parte de `segundosRestantes` e do instante em que a resposta
 * chegou, medidos pelo mesmo relógio do aparelho. Não compara a hora do
 * aparelho com `rodandoAte`: um celular com a hora errada mostraria tempo
 * errado, e a criança veria um número que o servidor não aceita.
 */

/** O que falta agora, em segundos. `null`: a troca não tem tempo. */
export function segundosQueFaltam(uso: UsoDaTroca, recebidoEm: number, agora: number): number | null {
  if (uso.segundosRestantes === null) return null
  if (!uso.rodandoAte) return uso.segundosRestantes
  const passaram = Math.max(0, Math.floor((agora - recebidoEm) / 1000))
  return Math.max(0, uso.segundosRestantes - passaram)
}

/** "4:05", "25:00", "1:02:03": a contagem regressiva. */
export function relogio(segundos: number): string {
  const total = Math.max(0, Math.floor(segundos))
  const horas = Math.floor(total / 3600)
  const minutos = Math.floor((total % 3600) / 60)
  const resto = String(total % 60).padStart(2, '0')
  if (horas === 0) return `${minutos}:${resto}`
  return `${horas}:${String(minutos).padStart(2, '0')}:${resto}`
}

/**
 * "Restam 25 min" na troca parada. Arredonda para cima: com 30 segundos ainda
 * dá para começar, e "Restam 0 min" diria que não.
 */
export function restantePorExtenso(segundos: number): string {
  if (segundos < 60) return 'Resta menos de 1 min'
  const minutos = Math.ceil(segundos / 60)
  const horas = Math.floor(minutos / 60)
  const resto = minutos % 60
  const texto = horas === 0 ? `${resto} min` : resto === 0 ? `${horas} h` : `${horas} h ${resto} min`
  return `Restam ${texto}`
}

/** Liberada e com tempo ainda (ou a sem tempo que não foi usada). */
export function paraUsar(troca: PedidoDeTroca): boolean {
  return troca.estado === 'aprovado' && !!troca.uso && !troca.uso.usada
}

/** Liberada e já usada por inteiro. */
export function usada(troca: PedidoDeTroca): boolean {
  return troca.estado === 'aprovado' && !!troca.uso?.usada
}

/** O tempo está contando agora. */
export function rodando(troca: PedidoDeTroca): boolean {
  return !!troca.uso?.rodandoAte && !troca.uso.usada
}
