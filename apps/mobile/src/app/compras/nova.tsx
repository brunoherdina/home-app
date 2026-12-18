import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { FormularioDeLista, LISTA_EM_BRANCO } from '../../componentes/compras/FormularioDeLista'
import { Botao } from '../../design-system/componentes/Botao'
import { cores } from '../../design-system/tokens'
import { buscaCasa, chaveDaCasa } from '../../lib/api/casa'
import { criaLista, depoisDeMudarCompras } from '../../lib/api/compras'
import { mensagemDoErro } from '../../lib/erros'
import { useCores } from '../../design-system/tema'

/** Nova lista de compras — o "+" da tela Compras. Só adulto chega aqui. */
export default function NovaLista() {
  const cores = useCores()
  const cache = useQueryClient()
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })

  const criacao = useMutation({
    mutationFn: criaLista,
    onSuccess: async (lista) => {
      await depoisDeMudarCompras(cache)
      router.replace(`/compras/${lista.id}`)
    },
  })

  if (!casaQuery.data) {
    return (
      <View style={estilos.centro}>
        <ActivityIndicator color={cores.principal} />
      </View>
    )
  }

  return (
    <FormularioDeLista
      titulo="Nova lista"
      valoresIniciais={LISTA_EM_BRANCO}
      tarefas={casaQuery.data.tarefas}
      rotuloDoEnvio="Criar lista"
      aoEnviar={(dados) => criacao.mutate(dados)}
      enviando={criacao.isPending}
      erro={criacao.isError ? mensagemDoErro(criacao.error) : undefined}
      rodapeExtra={<Botao titulo="Cancelar" variante="texto" aoTocar={() => router.back()} />}
    />
  )
}

const estilos = StyleSheet.create({
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.papel },
})
