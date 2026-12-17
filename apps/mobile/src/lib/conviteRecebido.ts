/**
 * O código que chegou por link (story 13b), guardado até a pessoa estar pronta
 * para usá-lo.
 *
 * Quem toca no link pode ainda não ter conta, ou estar com a sessão expirada:
 * o código espera o login ou o cadastro e só então vira a tela de entrar na
 * casa, já preenchida. Fica em memória de propósito: um convite é de um
 * momento, e um código guardado no aparelho reapareceria dias depois, já
 * vencido, numa conta que nem pediu.
 */
let pendente: string | null = null

export const conviteRecebido = {
  guarda(codigo: string) {
    pendente = codigo
  },
  le(): string | null {
    return pendente
  },
  limpa() {
    pendente = null
  },
}
