import { Pressable, StyleSheet, Text, View } from 'react-native'
import { cores, espacos, pesos, textos } from '../tokens'
import { Icone } from './Icone'

type Props = {
  rotulo: string
  /** Quantas estrelas existem (5 no peso da tarefa). */
  maximo: number
  valor: number | undefined
  aoEscolher: (valor: number) => void
  /** O texto sob as estrelas para o valor escolhido ("3 estrelas, vale 3 pontos"). */
  descreve: (valor: number) => string
  erro?: string
}

/**
 * Escolha de 1 a N em estrelas — tocar na terceira acende três. Cada estrela é
 * um rádio para o leitor de tela, com a descrição do valor inteiro.
 */
export function Estrelas({ rotulo, maximo, valor, aoEscolher, descreve, erro }: Props) {
  const valores = Array.from({ length: maximo }, (_, i) => i + 1)
  return (
    <View style={estilos.grupo}>
      <Text style={estilos.rotulo}>{rotulo}</Text>
      <View accessibilityRole="radiogroup" style={estilos.linha}>
        {valores.map((n) => {
          const acesa = valor !== undefined && n <= valor
          return (
            <Pressable
              key={n}
              accessibilityRole="radio"
              accessibilityState={{ selected: n === valor }}
              accessibilityLabel={descreve(n)}
              hitSlop={4}
              onPress={() => aoEscolher(n)}
              style={({ pressed }) => [estilos.estrela, pressed && estilos.pressionada]}
            >
              <Icone nome={acesa ? 'star' : 'star-outline'} tamanho={36} cor={acesa ? 'amber' : 'cinza'} />
            </Pressable>
          )
        })}
      </View>
      <Text style={estilos.descricao}>{valor !== undefined ? descreve(valor) : ' '}</Text>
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
  estrela: { padding: espacos.xs },
  pressionada: { opacity: 0.6 },
  descricao: { ...textos.corpo, ...pesos.medio, color: cores.tinta },
  erro: { ...textos.legenda, color: cores.coral, minHeight: 18 },
})
