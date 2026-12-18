/**
 * Prazo de tarefa única (ADR-0026), na língua da casa: "até amanhã às 16h".
 *
 * Tudo no relógio do aparelho — o prazo chega em ISO/UTC e vira a hora local
 * de quem lê. Sem `Intl`: o texto é curto e fixo, e assim o teste roda igual
 * no Node e no Hermes.
 */

const DIAS_DA_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const
const DIAS_CURTOS = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'] as const

const doisDigitos = (n: number) => String(n).padStart(2, '0')

/** Dias de calendário entre as duas datas, no fuso do aparelho (amanhã = 1). */
function diasEntre(de: Date, ate: Date): number {
  const inicio = new Date(de.getFullYear(), de.getMonth(), de.getDate()).getTime()
  const fim = new Date(ate.getFullYear(), ate.getMonth(), ate.getDate()).getTime()
  return Math.round((fim - inicio) / 86_400_000)
}

/** "16h", "16h30". */
export function horaPorExtenso(data: Date): string {
  const minutos = data.getMinutes()
  return minutos === 0 ? `${data.getHours()}h` : `${data.getHours()}h${doisDigitos(minutos)}`
}

/** "hoje", "amanhã", "ontem", "sexta" (até 6 dias à frente), ou "19/12". */
export function diaPorExtenso(data: Date, agora: Date): string {
  const dias = diasEntre(agora, data)
  if (dias === 0) return 'hoje'
  if (dias === 1) return 'amanhã'
  if (dias === -1) return 'ontem'
  if (dias > 1 && dias < 7) return DIAS_DA_SEMANA[data.getDay()]!
  return `${doisDigitos(data.getDate())}/${doisDigitos(data.getMonth() + 1)}`
}

/** "amanhã às 16h". */
export function quandoPorExtenso(data: Date, agora: Date): string {
  return `${diaPorExtenso(data, agora)} às ${horaPorExtenso(data)}`
}

/** O botão de data no formulário: "sex., 19/12". */
export function dataCurta(data: Date): string {
  return `${DIAS_CURTOS[data.getDay()]}, ${doisDigitos(data.getDate())}/${doisDigitos(data.getMonth() + 1)}`
}

export type SituacaoDoPrazo = { texto: string; passou: boolean }

/**
 * A linha do cartão. Passar do prazo não muda nada no servidor — o cartão só
 * diz que passou, para quem olha decidir o que fazer.
 */
export function situacaoDoPrazo(prazoIso: string, agora: Date): SituacaoDoPrazo {
  const prazo = new Date(prazoIso)
  const quando = quandoPorExtenso(prazo, agora)
  return prazo.getTime() < agora.getTime()
    ? { texto: `Passou do prazo (era ${quando})`, passou: true }
    : { texto: `Até ${quando}`, passou: false }
}

/** O prazo que o formulário sugere ao ligar a chave: amanhã às 18h. */
export function prazoSugerido(agora: Date): Date {
  return new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1, 18, 0, 0, 0)
}

/** Troca só o dia, mantendo a hora (o seletor de data devolve meia-noite ou a hora de agora). */
export function comDia(base: Date, dia: Date): Date {
  return new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), base.getHours(), base.getMinutes(), 0, 0)
}

/** Troca só a hora, mantendo o dia. */
export function comHora(base: Date, hora: Date): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), hora.getHours(), hora.getMinutes(), 0, 0)
}
