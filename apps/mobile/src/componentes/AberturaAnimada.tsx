import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { Platform, StyleSheet, useColorScheme } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { cores } from '../design-system/tokens'
import { abertura } from '../lib/abertura'

const MARCA_CLARA = require('../../assets/images/splash-icon.png')
const MARCA_ESCURA = require('../../assets/images/splash-icon-dark.png')

/** Mesma largura do `imageWidth` do expo-splash-screen no app.json. */
const LARGURA_DA_MARCA = 200

/** A transição toda cabe em menos de meio segundo: abrir o app não pode esperar. */
const DURACAO_TOTAL = 460

/**
 * A entrada do Casa: continua o splash nativo (mesmo fundo, mesma marca, mesmo
 * tamanho) e, quando ele sai, a marca dá um pulo curto e a camada some,
 * revelando a primeira tela.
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
  const escala = useSharedValue(1)

  useEffect(() => {
    if (!visivel) return
    let fim: ReturnType<typeof setTimeout> | undefined
    const cancela = abertura.aoEsconder(() => {
      if (reduzido) {
        opacidade.value = withTiming(0, { duration: 160 })
      } else {
        escala.value = withSequence(
          withTiming(1.08, { duration: 160, easing: Easing.out(Easing.quad) }),
          withTiming(0.97, { duration: 130, easing: Easing.inOut(Easing.quad) }),
          withTiming(1, { duration: 110 }),
        )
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
  const estiloMarca = useAnimatedStyle(() => ({ transform: [{ scale: escala.value }] }))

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
      <Animated.View style={estiloMarca}>
        <Image
          source={escuro ? MARCA_ESCURA : MARCA_CLARA}
          style={estilos.marca}
          contentFit="contain"
        />
      </Animated.View>
    </Animated.View>
  )
}

const estilos = StyleSheet.create({
  camada: { alignItems: 'center', justifyContent: 'center', zIndex: 1000 },
  marca: { width: LARGURA_DA_MARCA, height: LARGURA_DA_MARCA },
})
