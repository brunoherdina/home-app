import { estadoDoEmailSchema, type ConfirmacaoDeEmail, type EstadoDoEmail } from '@casa/contracts'
import { requisita } from './cliente'

export { chaveDoEmail } from './chaves'

/**
 * Confirmar o e-mail da conta (ADR-0025). Nada no app depende disso ainda:
 * quem não confirma segue usando tudo. Conta de criança não tem e-mail e
 * recebe `{ email: null, verificado: false }`.
 */
export function buscaEstadoDoEmail(): Promise<EstadoDoEmail> {
  return requisita('/api/conta/email', { valida: (dado) => estadoDoEmailSchema.parse(dado) })
}

/** "Reenviar código". 202 vazio; 429 ESPERE_UM_MINUTO se o último saiu agora há pouco. */
export async function pedeCodigoDeConfirmacao(): Promise<void> {
  await requisita('/api/conta/email/codigo', {
    method: 'POST',
    body: '{}',
    valida: () => undefined,
  })
}

/** Confere o código. Errado ou vencido → `ErroDaApi` com `CODIGO_INVALIDO`. */
export function confirmaEmail(dados: ConfirmacaoDeEmail): Promise<EstadoDoEmail> {
  return requisita('/api/conta/email/confirmacao', {
    method: 'POST',
    body: JSON.stringify(dados),
    valida: (dado) => estadoDoEmailSchema.parse(dado),
  })
}
