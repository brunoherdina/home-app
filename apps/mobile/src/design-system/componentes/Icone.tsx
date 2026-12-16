import Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps } from 'react'
import { cores, type Cor } from '../tokens'

export type NomeDeIcone = ComponentProps<typeof Ionicons>['name']

type Props = {
  nome: NomeDeIcone
  tamanho?: number
  cor?: Cor
}

/**
 * Os ícones do Casa (Ionicons, de `@expo/vector-icons`). Passa pelo design
 * system para a cor sair dos tokens, como no resto da tela.
 *
 * Decorativo por padrão: o texto ao lado é o que o leitor de tela lê. Ícone
 * sozinho num botão leva o rótulo no próprio botão.
 */
export function Icone({ nome, tamanho = 20, cor = 'tinta' }: Props) {
  return (
    <Ionicons
      name={nome}
      size={tamanho}
      color={cores[cor]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  )
}
