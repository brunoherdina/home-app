import { Pressable, StyleSheet, Text, View } from 'react-native'
import { cores, espacos, pesos, raios, textos } from '../tokens'
import { Icone } from './Icone'

export type Bloco<T extends string> = {
  valor: T
  rotulo: string
  /** O número grande do bloco, como os pontos do esforço. */
  numero: number
  /** O que o leitor de tela diz do bloco inteiro ("Médio, 2 pontos"). */
  descricao: string
}

type Props<T extends string> = {
  rotulo: string
  opcoes: readonly Bloco<T>[]
  valor: T | undefined
  aoEscolher: (valor: T) => void
  erro?: string
}

/**
 * Escolha única em blocos grandes lado a lado, com o número dentro — para
 * poucas opções que diferem por um valor, como o esforço de uma tarefa (Leve 1,
 * Médio 2, Pesado 3). O primo grande do `Chips`: o número em âmbar é a moeda,
 * e o olho escolhe por ele sem ler a frase.
 */
export function Blocos<T extends string>({ rotulo, opcoes, valor, aoEscolher, erro }: Props<T>) {
  return (
    <View style={estilos.grupo}>
      <Text style={estilos.rotulo}>{rotulo}</Text>
      <View accessibilityRole="radiogroup" style={estilos.linha}>
        {opcoes.map((opcao) => {
          const escolhido = opcao.valor === valor
          return (
            <Pressable
              key={opcao.valor}
              accessibilityRole="radio"
              accessibilityState={{ selected: escolhido }}
              accessibilityLabel={opcao.descricao}
              onPress={() => aoEscolher(opcao.valor)}
              style={[estilos.bloco, escolhido && estilos.blocoEscolhido]}
            >
              <View style={estilos.valor}>
                <Icone nome="star" tamanho={18} cor="amber" />
                <Text style={estilos.numero}>{opcao.numero}</Text>
              </View>
              <Text style={[estilos.texto, escolhido && estilos.textoEscolhido]}>{opcao.rotulo}</Text>
            </Pressable>
          )
        })}
      </View>
      <Text style={estilos.erro} numberOfLines={2}>
        {erro ?? ' '}
      </Text>
    </View>
  )
}

const estilos = StyleSheet.create({
  grupo: { gap: espacos.xs },
  rotulo: { ...textos.legenda, color: cores.cinza },
  linha: { flexDirection: 'row', gap: espacos.sm },
  bloco: {
    flex: 1,
    alignItems: 'center',
    gap: espacos.xs,
    paddingVertical: espacos.md,
    borderRadius: raios.md,
    borderWidth: 2,
    borderColor: cores.linha,
    backgroundColor: cores.superficie,
  },
  blocoEscolhido: { borderColor: cores.moss, backgroundColor: cores.mossClaro },
  valor: { flexDirection: 'row', alignItems: 'center', gap: espacos.xs },
  numero: { ...textos.titulo, color: cores.tinta },
  texto: { ...textos.corpo, color: cores.tinta },
  textoEscolhido: { color: cores.moss, ...pesos.medio },
  erro: { ...textos.legenda, color: cores.coral, minHeight: 18 },
})
