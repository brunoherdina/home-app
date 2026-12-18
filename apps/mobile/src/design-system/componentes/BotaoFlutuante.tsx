import { entradaDoFlutuante } from '../movimento'
import { espacos, raios, sombras } from '../tokens'
import { Icone } from './Icone'
import { Pressionavel } from './Pressionavel'
import { criaEstilos } from '../tema'

type Props = {
  /** Obrigatório: o "+" sozinho não diz nada ao leitor de tela. */
  rotulo: string
  aoTocar: () => void
}

/**
 * O FAB do manifesto §5 — a ação de criar, sempre ao alcance do polegar, no
 * canto de baixo. 56 pt: o tamanho padrão do Material, acima dos 44 mínimos.
 *
 * Chega crescendo, logo depois da tela, e encolhe mais que um botão comum sob
 * o dedo: é pequeno e redondo, e 3% nele nem se veria.
 */
export function BotaoFlutuante({ rotulo, aoTocar }: Props) {
  const estilos = useEstilos()
  return (
    <Pressionavel
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      onPress={aoTocar}
      encolhe={0.9}
      entering={entradaDoFlutuante()}
      style={estilos.botao}
    >
      <Icone nome="add" tamanho={30} cor="sobrePrincipal" />
    </Pressionavel>
  )
}

const useEstilos = criaEstilos((cores) => ({
  botao: {
    position: 'absolute',
    right: espacos.lg,
    bottom: espacos.lg,
    width: 56,
    height: 56,
    borderRadius: raios.pilula,
    backgroundColor: cores.principal,
    alignItems: 'center',
    justifyContent: 'center',
    ...sombras.flutuante,
  },
}))
