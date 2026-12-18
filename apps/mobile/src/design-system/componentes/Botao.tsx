import { ActivityIndicator, Text } from 'react-native'
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated'
import { entradaSuave } from '../movimento'
import { espacos, pesos, raios, textos } from '../tokens'
import { Icone, type NomeDeIcone } from './Icone'
import { Pressionavel } from './Pressionavel'
import { criaEstilos, useCores } from '../tema'

type Props = {
  titulo: string
  aoTocar: () => void
  /** Ação em curso: trava o toque e mostra o giro, sem trocar a altura do botão. */
  ocupado?: boolean
  desabilitado?: boolean
  /**
   * `primario`: a ação da tela. `suave`: ação de um item da lista (Concluir no
   * cartão), presente sem competir com a principal. `texto`: secundária.
   */
  variante?: 'primario' | 'suave' | 'texto'
  /** 44 pt em vez de 52: botão dentro de cartão, ao lado de outro conteúdo. */
  compacto?: boolean
  icone?: NomeDeIcone
}

/**
 * Alvo de toque de 52 pt de altura — acima do mínimo de 44 das duas
 * plataformas, porque a Fase 0 é preenchida com o polegar e com pressa.
 *
 * `ocupado` e `desabilitado` são estados distintos: o primeiro é a request em
 * voo (o texto continua legível, só o giro entra), o segundo é o formulário
 * ainda inválido. Colapsar os dois faria o botão parecer travado quando na
 * verdade está trabalhando.
 *
 * Movimento: encolhe sob o dedo (`Pressionavel`), e a troca entre o texto e o
 * giro é um esmaecer curto em vez de um corte seco. Na primeira vez que o
 * botão aparece não há esmaecer (`skipEntering`): só quando o estado muda.
 */
export function Botao({
  titulo,
  aoTocar,
  ocupado,
  desabilitado,
  variante = 'primario',
  compacto = false,
  icone,
}: Props) {
  const estilos = useEstilos()
  const inerte = ocupado || desabilitado
  const cores = useCores()
  const fundo = { primario: estilos.primario, suave: estilos.suave, texto: estilos.link }[variante]
  const texto = variante === 'primario' ? estilos.textoPrimario : estilos.textoLink
  const corDoConteudo = variante === 'primario' ? 'sobrePrincipal' : 'principal'

  return (
    <Pressionavel
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(inerte), busy: Boolean(ocupado) }}
      onPress={aoTocar}
      disabled={inerte}
      opacidade={inerte ? 0.5 : 1}
      style={[estilos.base, compacto && estilos.compacto, fundo]}
    >
      <LayoutAnimationConfig skipEntering>
        {ocupado ? (
          <Animated.View key="giro" entering={entradaSuave()}>
            <ActivityIndicator color={cores[corDoConteudo]} />
          </Animated.View>
        ) : (
          <Animated.View key="texto" entering={entradaSuave()} style={estilos.conteudo}>
            {icone ? <Icone nome={icone} tamanho={18} cor={corDoConteudo} /> : null}
            <Text style={texto}>{titulo}</Text>
          </Animated.View>
        )}
      </LayoutAnimationConfig>
    </Pressionavel>
  )
}

const useEstilos = criaEstilos((cores) => ({
  base: {
    minHeight: 52,
    borderRadius: raios.md,
    paddingHorizontal: espacos.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compacto: { minHeight: 44, paddingHorizontal: espacos.md },
  conteudo: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  primario: { backgroundColor: cores.principal },
  suave: { backgroundColor: cores.principalClaro },
  link: { backgroundColor: 'transparent' },
  textoPrimario: { ...textos.corpo, ...pesos.medio, color: cores.sobrePrincipal },
  textoLink: { ...textos.corpo, ...pesos.medio, color: cores.principal },
}))

