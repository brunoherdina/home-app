import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { temaPorId, type IdDoTema } from '../design-system/temas'

/**
 * Onde fica a cor que a pessoa escolheu: no aparelho, não no servidor.
 *
 * É gosto de quem segura o celular, não dado da casa: o adulto pode querer
 * Mar e a criança, no aparelho dela, Framboesa, sem um mudar a tela do outro.
 * Guardar aqui também evita migration e rota nova para uma preferência que
 * nenhuma outra pessoa precisa ver.
 *
 * Por que o secure store, se a cor não é segredo: é o armazenamento que o APK
 * já tem (AsyncStorage seria módulo nativo novo, ou seja, APK novo), e ele lê
 * de forma SÍNCRONA. A leitura síncrona é o que deixa o primeiro desenho já
 * na cor certa, sem a tela piscar em musgo e trocar de cor logo depois.
 *
 * Qualquer falha (aparelho bloqueado no iOS, web sem secure store) cai no
 * tema padrão: perder a cor é aceitável, travar o boot não.
 */
const CHAVE = 'casa.tema'

export function leTemaGuardado(): IdDoTema {
  try {
    const guardado =
      Platform.OS === 'web' ? (globalThis.localStorage?.getItem(CHAVE) ?? null) : SecureStore.getItem(CHAVE)
    return temaPorId(guardado).id
  } catch {
    return temaPorId(null).id
  }
}

export function guardaTema(id: IdDoTema) {
  try {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(CHAVE, id)
      return
    }
    SecureStore.setItemAsync(CHAVE, id).catch((erro: unknown) => {
      console.warn('[tema] falha ao guardar a cor escolhida', erro)
    })
  } catch (erro) {
    console.warn('[tema] falha ao guardar a cor escolhida', erro)
  }
}
