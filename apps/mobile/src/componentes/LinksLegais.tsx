import { LINK_DA_POLITICA_DE_PRIVACIDADE, LINK_DOS_TERMOS_DE_USO } from '@casa/contracts'
import * as WebBrowser from 'expo-web-browser'
import { StyleSheet, View } from 'react-native'
import { Botao } from '../design-system/componentes/Botao'
import { espacos } from '../design-system/tokens'

/**
 * Abre um dos textos legais no navegador do sistema, por cima do app. Falha
 * de abrir não derruba a tela: a pessoa toca de novo.
 */
export function abreLinkLegal(link: string) {
  void WebBrowser.openBrowserAsync(link).catch(() => undefined)
}

/**
 * Os dois links que o Google Play exige ao alcance de quem usa o app: a
 * política de privacidade e os termos de uso (ver `@casa/contracts/legal`).
 * Ficam nas Configurações, para adulto e criança.
 */
export function LinksLegais() {
  return (
    <View style={estilos.lista}>
      <Botao
        titulo="Política de privacidade"
        variante="suave"
        compacto
        icone="shield-checkmark-outline"
        aoTocar={() => abreLinkLegal(LINK_DA_POLITICA_DE_PRIVACIDADE)}
      />
      <Botao
        titulo="Termos de uso"
        variante="suave"
        compacto
        icone="document-text-outline"
        aoTocar={() => abreLinkLegal(LINK_DOS_TERMOS_DE_USO)}
      />
    </View>
  )
}

const estilos = StyleSheet.create({
  lista: { gap: espacos.sm },
})
