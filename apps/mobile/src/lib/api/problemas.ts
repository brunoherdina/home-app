import type { RelatoDeProblema } from '@casa/contracts'
import { requisita } from './cliente'

/**
 * "Reportar um problema". 202 vazio quando o e-mail saiu; 503 quando não deu
 * para enviar agora (a tela mostra a mensagem do servidor).
 */
export async function relataProblema(relato: RelatoDeProblema): Promise<void> {
  await requisita('/api/problemas', {
    method: 'POST',
    body: JSON.stringify(relato),
    valida: () => undefined,
  })
}
