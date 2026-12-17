import * as SecureStore from 'expo-secure-store'
import type { Visto } from './celebracao'

/**
 * Onde o aparelho da criança lembra o que ela já comemorou (C3). Uma chave por
 * criança: no mesmo aparelho, outra criança pareada depois não herda a festa
 * de ninguém.
 *
 * Não é segredo; o secure store entra só porque já é a dependência que o app
 * tem para guardar coisa no aparelho. Falhar aqui nunca pode estragar a tela:
 * leitura que falha devolve `undefined` ("não sei"), e quem chama pula a festa
 * em vez de tratar como primeira vez e regravar o ponto de partida.
 */
function chave(criancaId: string): string {
  return `casa.celebracao.${criancaId}`
}

function ehVisto(dado: unknown): dado is Visto {
  if (typeof dado !== 'object' || dado === null) return false
  const visto = dado as Record<string, unknown>
  return (
    typeof visto.suaParte === 'number' &&
    (visto.ultimaTroca === null || typeof visto.ultimaTroca === 'string')
  )
}

/** `null` = nunca comemorou neste aparelho; `undefined` = não deu para ler. */
export async function leVisto(criancaId: string): Promise<Visto | null | undefined> {
  try {
    const texto = await SecureStore.getItemAsync(chave(criancaId))
    if (texto === null) return null
    const dado: unknown = JSON.parse(texto)
    return ehVisto(dado) ? dado : null
  } catch {
    return undefined
  }
}

export async function gravaVisto(criancaId: string, visto: Visto): Promise<void> {
  try {
    await SecureStore.setItemAsync(chave(criancaId), JSON.stringify(visto))
  } catch {
    // Sem gravar, a mesma festa pode voltar uma vez. Melhor que travar a tela.
  }
}
