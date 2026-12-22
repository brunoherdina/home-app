import { LINK_DA_POLITICA_DE_PRIVACIDADE, LINK_DOS_TERMOS_DE_USO } from '@casa/contracts'
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Botao } from '../design-system/componentes/Botao'
import { Icone } from '../design-system/componentes/Icone'
import { cores, espacos, textos } from '../design-system/tokens'
import { abreLinkLegal } from './LinksLegais'

type Props<T extends FieldValues> = {
  control: Control<T>
  name: FieldPath<T>
}

/**
 * A caixa de "Li e aceito" do cadastro, com os dois textos a um toque. Mesmo
 * desenho da autorização do responsável (`casa/nova-crianca.tsx`): a regra
 * (só `true` passa) mora no schema de `@casa/contracts`, e o erro sai aqui.
 */
export function AceiteDosTermos<T extends FieldValues>({ control, name }: Props<T>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <View style={estilos.bloco}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: field.value === true }}
            onPress={() => field.onChange(field.value !== true)}
            style={estilos.linhaDaCaixa}
          >
            <Icone
              nome={field.value === true ? 'checkbox' : 'square-outline'}
              tamanho={24}
              cor={field.value === true ? 'moss' : 'cinza'}
            />
            <Text style={estilos.textoDaCaixa}>
              Li e aceito os termos de uso e a política de privacidade
            </Text>
          </Pressable>
          <View style={estilos.links}>
            <Botao
              titulo="Ler os termos"
              variante="texto"
              compacto
              aoTocar={() => abreLinkLegal(LINK_DOS_TERMOS_DE_USO)}
            />
            <Botao
              titulo="Ler a política"
              variante="texto"
              compacto
              aoTocar={() => abreLinkLegal(LINK_DA_POLITICA_DE_PRIVACIDADE)}
            />
          </View>
          {fieldState.error?.message ? (
            <Text style={estilos.erro}>{fieldState.error.message}</Text>
          ) : null}
        </View>
      )}
    />
  )
}

const estilos = StyleSheet.create({
  bloco: { gap: espacos.xs },
  linhaDaCaixa: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm, minHeight: 44 },
  textoDaCaixa: { ...textos.corpo, color: cores.tinta, flex: 1 },
  links: { flexDirection: 'row', gap: espacos.sm },
  erro: { ...textos.legenda, color: cores.coral },
})
