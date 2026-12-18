import { useCallback, useEffect, useRef } from 'react'
import {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  ZoomIn,
} from 'react-native-reanimated'

/**
 * Movimento do Casa: um lugar só para a duração, a mola e as entradas, como
 * `tokens.ts` é para cor e espaço. Quem anima uma tela pega daqui, para o app
 * inteiro se mexer do mesmo jeito.
 *
 * Três regras que valem para tudo o que sai deste arquivo:
 *
 *   * Curto. Animação de interface ajuda o olho a seguir o que mudou; passou
 *     de ~300 ms, a pessoa espera a tela em vez de usar. A festa de concluir
 *     tarefa (plano de design, parte 2) é a exceção e mora na comemoração.
 *   * "Reduzir movimento" do sistema manda. Toda entrada e transição daqui usa
 *     `ReduceMotion.System`: com a opção ligada no celular, o elemento só
 *     aparece no lugar, sem deslizar. Quem anima à mão (`withSpring` etc.)
 *     confere `useReducedMotion()` antes.
 *   * Funções, não constantes. Os construtores do Reanimated mudam a própria
 *     instância a cada `.delay()`; uma constante compartilhada viraria a soma
 *     dos ajustes de todo mundo que a usou.
 */

/** Durações em ms. `rapida` para toque e saída; `media` para entrada. */
export const duracoes = {
  rapida: 160,
  media: 240,
  lenta: 360,
} as const

/** Molas para `withSpring`: `toque` volta firme, sem balanço; `salto` balança uma vez. */
export const molas = {
  toque: { damping: 20, stiffness: 420, mass: 0.6 },
  salto: { damping: 12, stiffness: 260, mass: 0.7 },
} as const

/** Intervalo entre um item e o próximo numa cascata. */
const DEGRAU_MS = 45
/** Do nono item em diante a cascata não espera mais: lista longa não pode demorar a aparecer. */
const DEGRAUS_MAX = 8

/**
 * Entrada de lista e de tela: sobe um pouco e aparece, cada item um degrau
 * depois do anterior. `indice` é a posição na tela (0 primeiro).
 */
export function entradaEmCascata(indice: number) {
  return FadeInDown.duration(duracoes.media)
    .delay(Math.min(Math.max(indice, 0), DEGRAUS_MAX) * DEGRAU_MS)
    .reduceMotion(ReduceMotion.System)
}

/** Aparece no lugar, sem deslocar: troca de conteúdo dentro de um mesmo espaço. */
export function entradaSuave() {
  return FadeIn.duration(duracoes.media).reduceMotion(ReduceMotion.System)
}

/** Sai rápido: o que vai embora não deve prender o olho. */
export function saidaSuave() {
  return FadeOut.duration(duracoes.rapida).reduceMotion(ReduceMotion.System)
}

/** Aviso que surge depois de um toque (erro, recado): desce um pouco e aparece. */
export function entradaDeAviso() {
  return FadeInDown.duration(duracoes.media).reduceMotion(ReduceMotion.System)
}

/** O botão "+" chega crescendo, logo depois da tela. */
export function entradaDoFlutuante() {
  return ZoomIn.springify()
    .damping(molas.salto.damping)
    .stiffness(molas.salto.stiffness)
    .delay(120)
    .reduceMotion(ReduceMotion.System)
}

/**
 * Quando um item entra ou sai, os vizinhos escorregam para o novo lugar em
 * vez de pular. Vai no `layout` de cada irmão.
 */
export function rearranjo() {
  return LinearTransition.duration(duracoes.media).reduceMotion(ReduceMotion.System)
}

/**
 * Cascata só na primeira vez que a lista aparece. Em lista virtualizada
 * (FlatList, SectionList) os itens também montam ao rolar; animar esses faria
 * cada cartão piscar ao entrar na tela. Por isso a cascata vale só durante
 * `janelaMs` depois do primeiro item desenhado, e depois disso devolve
 * `undefined` (sem animação).
 */
export function useCascataInicial(janelaMs = 900) {
  const inicio = useRef<number | null>(null)
  return useCallback(
    (indice: number) => {
      const agora = Date.now()
      if (inicio.current === null) inicio.current = agora
      if (agora - inicio.current > janelaMs || indice > DEGRAUS_MAX) return undefined
      return entradaEmCascata(indice)
    },
    [janelaMs],
  )
}

/**
 * Um número que muda dá um pulo rápido (cresce e volta), para o olho notar
 * que mudou: os pontos de "Sua parte" quando uma tarefa é concluída, o saldo
 * quando um adulto confirma. Não anima na primeira vez que aparece, só quando
 * o valor muda depois. Com "reduzir movimento" ligado, fica parado.
 *
 * Devolve o estilo para pôr num `Animated.View` ou `Animated.Text`.
 */
export function usePulsoAoMudar(valor: unknown) {
  const semMovimento = useReducedMotion()
  const escala = useSharedValue(1)
  const anterior = useRef(valor)

  useEffect(() => {
    if (Object.is(anterior.current, valor)) return
    anterior.current = valor
    if (semMovimento) return
    escala.value = withSequence(withSpring(1.18, molas.toque), withSpring(1, molas.salto))
  }, [valor, semMovimento, escala])

  return useAnimatedStyle(() => ({ transform: [{ scale: escala.value }] }))
}
