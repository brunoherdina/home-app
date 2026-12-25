import { BricolageGrotesque_600SemiBold } from '@expo-google-fonts/bricolage-grotesque/600SemiBold'
import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold'
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular'
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold'
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold'
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AberturaAnimada } from '../componentes/AberturaAnimada'
import { Stack, router } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { useFonts } from 'expo-font'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useState } from 'react'
import { AppState, Platform } from 'react-native'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { useReducedMotion } from 'react-native-reanimated'
import { ProvedorDeTema } from '../design-system/tema'
import type { IdDoTema } from '../design-system/temas'
import { cores, fontes } from '../design-system/tokens'
import { transicaoDaTela } from '../design-system/transicoes'
import { ErroDaApi } from '../lib/api/cliente'
import { sessao } from '../lib/sessao'
import { guardaTema, leTemaGuardado } from '../lib/temaGuardado'

/**
 * Segura o splash até o boot decidir para onde ir (`src/app/index.tsx`).
 *
 * Fora do componente de propósito: precisa rodar na avaliação do módulo, antes
 * do primeiro render — dentro de um efeito, o Expo já teria escondido o splash
 * sozinho e quem tinha sessão veria a tela de entrar piscar antes da casa.
 */
void SplashScreen.preventAutoHideAsync()

/**
 * Defaults conservadores do TanStack Query (ADR-0006):
 *
 * - retry: no máximo UMA re-tentativa, e nunca para erro 4xx — erro de cliente
 *   não se resolve repetindo, e o 401 já passou pelo interceptor de refresh
 *   dentro de lib/api; insistir aqui só adiaria a tela de login.
 * - staleTime 30s: dado do lar muda em ritmo humano; segurar o cache por 30s
 *   corta o refetch em cascata a cada navegação sem deixar a tela mentir por
 *   muito tempo. Quando algo muda de verdade, o WebSocket do ADR-0004 invalida
 *   a query — o realtime empurra, o cache não precisa adivinhar.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (tentativas, erro) =>
        tentativas < 1 &&
        // `status: 0` é rede fora (SEM_CONEXAO) — vale a re-tentativa.
        !(erro instanceof ErroDaApi && erro.status >= 400 && erro.status < 500),
      staleTime: 30_000,
    },
  },
})

/**
 * No React Native o TanStack Query não sabe sozinho quando o app volta para a
 * frente (não há `window focus`). Ligado ao AppState, voltar ao app busca de
 * novo o que estiver velho, e a busca de 15 em 15 segundos para enquanto o app
 * está em segundo plano. Sem isto, o adulto que abria o app não via o pedido
 * que a criança tinha acabado de fazer (ADR-0028).
 */
function ligaFocoAoAppState() {
  if (Platform.OS === 'web') return () => {}
  const assinatura = AppState.addEventListener('change', (estado) => {
    focusManager.setFocused(estado === 'active')
  })
  return () => assinatura.remove()
}

/**
 * Só os cinco pesos que `tokens.fontes` usa, importados pelo caminho de cada um:
 * o índice de `@expo-google-fonts/*` puxaria todos os pesos para o bundle.
 * As chaves são os nomes que `fontes` cita.
 */
const FONTES = {
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
}

