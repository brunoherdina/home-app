import { useQuery } from '@tanstack/react-query'
import { Tabs } from 'expo-router/js-tabs'
import { useEffect, useRef } from 'react'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated'
import { Icone, type NomeDeIcone } from '../../design-system/componentes/Icone'
import { molas } from '../../design-system/movimento'
import { fontes, textos } from '../../design-system/tokens'
import { buscaCasa, chaveDaCasa } from '../../lib/api/casa'
import { useCores } from '../../design-system/tema'

/**
 * Ícone cheio na aba escolhida, contorno nas outras. Ao ser escolhido, dá um
 * pulo curto (cresce e volta), para o toque na barra ter resposta. Não pula
 * na abertura do app nem com "reduzir movimento" ligado.
 */
function IconeDaAba({
  focused,
  cheio,
  contorno,
}: {
  focused: boolean
  cheio: NomeDeIcone
  contorno: NomeDeIcone
}) {
  const semMovimento = useReducedMotion()
  const escala = useSharedValue(1)
  const antes = useRef(focused)

  useEffect(() => {
    const acabouDeEscolher = focused && !antes.current
    antes.current = focused
    if (!acabouDeEscolher || semMovimento) return
    escala.value = withSequence(withSpring(1.2, molas.toque), withSpring(1, molas.salto))
  }, [focused, semMovimento, escala])

  const estilo = useAnimatedStyle(() => ({ transform: [{ scale: escala.value }] }))

  return (
    <Animated.View style={estilo}>
      <Icone nome={focused ? cheio : contorno} tamanho={24} cor={focused ? 'principal' : 'cinza'} />
    </Animated.View>
  )
}

function iconeDaAba(cheio: NomeDeIcone, contorno: NomeDeIcone) {
  return function IconeDaAbaEscolhida({ focused }: { focused: boolean }) {
    return <IconeDaAba focused={focused} cheio={cheio} contorno={contorno} />
  }
}

/**
 * As abas da casa (Épico 2, decisão de escopo 6): Tarefas e Casa.
 *
 * Duas, e não as quatro do manifesto §5: Início (anel Energia) é o Épico 3 e
 * Objetivos é o Épico 4. Aba vazia esperando conteúdo é a tabela fantasma
 * desenhada — a pessoa toca, não acha nada, e aprende que o app tem cantos
 * mortos. Cada aba entra junto com o épico que a enche.
 *
 * Os ícones são do Ionicons (`design-system/componentes/Icone`), provisórios
 * como as cores até a iconografia do Figma.
 */
export default function Abas() {
  const cores = useCores()
  // A mesma consulta das duas abas (já em cache): só decide o rótulo. No
  // aparelho da criança a aba Casa é onde ela troca pontos, e se chama Trocas.
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  const eu = casaQuery.data?.moradores.find((morador) => morador.id === casaQuery.data?.euId)
  const souCrianca = eu?.papel === 'crianca'
  const semMovimento = useReducedMotion()

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: cores.papel },
        headerTintColor: cores.tinta,
        headerTitleStyle: { fontFamily: fontes.displayMedio },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: cores.papel },
        // Ao trocar de aba, a tela desliza um pouco para o lado da aba
        // escolhida em vez de trocar num corte seco.
        animation: semMovimento ? 'none' : 'shift',
        tabBarStyle: { backgroundColor: cores.superficie, borderTopColor: cores.linha },
        tabBarActiveTintColor: cores.principal,
        tabBarInactiveTintColor: cores.cinza,
        tabBarLabelStyle: { ...textos.legenda, fontFamily: fontes.uiMedio },
      }}
    >
      <Tabs.Screen
        name="tarefas"
        options={{ title: 'Tarefas', tabBarIcon: iconeDaAba('checkbox', 'checkbox-outline') }}
      />
      <Tabs.Screen
        name="casa"
        options={{
          title: 'Casa',
          tabBarLabel: souCrianca ? 'Trocas' : 'Casa',
          tabBarIcon: souCrianca ? iconeDaAba('gift', 'gift-outline') : iconeDaAba('home', 'home-outline'),
        }}
      />
    </Tabs>
  )
}
