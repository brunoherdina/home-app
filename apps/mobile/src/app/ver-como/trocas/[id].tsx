import { useQuery } from '@tanstack/react-query'
import { Stack, useLocalSearchParams } from 'expo-router'
import { ScrollView, StyleSheet } from 'react-native'
import { MinhasTrocas } from '../../../componentes/recompensas/MinhasTrocas'
import { Aviso } from '../../../design-system/componentes/Aviso'
import { cores, espacos } from '../../../design-system/tokens'
import { buscaCasa, chaveDaCasa } from '../../../lib/api/casa'

/**
 * As trocas da criança no celular de um adulto (ADR-0033): o que ela veria na
 * aba Casa do aparelho dela, e "Trocar" pede em nome dela. O pedido espera um
 * adulto liberar em "Para confirmar", como sempre.
 */
export default function TrocasPelaCrianca() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  const crianca = casaQuery.data?.moradores.find((morador) => morador.id === id && morador.papel === 'crianca')
  const apelido = crianca?.apelido ?? 'a criança'

  return (
    <ScrollView contentContainerStyle={estilos.conteudo}>
      <Stack.Screen options={{ title: `Trocas de ${apelido}` }} />
      <Aviso
        tom="nota"
        mensagem={`Aqui você troca pontos por ${apelido}. O pedido vai para "Para confirmar", e um adulto libera.`}
      />
      <MinhasTrocas criancaId={id} />
    </ScrollView>
  )
}

const estilos = StyleSheet.create({
  conteudo: { padding: espacos.lg, gap: espacos.sm, paddingBottom: espacos.xl * 2, backgroundColor: cores.papel },
})
