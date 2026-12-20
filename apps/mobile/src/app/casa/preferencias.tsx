import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { MinhasPreferencias, Preferencia, Tarefa } from '@casa/contracts'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Segmentos } from '../../design-system/componentes/Segmentos'
import { Tela } from '../../design-system/componentes/Tela'
import { cores, espacos, pesos, textos } from '../../design-system/tokens'
import { useCores } from '../../design-system/tema'
import {
  buscaMinhasPreferencias,
  buscaTarefas,
  chaveDaPreferencia,
  chaveDasMinhasPreferencias,
  chaveDasTarefas,
  gravaMinhaPreferencia,
} from '../../lib/api/tarefas'
import { mensagemDoErro } from '../../lib/erros'

type Escolha = 'curto' | 'tanto_faz' | 'detesto'

const OPCOES = [
  { valor: 'curto', rotulo: 'Curto' },
  { valor: 'tanto_faz', rotulo: 'Tanto faz' },
  { valor: 'detesto', rotulo: 'Detesto' },
] as const satisfies readonly { valor: Escolha; rotulo: string }[]

type Mudanca = { tarefaId: string; valor: Preferencia | null }

/** A lista de marcas com uma tarefa trocada — o que a tela mostra antes de o servidor responder. */
function comMudanca(atual: MinhasPreferencias | undefined, { tarefaId, valor }: Mudanca): MinhasPreferencias {
  const outras = (atual?.preferencias ?? []).filter((marca) => marca.tarefaId !== tarefaId)
  return { preferencias: valor === null ? outras : [...outras, { tarefaId, valor }] }
}

/**
 * "O que você curte e detesta" (ADR-0035, fatia 4): todas as tarefas da casa
 * numa lista, para marcar de uma vez. Aberta pela aba Casa e pelo passo dos
 * Primeiros passos. Só a minha marca, gravada no toque, como na tela da
 * tarefa; ninguém da casa vê.
 */
export default function MinhasPreferenciasTela() {
  const paleta = useCores()
  const cache = useQueryClient()
  const tarefasQuery = useQuery({ queryKey: chaveDasTarefas, queryFn: buscaTarefas })
  const marcasQuery = useQuery({ queryKey: chaveDasMinhasPreferencias, queryFn: buscaMinhasPreferencias })

  const gravacao = useMutation({
    mutationFn: ({ tarefaId, valor }: Mudanca) => gravaMinhaPreferencia(tarefaId, { valor }),
    onMutate: async (mudanca) => {
      await cache.cancelQueries({ queryKey: chaveDasMinhasPreferencias, exact: true })
      const anterior = cache.getQueryData<MinhasPreferencias>(chaveDasMinhasPreferencias)
      cache.setQueryData(chaveDasMinhasPreferencias, comMudanca(anterior, mudanca))
      return { anterior }
    },
    onError: (_erro, _mudanca, contexto) => {
      if (contexto?.anterior) cache.setQueryData(chaveDasMinhasPreferencias, contexto.anterior)
    },
    onSuccess: (marca, { tarefaId }) => cache.setQueryData([...chaveDaPreferencia, tarefaId], marca),
  })

  const legenda = 'Só você vê o que marcou. Ninguém da casa fica sabendo.'

  if (marcasQuery.isError || tarefasQuery.isError) {
    return (
      <Tela titulo="O que você curte e detesta" legenda={legenda}>
        <Aviso mensagem={mensagemDoErro(marcasQuery.error ?? tarefasQuery.error)} />
      </Tela>
    )
  }

  if (!tarefasQuery.data || !marcasQuery.data) {
    return (
      <View style={estilos.centro}>
        <ActivityIndicator color={paleta.principal} />
      </View>
    )
  }

  const marcas = new Map(marcasQuery.data.preferencias.map((marca) => [marca.tarefaId, marca.valor]))

  return (
    <Tela titulo="O que você curte e detesta" legenda={legenda}>
      {gravacao.isError ? <Aviso mensagem={mensagemDoErro(gravacao.error)} /> : null}
      {tarefasQuery.data.length === 0 ? (
        <Aviso tom="nota" mensagem="A casa ainda não tem tarefas." />
      ) : (
        tarefasQuery.data.map((tarefa: Tarefa) => (
          <View key={tarefa.id} style={estilos.linha}>
            <Text style={estilos.titulo}>{tarefa.titulo}</Text>
            <Segmentos<Escolha>
              rotulo={`O que você acha de ${tarefa.titulo}`}
              opcoes={OPCOES}
              valor={marcas.get(tarefa.id) ?? 'tanto_faz'}
              aoEscolher={(escolha) =>
                gravacao.mutate({ tarefaId: tarefa.id, valor: escolha === 'tanto_faz' ? null : escolha })
              }
            />
          </View>
        ))
      )}
    </Tela>
  )
}

const estilos = StyleSheet.create({
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.papel },
  linha: { gap: espacos.xs },
  titulo: { ...textos.corpo, ...pesos.medio, color: cores.tinta },
})
