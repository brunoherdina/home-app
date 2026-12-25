import type { AvisosDoAparelho } from '@casa/contracts'
import Constants from 'expo-constants'
import { Platform } from 'react-native'
import { esqueceAparelho, guardaAparelho } from './api/lembretes'
import { apagaEndereco, gravaAvisos, gravaEndereco, leAvisos, leEndereco } from './lembretesGuardados'

/**
 * O lado do aparelho dos lembretes (ADR-0043): pedir a permissão, pegar o
 * endereço de entrega e contar ao servidor.
 *
 * O módulo nativo é carregado só na hora de usar. No Expo Go do Android ele
 * dá erro ao ser chamado, e um import no topo levaria o app inteiro junto.
 */

/**
 * Este build sabe receber avisos? Por enquanto só o Android com o Firebase
 * configurado (`app.config.ts`). No iPhone falta a chave da Apple.
 */
export const temLembretes = Platform.OS === 'android' && Constants.expoConfig?.extra?.lembretes === true

/** O celular disse não ao app. Só a pessoa muda isso, nos ajustes do sistema. */
export class SemPermissaoError extends Error {
  constructor() {
    super('O celular não deixou o app avisar. Dá para liberar nos ajustes do celular.')
  }
}

/** `pergunta: false` só confere: abrir o app nunca faz surgir a janela de permissão. */
async function pegaEndereco(pergunta: boolean): Promise<string> {
  const Notifications = await import('expo-notifications')

  // Os canais vêm antes da permissão: sem canal, o Android 13 nem pergunta.
  // Cada um aparece com este nome nos ajustes do celular.
  await Notifications.setNotificationChannelAsync('lembretes', {
    name: 'Lembrete do dia',
    importance: Notifications.AndroidImportance.DEFAULT,
  })
  await Notifications.setNotificationChannelAsync('pedidos', {
    name: 'Pedidos para confirmar',
    importance: Notifications.AndroidImportance.DEFAULT,
  })

  let permissao = await Notifications.getPermissionsAsync()
  if (!permissao.granted && pergunta) permissao = await Notifications.requestPermissionsAsync()
  if (!permissao.granted) throw new SemPermissaoError()

  const projectId: unknown = Constants.expoConfig?.extra?.eas?.projectId
  if (typeof projectId !== 'string') throw new Error('sem o id do projeto no Expo')
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data
}

/** Muda o que este aparelho recebe. Guarda só o que o servidor aceitou. */
export async function mudaAvisos(moradorId: string, avisos: AvisosDoAparelho): Promise<AvisosDoAparelho> {
  if (avisos.hora === null && !avisos.pedidos) {
    await desligaEsteAparelho()
  } else {
    const token = await pegaEndereco(true)
    await guardaAparelho({ ...avisos, token })
    await gravaEndereco(token)
  }
  await gravaAvisos(moradorId, avisos)
  return avisos
}

/**
 * Uma vez por abertura do app: o endereço de entrega pode ter mudado, e o
 * servidor pode ter esquecido este celular. Falhar aqui não aparece para
 * ninguém: a próxima abertura tenta de novo.
 */
export async function renovaAvisos(moradorId: string): Promise<void> {
  try {
    const avisos = await leAvisos(moradorId)
    if (!avisos || (avisos.hora === null && !avisos.pedidos)) return
    const token = await pegaEndereco(false)
    await guardaAparelho({ ...avisos, token })
    await gravaEndereco(token)
  } catch (erro) {
    console.warn('[lembretes] não deu para renovar', erro)
  }
}

/** Desliga no servidor o que estiver ligado. A escolha da pessoa fica guardada. */
export async function desligaEsteAparelho(): Promise<void> {
  const token = await leEndereco()
  if (!token) return
  await esqueceAparelho(token)
  await apagaEndereco()
}
