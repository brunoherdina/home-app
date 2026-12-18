import type { ComponentProps, ReactNode } from 'react'
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated'
import { molas } from '../movimento'

const PressableAnimado = Animated.createAnimatedComponent(Pressable)
type PropsAnimadas = ComponentProps<typeof PressableAnimado>

type Props = Omit<PressableProps, 'style' | 'children'> & {
  children?: ReactNode
  /** Estilo fixo. Não aceita função de `pressed`: o apertar é a animação daqui. */
  style?: StyleProp<ViewStyle>
  /** Quanto o elemento encolhe sob o dedo: 0.97 num botão largo, menos num pequeno. */
  encolhe?: number
  /**
   * Opacidade de repouso (0.5 para botão desabilitado). Fica aqui, e não no
   * `style`, porque a opacidade do apertar é animada e passaria por cima dela.
   */
  opacidade?: number
  /** Entrada do próprio elemento (`movimento.ts`), como em qualquer `Animated.View`. */
  entering?: PropsAnimadas['entering']
}

/**
 * A base de tudo que se toca no Casa: encolhe um pouco sob o dedo e volta com
 * mola, em vez de só ficar mais claro. Dá a sensação de botão de verdade, e o
 * toque responde antes da tela mudar.
 *
 * Com "reduzir movimento" ligado não encolhe: só escurece um pouco, que é o
 * retorno que o app dava antes.
 */
export function Pressionavel({
  style,
  encolhe = 0.97,
  opacidade = 1,
  onPressIn,
  onPressOut,
  children,
  ...resto
}: Props) {
  const semMovimento = useReducedMotion()
  const apertado = useSharedValue(0)

  const estiloAnimado = useAnimatedStyle(() => ({
    opacity: opacidade * (1 - apertado.value * (semMovimento ? 0.15 : 0.08)),
    transform: [{ scale: semMovimento ? 1 : 1 - apertado.value * (1 - encolhe) }],
  }))

  return (
    <PressableAnimado
      {...resto}
      onPressIn={(evento) => {
        apertado.value = withSpring(1, molas.toque)
        onPressIn?.(evento)
      }}
      onPressOut={(evento) => {
        apertado.value = withSpring(0, molas.toque)
        onPressOut?.(evento)
      }}
      style={[style, estiloAnimado]}
    >
      {children}
    </PressableAnimado>
  )
}