export default function RootLayout() {
  /**
   * Erro ao carregar a fonte não trava o app: segue com a fonte do sistema.
   * Enquanto carrega, nada é desenhado e o splash (preso acima) continua na
   * frente; o boot em `index.tsx` é quem o esconde.
   */
  const [fontesProntas, erroDasFontes] = useFonts(FONTES)
  const semMovimento = useReducedMotion()

  /**
   * A cor do app que a pessoa escolheu (aba Casa). Lida de forma síncrona no
   * primeiro render, para nada ser desenhado na cor errada; trocar redesenha
   * as telas abertas na hora, sem reiniciar o app.
   */
  const [tema, setTema] = useState<IdDoTema>(leTemaGuardado)
  const escolheTema = useCallback((id: IdDoTema) => {
    setTema(id)
    guardaTema(id)
  }, [])

  /**
   * A sessão morreu sem a pessoa pedir (refresh revogado, reusado ou expirado
   * — ADR-0008). Mora no layout raiz, e não numa tela, porque pode acontecer em
   * qualquer uma delas: o evento nasce dentro do interceptor de `lib/api`.
   *
   * `clear()` antes de navegar: o cache guarda a casa da conta que acabou de
   * cair, e a próxima pessoa a entrar neste device não pode vê-la piscar.
   */
  useEffect(() => sessao.aoExpirar(() => {
    queryClient.clear()
    router.replace('/entrar')
  }), [])

  useEffect(ligaFocoAoAppState, [])

  if (!fontesProntas && !erroDasFontes) return null

  return (
    <ProvedorDeTema id={tema} aoEscolher={escolheTema}>
      {/* O provider do teclado escuta o IME para toda a árvore; quem o usa é a
          `Tela` (design-system/componentes/Tela.tsx), que explica por quê. */}
      <KeyboardProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="dark" />
          <Stack
            screenOptions={({ route }) => ({
              headerStyle: { backgroundColor: cores.papel },
              headerTintColor: cores.tinta,
              headerTitleStyle: { fontFamily: fontes.displayMedio },
              headerShadowVisible: false,
              contentStyle: { backgroundColor: cores.papel },
              // Formulário sobe de baixo, tela empurrada desliza de lado
              // (design-system/transicoes.ts explica cada plataforma).
              animation: transicaoDaTela(route.name, Platform.OS, semMovimento),
            })}
          >
            {/* O boot é invisível: fica atrás do splash e só redireciona. */}
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="entrar" options={{ headerShown: false }} />
            <Stack.Screen name="criar-conta" options={{ title: 'Criar conta' }} />
            <Stack.Screen name="esqueci-senha" options={{ title: 'Esqueci a senha' }} />
            <Stack.Screen name="redefinir-senha" options={{ title: 'Nova senha' }} />
            {/* Sem voltar: a conta já existe, e voltar cairia num formulário de
                cadastro que só daria 409. A casa é o próximo passo obrigatório. */}
            {/* Confirmar o e-mail (ADR-0025). Depois do cadastro a própria tela
                tira o voltar; pela aba Casa, volta para a aba. */}
            <Stack.Screen name="confirmar-email" options={{ title: 'Confirmar e-mail' }} />
            <Stack.Screen name="nova-casa" options={{ headerShown: false, gestureEnabled: false }} />
            {/* COM voltar, ao contrário da de cima: quem chegou aqui escolheu o
                ramo do convite e pode ter escolhido errado — voltar cai em
                nova-casa, que é um destino legítimo. */}
            <Stack.Screen name="entrar-na-casa" options={{ title: 'Entrar numa casa' }} />
            {/* Link do convite (story 13b): só guarda o código e devolve ao boot. */}
            <Stack.Screen name="convite/[codigo]" options={{ headerShown: false }} />
            {/* A criança entra pelo código que um adulto gerou (ADR-0019). */}
            <Stack.Screen name="entrar-crianca" options={{ title: 'Sou criança da casa' }} />
            {/* As abas (Tarefas, Casa) têm o próprio cabeçalho. Sem gesto de voltar
                pelo mesmo motivo de antes: atrás delas só há o fluxo da Fase 0. */}
            <Stack.Screen name="(abas)" options={{ headerShown: false, gestureEnabled: false }} />
            {/* Criar e editar tarefa abrem POR CIMA das abas e voltam para elas. */}
            <Stack.Screen name="tarefa/nova" options={{ title: 'Nova tarefa', presentation: 'modal' }} />
            <Stack.Screen name="tarefa/[id]" options={{ title: 'Tarefa', presentation: 'modal' }} />
            {/* Os formulários da aba Casa abrem por cima dela, cada um na própria
                tela: no meio da rolagem, o teclado cobria o campo. */}
            <Stack.Screen name="casa/convidar" options={{ title: 'Convidar', presentation: 'modal' }} />
            <Stack.Screen name="casa/nova-crianca" options={{ title: 'Nova criança', presentation: 'modal' }} />
            <Stack.Screen name="casa/aparelho/[id]" options={{ title: 'Ligar aparelho', presentation: 'modal' }} />
            <Stack.Screen name="casa/ajustes/[id]" options={{ title: 'Ajustes', presentation: 'modal' }} />
            <Stack.Screen
              name="casa/nova-recompensa"
              options={{ title: 'Nova recompensa', presentation: 'modal' }}
            />
            <Stack.Screen name="casa/recompensa/[id]" options={{ title: 'Recompensa', presentation: 'modal' }} />
            <Stack.Screen name="casa/preferencias" options={{ title: 'Curto e detesto', presentation: 'modal' }} />
            <Stack.Screen name="casa/meta" options={{ title: 'Meta da semana', presentation: 'modal' }} />
            <Stack.Screen name="casa/combinar" options={{ title: 'Quem faz o quê', presentation: 'modal' }} />
            <Stack.Screen name="configuracoes" options={{ title: 'Configurações' }} />
            <Stack.Screen name="reportar-problema" options={{ title: 'Reportar um problema' }} />
            <Stack.Screen name="excluir-conta" options={{ title: 'Excluir conta' }} />
            {/* Lista de compras (ADR-0021): uma por lugar, aberta pelo atalho da aba Tarefas. */}
            {/* O adulto vê a tela da criança no próprio celular e faz o que ela faria (ADR-0033). */}
            <Stack.Screen name="ver-como/[id]" options={{ title: 'Ver como criança' }} />
            <Stack.Screen name="ver-como/trocas/[id]" options={{ title: 'Trocas da criança' }} />
            <Stack.Screen name="compras/index" options={{ title: 'Compras' }} />
            <Stack.Screen name="compras/[id]" options={{ title: 'Lista' }} />
            <Stack.Screen name="compras/nova" options={{ title: 'Nova lista', presentation: 'modal' }} />
            <Stack.Screen
              name="compras/editar/[id]"
              options={{ title: 'Editar lista', presentation: 'modal' }}
            />
          </Stack>
          <AberturaAnimada />
        </QueryClientProvider>
      </KeyboardProvider>
    </ProvedorDeTema>
  )
}
