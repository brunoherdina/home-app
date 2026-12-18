import { useQuery } from '@tanstack/react-query'
import { Tabs } from 'expo-router/js-tabs'
import { Icone, type NomeDeIcone } from '../../design-system/componentes/Icone'
import { fontes, textos } from '../../design-system/tokens'
import { buscaCasa, chaveDaCasa } from '../../lib/api/casa'
import { useCores } from '../../design-system/tema'

/** Ícone cheio na aba escolhida, contorno nas outras. */
function iconeDaAba(cheio: NomeDeIcone, contorno: NomeDeIcone) {
  return function IconeDaAba({ focused }: { focused: boolean }) {
    return <Icone nome={focused ? cheio : contorno} tamanho={24} cor={focused ? 'moss' : 'cinza'} />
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

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: cores.papel },
        headerTintColor: cores.tinta,
        headerTitleStyle: { fontFamily: fontes.displayMedio },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: cores.papel },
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
