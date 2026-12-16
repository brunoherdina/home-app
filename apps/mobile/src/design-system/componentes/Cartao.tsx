import type { ReactNode } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { cores, espacos, raios, sombras } from '../tokens'

type Props = {
  children: ReactNode
  /**
   * Faixa de cor à esquerda, para estado e não para enfeite: `moss` é "é com
   * você", `coral` é "pede atenção", `amber` é pontos.
   */
  destaque?: 'moss' | 'coral' | 'amber'
  /** Fundo tingido em vez de branco: o bloco inteiro é o estado (Para confirmar). */
  tingido?: boolean
  style?: StyleProp<ViewStyle>
}

const FUNDO_TINGIDO = { moss: cores.mossClaro, coral: cores.coralClaro, amber: cores.amberClaro } as const

/**
 * A superfície do Casa: fundo um degrau acima do papel, canto de 12 e sombra
 * leve. Troca a caixa de contorno cinza de 1 px que todas as telas usavam, em
 * que tudo tinha o mesmo peso e nada se destacava.
 */
export function Cartao({ children, destaque, tingido = false, style }: Props) {
  return (
    <View
      style={[
        estilos.cartao,
        destaque ? { borderLeftWidth: 4, borderLeftColor: cores[destaque] } : null,
        tingido && destaque ? { backgroundColor: FUNDO_TINGIDO[destaque] } : null,
        style,
      ]}
    >
      {children}
    </View>
  )
}

const estilos = StyleSheet.create({
  cartao: {
    backgroundColor: cores.superficie,
    borderRadius: raios.md,
    padding: espacos.md,
    gap: espacos.xs,
    ...sombras.cartao,
  },
})
