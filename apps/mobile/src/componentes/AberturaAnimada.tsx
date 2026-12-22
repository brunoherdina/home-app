import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { Platform, StyleSheet, useColorScheme } from 'react-native'
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { cores } from '../design-system/tokens'
import { abertura } from '../lib/abertura'

/**
 * Só a parede do canto. Os moradores são desenhados por cima, em `MORADORES`,
 * para poderem pular um de cada vez. Parede + moradores = `splash-icon.png`,
 * que é o que o splash nativo mostra antes desta camada.
 */
const PAREDE_CLARA = require('../../assets/images/splash-parede.png')
const PAREDE_ESCURA = require('../../assets/images/splash-parede-dark.png')

/** Mesma largura do `imageWidth` do expo-splash-screen no app.json. */
const LARGURA_DA_MARCA = 200

/** A transição toda cabe em menos de meio segundo: abrir o app não pode esperar. */
const DURACAO_TOTAL = 460

/** Altura do pulinho de cada morador, em pontos. */
const PULO = 10

/** Intervalo entre o pulo de um morador e o do próximo. */
const ESCALONAMENTO = 60

/**
 * Os três moradores do canto (dois adultos e uma criança), na posição exata em
 * que estão no `splash-icon.png`: centro e raio em fração da largura da imagem.
 * Os números saem do mesmo desenho que gera os PNGs (assets/marca/nosso-canto-marca.svg,
 * escala 1,2 no quadro do splash); mudou a marca, muda aqui.
 */
const MORADORES = [
  { cor: cores.amber, x: 0.4297, y: 0.5727, r: 0.075 },
  { cor: cores.coral, x: 0.6008, y: 0.5867, r: 0.075 },
  { cor: cores.lime, x: 0.7438, y: 0.6102, r: 0.0516 },
] as const

/**
 * A entrada do Nosso Canto: continua o splash nativo (mesmo fundo, mesma marca,
 * mesmo tamanho) e, quando ele sai, a família dá um pulinho no canto, um de
 * cada vez, e a camada some, revelando a primeira tela.
 *
 * Fica por cima de tudo e não recebe toque (`pointerEvents: none`), então
 * nunca segura a pessoa. Com "reduzir movimento" ligado, só esmaece.
 * Na web não há splash nativo, então não desenha nada.
 */
export function AberturaAnimada() {
  const escuro = useColorScheme() === 'dark'
  const reduzido = useReducedMotion()
  const [visivel, setVisivel] = useState(Platform.OS !== 'web')
  const opacidade = useSharedValue(1)
  const pulo0 = useSharedValue(0)
  const pulo1 = useSharedValue(0)
  const pulo2 = useSharedValue(0)
  const pulos = [pulo0, pulo1, pulo2]

  useEffect(() => {
    if (!visivel) return
    let fim: ReturnType<typeof setTimeout> | undefined
    const cancela = abertura.aoEsconder(() => {
      if (reduzido) {
        opacidade.value = withTiming(0, { duration: 160 })
      } else {
        pulos.forEach((pulo, i) => {
          pulo.value = withDelay(
            i * ESCALONAMENTO,
            withSequence(
              withTiming(-PULO, { duration: 140, easing: Easing.out(Easing.quad) }),
              withTiming(0, { duration: 120, easing: Easing.in(Easing.quad) }),
            ),
          )
        })
        opacidade.value = withDelay(260, withTiming(0, { duration: 180 }))
      }
      fim = setTimeout(() => setVisivel(false), DURACAO_TOTAL + 40)
    })
    return () => {
      cancela()
      if (fim) clearTimeout(fim)
    }
    // Roda uma vez: a abertura acontece só no início do app.
  }, [])

  const estiloCamada = useAnimatedStyle(() => ({ opacity: opacidade.value }))

  if (!visivel) return null

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        estilos.camada,
        { backgroundColor: escuro ? cores.tinta : cores.papel },
        estiloCamada,
      ]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={estilos.marca}>
        <Image
          source={escuro ? PAREDE_ESCURA : PAREDE_CLARA}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
        />
        {MORADORES.map((morador, i) => (
          <Morador key={morador.cor} {...morador} pulo={pulos[i]} />
        ))}
      </Animated.View>
    </Animated.View>
  )
}

type PropsDoMorador = {
  cor: string
  x: number
  y: number
  r: number
  pulo: SharedValue<number>
}

/** Um morador: bolinha na mesma posição do splash, que sobe e desce com `pulo`. */
function Morador({ cor, x, y, r, pulo }: PropsDoMorador) {
  const estiloPulo = useAnimatedStyle(() => ({ transform: [{ translateY: pulo.value }] }))
  const diametro = r * 2 * LARGURA_DA_MARCA
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: (x - r) * LARGURA_DA_MARCA,
          top: (y - r) * LARGURA_DA_MARCA,
          width: diametro,
          height: diametro,
          borderRadius: diametro / 2,
          backgroundColor: cor,
        },
        estiloPulo,
      ]}
    />
  )
}

const estilos = StyleSheet.create({
  camada: { alignItems: 'center', justifyContent: 'center', zIndex: 1000 },
  marca: { width: LARGURA_DA_MARCA, height: LARGURA_DA_MARCA },
})
