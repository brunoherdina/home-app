import { StyleSheet, Text, View } from 'react-native'
import { cores, raios, textos, type Cor } from '../tokens'

type Props = {
  apelido: string
  /** NOME do token, como vem do servidor (`moradores.cor`). */
  cor: string
  tamanho?: number
}

/**
 * A pessoa da casa como um círculo na cor dela, com a inicial do apelido.
 *
 * Só apelido e cor — nada de pontos, contador ou ordem (manifesto §2). Cor
 * desconhecida (gravada antes de a paleta encolher) cai no cinza em vez de
 * derrubar a tela.
 */
export function Avatar({ apelido, cor, tamanho = 40 }: Props) {
  const fundo = cores[cor as Cor] ?? cores.cinza
  const inicial = apelido.trim().charAt(0).toLocaleUpperCase('pt-BR') || '?'
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[estilos.circulo, { width: tamanho, height: tamanho, backgroundColor: fundo }]}
    >
      <Text style={[estilos.inicial, { fontSize: Math.round(tamanho * 0.45) }]}>{inicial}</Text>
    </View>
  )
}

const estilos = StyleSheet.create({
  circulo: { borderRadius: raios.pilula, alignItems: 'center', justifyContent: 'center' },
  inicial: { ...textos.subtitulo, color: cores.superficie, lineHeight: undefined },
})
