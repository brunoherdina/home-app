import { StyleSheet, Text, View } from 'react-native'
import { cores, espacos, pesos, raios, textos } from '../tokens'
import { Icone } from './Icone'

type Props = {
  pontos: number
  /** "+2" numa tarefa (o que ela vale); "12" num total. */
  sinal?: boolean
}

/**
 * O valor em pontos, sempre no mesmo lugar e na cor da moeda (âmbar), para o
 * olho achar o número sem ler a frase. Não é para pôr ao lado de morador
 * (ADR-0010): é o valor de uma tarefa, ou a SUA parte e a da casa.
 */
export function PilulaDePontos({ pontos, sinal = true }: Props) {
  const rotulo = `${pontos} ${pontos === 1 ? 'ponto' : 'pontos'}`
  return (
    <View style={estilos.pilula} accessible accessibilityLabel={sinal ? `Vale ${rotulo}` : rotulo}>
      <Icone nome="star" tamanho={14} cor="amber" />
      <Text style={estilos.numero}>
        {sinal ? '+' : ''}
        {pontos}
      </Text>
    </View>
  )
}

const estilos = StyleSheet.create({
  pilula: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: espacos.xs,
    paddingHorizontal: espacos.sm,
    paddingVertical: 2,
    borderRadius: raios.pilula,
    backgroundColor: cores.amberClaro,
  },
  numero: { ...textos.legenda, ...pesos.forte, color: cores.tinta },
})
