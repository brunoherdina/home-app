import type { GuardarAparelho } from '@casa/contracts'
import { requisita } from './cliente'

/** Liga ou ajusta os avisos deste celular (ADR-0043). 204 sem corpo. */
export async function guardaAparelho(dados: GuardarAparelho): Promise<void> {
  await requisita('/api/eu/aparelho', { method: 'PUT', body: JSON.stringify(dados), valida: () => undefined })
}

/** Este celular não recebe mais nada. */
export async function esqueceAparelho(token: string): Promise<void> {
  await requisita('/api/eu/aparelho', {
    method: 'DELETE',
    body: JSON.stringify({ token }),
    valida: () => undefined,
  })
}
