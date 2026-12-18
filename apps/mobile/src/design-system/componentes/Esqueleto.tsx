import { useEffect } from 'react'
import { StyleSheet, View, type DimensionValue } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import { cores, espacos, raios, sombras } from '../tokens'

/** Uma volta do pulso (clareia e escurece), em ms. */
const PULSO_MS = 900

/**
 * O pulso compartilhado por todos os blocos de uma mesma tela: começam e
 * terminam juntos, em vez de cada um piscar no seu tempo.
 */
function usePulso() {
  const semMovimento = useReducedMotion()
  const fase = useSharedValue(0)

  useEffect(() => {
    if (semMovimento) return
    fase.value = withRepeat(
      withTiming(1, { duration: PULSO_MS, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    )
  }, [fase, semMovimento])

  return useAnimatedStyle(() => ({ opacity: semMovimento ? 0.7 : 0.45 + fase.value * 0.55 }))
}

type PropsDoBloco = { largura?: DimensionValue; altura?: number; redondo?: boolean }

function Bloco({ largura = '100%', altura = 14, redondo = false }: PropsDoBloco) {
  return (
    <View
      style={[
        estilos.bloco,
        { width: largura, height: altura, borderRadius: redondo ? raios.pilula : raios.sm },
      ]}
    />
  )
}

type Props = {
  /** Quantos cartões de mentira. Quatro enchem a primeira dobra de um celular. */
  cartoes?: number
  /** Uma faixa de pílulas no topo, como os pontos da aba Tarefas. */
  comTopo?: boolean
}

/**
 * Espaço reservado enquanto a primeira leitura chega: cartões cinza com a
 * forma do que vem, pulsando de leve. Troca o giro solto no meio da tela, que
 * dizia "espera" sem dizer o quê, e evita o pulo quando a lista chega: o
 * conteúdo entra onde os cartões já estavam.
 *
 * Para o leitor de tela é um só elemento, "Carregando".
 */
export function Esqueleto({ cartoes = 4, comTopo = false }: Props) {
  const pulso = usePulso()

  return (
    <View
      style={estilos.tela}
      accessible
      accessibilityLabel="Carregando"
      accessibilityRole="progressbar"
      accessibilityState={{ busy: true }}
    >
      <Animated.View style={[estilos.conteudo, pulso]}>
        {comTopo ? (
          <View style={estilos.topo}>
            <View style={estilos.pilula} />
            <View style={estilos.pilula} />
          </View>
        ) : null}
        {Array.from({ length: cartoes }, (_, indice) => (
          <View key={indice} style={estilos.cartao}>
            <View style={estilos.linha}>
              <Bloco largura={36} altura={36} redondo />
              <View style={estilos.textos}>
                <Bloco largura={indice % 2 === 0 ? '70%' : '55%'} altura={16} />
                <Bloco largura="35%" altura={12} />
              </View>
            </View>
          </View>
        ))}
      </Animated.View>
    </View>
  )
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.papel },
  conteudo: { padding: espacos.lg, gap: espacos.sm },
  topo: { flexDirection: 'row', gap: espacos.sm, marginBottom: espacos.sm },
  pilula: { flex: 1, height: 48, borderRadius: raios.pilula, backgroundColor: cores.linha },
  cartao: {
    backgroundColor: cores.superficie,
    borderRadius: raios.md,
    padding: espacos.md,
    ...sombras.cartao,
  },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espacos.md },
  textos: { flex: 1, gap: espacos.sm },
  bloco: { backgroundColor: cores.linha },
})
