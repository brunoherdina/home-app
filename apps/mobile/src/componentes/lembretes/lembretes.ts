import type { AvisosDoAparelho } from '@casa/contracts'

/** As escolhas dos lembretes na língua da casa (ADR-0043), em funções puras. */

/** Fim da tarde: a criança já voltou da escola e ainda dá tempo de fazer. */
export const HORA_SUGERIDA = 17

const HORAS = [
  { hora: 8, rotulo: 'De manhã, 8h' },
  { hora: HORA_SUGERIDA, rotulo: 'À tarde, 17h' },
  { hora: 19, rotulo: 'À noite, 19h' },
] as const

const SEM_LEMBRETE = 'sem'

export const OPCOES_DE_HORA = [
  ...HORAS.map(({ hora, rotulo }) => ({ valor: String(hora), rotulo })),
  { valor: SEM_LEMBRETE, rotulo: 'Sem lembrete' },
]

export function valorDaHora(hora: number | null): string {
  return hora === null ? SEM_LEMBRETE : String(hora)
}

export function leHora(valor: string): number | null {
  return valor === SEM_LEMBRETE ? null : Number(valor)
}

/** O que o "Quero" do convite liga. Pedido só interessa ao adulto de casa com criança. */
export function avisosSugeridos(confirmaPedidos: boolean): AvisosDoAparelho {
  return { hora: HORA_SUGERIDA, pedidos: confirmaPedidos }
}

/** "Agora não" também é uma escolha: o convite não volta. */
export const NENHUM_AVISO: AvisosDoAparelho = { hora: null, pedidos: false }

export function textoDoConvite(souCrianca: boolean, confirmaPedidos: boolean): string {
  if (souCrianca) return 'Um aviso às 17h, se tiver tarefa sua.'
  return confirmaPedidos
    ? 'Um aviso às 17h, se tiver tarefa com você, e outro quando uma criança pedir para confirmar.'
    : 'Um aviso às 17h, só nos dias em que tiver tarefa com você.'
}
