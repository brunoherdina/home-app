import { avisosDoAparelhoSchema, type AvisosDoAparelho } from '@casa/contracts'
import * as SecureStore from 'expo-secure-store'

/**
 * O que este aparelho escolheu receber (ADR-0043), por pessoa: quem entra
 * depois no mesmo celular não herda a escolha de ninguém. Mora aqui, e não só
 * no servidor, porque é do aparelho, e é daqui que o app liga de novo quando o
 * endereço de entrega muda. Nada disso é segredo; o secure store é o
 * armazenamento que o app já tem (ver `temaGuardado.ts`).
 */
const chave = (moradorId: string) => `casa.lembretes.${moradorId}`
const CHAVE_DO_ENDERECO = 'casa.lembretes.endereco'

/** `null` = ainda não escolheu (nem disse "agora não"). */
export async function leAvisos(moradorId: string): Promise<AvisosDoAparelho | null> {
  const texto = await SecureStore.getItemAsync(chave(moradorId))
  if (texto === null) return null
  try {
    return avisosDoAparelhoSchema.parse(JSON.parse(texto))
  } catch {
    return null
  }
}

export async function gravaAvisos(moradorId: string, avisos: AvisosDoAparelho): Promise<void> {
  await SecureStore.setItemAsync(chave(moradorId), JSON.stringify(avisos))
}

/** O endereço que está ligado no servidor agora, para desligar ao sair da conta. */
export function leEndereco(): Promise<string | null> {
  return SecureStore.getItemAsync(CHAVE_DO_ENDERECO)
}

export function gravaEndereco(token: string): Promise<void> {
  return SecureStore.setItemAsync(CHAVE_DO_ENDERECO, token)
}

export function apagaEndereco(): Promise<void> {
  return SecureStore.deleteItemAsync(CHAVE_DO_ENDERECO)
}
