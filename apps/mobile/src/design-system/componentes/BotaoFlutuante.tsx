import { Pressable, StyleSheet } from 'react-native'
import { cores, espacos, raios, sombras } from '../tokens'
import { Icone } from './Icone'

type Props = {
  /** Obrigatório: o "+" sozinho não diz nada ao leitor de tela. */
  rotulo: string
  aoTocar: () => void
}

/**
 * O FAB do manifesto §5 — a ação de criar, sempre ao alcance do polegar, no
 * canto de baixo. 56 pt: o tamanho padrão do Material, acima dos 44 mínimos.
 */
export function BotaoFlutuante({ rotulo, aoTocar }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      onPress={aoTocar}
      style={({ pressed }) => [estilos.botao, pressed && estilos.pressionado]}
    >
      <Icone nome="add" tamanho={30} cor="papel" />
    </Pressable>
  )
}

const estilos = StyleSheet.create({
  botao: {
    position: 'absolute',
    right: espacos.lg,
    bottom: espacos.lg,
    width: 56,
    height: 56,
    borderRadius: raios.pilula,
    backgroundColor: cores.moss,
    alignItems: 'center',
    justifyContent: 'center',
    ...sombras.flutuante,
  },
  pressionado: { opacity: 0.85 },
})
