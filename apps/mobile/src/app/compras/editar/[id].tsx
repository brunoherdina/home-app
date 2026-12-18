import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native'
import { FormularioDeLista } from '../../../componentes/compras/FormularioDeLista'
import { Botao } from '../../../design-system/componentes/Botao'
import { cores } from '../../../design-system/tokens'
import { buscaCasa, chaveDaCasa } from '../../../lib/api/casa'
import {
  apagaLista,
  buscaLista,
  chaveDasCompras,
  depoisDeMudarCompras,
  editaLista,
} from '../../../lib/api/compras'
import { mensagemDoErro } from '../../../lib/erros'
import { useCores } from '../../../design-system/tema'

/** Trocar o nome ou a tarefa de uma lista, ou apagar a lista. Só adulto. */
export default function EditarLista() {
  const cores = useCores()
  const { id } = useLocalSearchParams<{ id: string }>()
  const cache = useQueryClient()
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  const listaQuery = useQuery({ queryKey: [...chaveDasCompras, id], queryFn: () => buscaLista(id) })

  const edicao = useMutation({
    mutationFn: (dados: Parameters<typeof editaLista>[1]) => editaLista(id, dados),
    onSuccess: async () => {
      await depoisDeMudarCompras(cache)
      router.back()
    },
  })

  const remocao = useMutation({
    mutationFn: () => apagaLista(id),
    onSuccess: async () => {
      // Sai do editar e do detalhe, que mostraria uma lista que não existe.
      cache.removeQueries({ queryKey: [...chaveDasCompras, id] })
      await depoisDeMudarCompras(cache)
      router.dismissTo('/compras')
    },
  })

  if (!casaQuery.data || !listaQuery.data) {
    return (
      <View style={estilos.centro}>
        <ActivityIndicator color={cores.principal} />
      </View>
    )
  }
  const lista = listaQuery.data
  const { itens } = lista

  function confirmaRemocao() {
    const quantos = itens.length
    Alert.alert(
      `Apagar a lista ${lista.nome}?`,
      quantos > 0
        ? `Os ${quantos === 1 ? 'um item' : `${quantos} itens`} dela vão junto.`
        : 'Ela está vazia.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Apagar', style: 'destructive', onPress: () => remocao.mutate() },
      ],
    )
  }

  const erro = edicao.isError
    ? mensagemDoErro(edicao.error)
    : remocao.isError
      ? mensagemDoErro(remocao.error)
      : undefined

  return (
    <FormularioDeLista
      titulo="Editar lista"
      valoresIniciais={{ nome: lista.nome, tarefaId: lista.tarefaId }}
      tarefas={casaQuery.data.tarefas}
      rotuloDoEnvio="Salvar"
      aoEnviar={(dados) => edicao.mutate(dados)}
      enviando={edicao.isPending}
      erro={erro}
      rodapeExtra={
        <Botao
          titulo="Apagar lista"
          variante="texto"
          aoTocar={confirmaRemocao}
          ocupado={remocao.isPending}
        />
      }
    />
  )
}

const estilos = StyleSheet.create({
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.papel },
})
