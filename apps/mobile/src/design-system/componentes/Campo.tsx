import { forwardRef, useState } from 'react'
import { Pressable, Text, TextInput, View, type TextInputProps } from 'react-native'
import { cores, espacos, pesos, raios, textos } from '../tokens'
import { criaEstilos } from '../tema'

type Props = TextInputProps & {
  rotulo: string
  /** Mensagem do zod compartilhado (ADR-0009) — a tela não reescreve a regra. */
  erro?: string
  /**
   * Orientação antes do erro (ex.: o tamanho mínimo da senha). Ocupa a mesma
   * linha reservada do erro e cede o lugar a ele quando há um — como caixa
   * separada, parecia um segundo campo vazio.
   */
  dica?: string
}

/**
 * Campo de texto puramente apresentacional: não conhece React Hook Form.
 *
 * A ligação com o formulário mora em `src/componentes/CampoDeTexto.tsx`. A
 * separação é a mesma de `lib/api/nucleo.ts` × `cliente.ts` — trocar de
 * biblioteca de formulário não deveria tocar no design system.
 *
 * Campo de senha (`secureTextEntry`) ganha o botão "Mostrar" sozinho, em toda
 * tela: conferir o que digitou é a defesa mais barata contra senha errada no
 * teclado do celular, e um campo de senha sem o botão em alguma tela seria
 * exatamente a que alguém esqueceu de ligar.
 */
export const Campo = forwardRef<TextInput, Props>(function Campo(
  { rotulo, erro, dica, style, secureTextEntry, ...resto },
  ref,
) {
  const estilos = useEstilos()
  const ehSenha = Boolean(secureTextEntry)
  const [oculta, setOculta] = useState(true)

  return (
    <View style={estilos.grupo}>
      <Text style={estilos.rotulo}>{rotulo}</Text>
      <View>
        <TextInput
          ref={ref}
          // Sem isto o campo vira um retângulo mudo para leitor de tela: o
          // rótulo é um <Text> irmão, e nada os associa sozinho.
          accessibilityLabel={rotulo}
          placeholderTextColor={cores.cinza}
          secureTextEntry={ehSenha && oculta}
          style={[
            estilos.entrada,
            ehSenha ? estilos.entradaComBotao : null,
            erro ? estilos.entradaComErro : null,
            style,
          ]}
          {...resto}
        />
        {ehSenha ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={oculta ? `Mostrar ${rotulo.toLowerCase()}` : `Ocultar ${rotulo.toLowerCase()}`}
            onPress={() => setOculta((atual) => !atual)}
            hitSlop={espacos.sm}
            style={estilos.botaoMostrar}
          >
            <Text style={estilos.textoMostrar}>{oculta ? 'Mostrar' : 'Ocultar'}</Text>
          </Pressable>
        ) : null}
      </View>
      {/* Espaço reservado para o erro: sem ele, a mensagem aparecendo empurra
          o resto do formulário para baixo e o dedo erra o campo seguinte. */}
      <Text style={erro ? estilos.erro : estilos.dica} numberOfLines={2}>
        {erro ?? dica ?? ' '}
      </Text>
    </View>
  )
})

const useEstilos = criaEstilos((cores) => ({
  grupo: { gap: espacos.xs },
  rotulo: { ...textos.legenda, color: cores.cinza },
  entrada: {
    ...textos.corpo,
    minHeight: 52,
    color: cores.tinta,
    backgroundColor: cores.superficie,
    borderWidth: 1,
    borderColor: cores.linha,
    borderRadius: raios.md,
    paddingHorizontal: espacos.md,
  },
  entradaComErro: { borderColor: cores.coral },
  // Espaço para o "Mostrar/Ocultar" não cobrir o fim da senha.
  entradaComBotao: { paddingRight: 88 },
  botaoMostrar: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    paddingHorizontal: espacos.md,
  },
  textoMostrar: { ...textos.legenda, color: cores.principal, ...pesos.medio },
  erro: { ...textos.legenda, color: cores.coral, minHeight: 18 },
  dica: { ...textos.legenda, color: cores.cinza, minHeight: 18 },
}))
