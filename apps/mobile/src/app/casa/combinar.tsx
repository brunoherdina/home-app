import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Tarefa } from '@casa/contracts'
import { router } from 'expo-router'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import {
  edicaoParaEscolha,
  escolhaAtual,
  opcoesDeEscolha,
  sugestaoPara,
  tarefasParaCombinar,
  type Escolha,
} from '../../componentes/tarefa/combinar'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Chips } from '../../design-system/componentes/Chips'
import { Tela } from '../../design-system/componentes/Tela'
import { useCores } from '../../design-system/tema'
import { cores, espacos, pesos, textos, type Cor } from '../../design-system/tokens'
import { buscaCasa, chaveDaCasa } from '../../lib/api/casa'
import { buscaTarefas, chaveDasTarefas, depoisDeMudarTarefas, editaTarefa } from '../../lib/api/tarefas'
import { mensagemDoErro } from '../../lib/erros'

type Mudanca = { tarefa: Tarefa; escolha: Escolha }

/**
 * "Quem faz o quê": todas as tarefas de adulto da casa numa lista, com um
 * toque para dizer como cada uma se divide (rodízio, uma pessoa ou Livre).
 *
 * Aberta pelo passo dos Primeiros passos e pela aba Casa. A casa nasce com o
 * modelo todo em Livre, e sem combinar quem repara primeiro faz: é a carga de
 * prever e lembrar que os estudos apontam (Claude Doc "Nosso Canto: revisão de
 * UX pela proposta nova", fatia 1).
 *
 * Grava no toque, como a tela de curto e detesto, com o PATCH de tarefa que já
 * existe. A lista muda na hora e volta como estava se o servidor recusar.
 * Os textos são provisórios, para o guia de voz do Nosso Canto ajustar.
 */
export default function CombinarQuemFaz() {
  const paleta = useCores()
  const cache = useQueryClient()
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  const tarefasQuery = useQuery({ queryKey: chaveDasTarefas, queryFn: buscaTarefas })

  const gravacao = useMutation({
    mutationFn: ({ tarefa, escolha }: Mudanca) => {
      const casa = casaQuery.data
      if (!casa) throw new Error('A casa ainda não carregou.')
      return editaTarefa(tarefa.id, edicaoParaEscolha(tarefa, escolha, casa.moradores, casa.euId))
    },
    onMutate: async ({ tarefa, escolha }) => {
      const casa = casaQuery.data
      await cache.cancelQueries({ queryKey: chaveDasTarefas, exact: true })
      const anterior = cache.getQueryData<Tarefa[]>(chaveDasTarefas)
      if (casa && anterior) {
        const nova = edicaoParaEscolha(tarefa, escolha, casa.moradores, casa.euId)
        cache.setQueryData<Tarefa[]>(
          chaveDasTarefas,
          anterior.map((atual) =>
            atual.id === tarefa.id
              ? { ...atual, modo: nova.modo, responsavelId: nova.responsavelId, bonusDetestada: nova.bonusDetestada }
              : atual,
          ),
        )
      }
      return { anterior }
    },
    onError: (_erro, _mudanca, contexto) => {
      if (contexto?.anterior) cache.setQueryData(chaveDasTarefas, contexto.anterior)
    },
    onSettled: () => depoisDeMudarTarefas(cache),
  })

  const titulo = 'Quem faz o quê'
  const legenda =
    'Combinem como cada tarefa se divide. No rodízio, a vez passa para o próximo adulto sempre que alguém faz.'

  if (casaQuery.isError || tarefasQuery.isError) {
    return (
      <Tela titulo={titulo} legenda={legenda}>
        <Aviso mensagem={mensagemDoErro(casaQuery.error ?? tarefasQuery.error)} />
      </Tela>
    )
  }

  if (!casaQuery.data || !tarefasQuery.data) {
    return (
      <View style={estilos.centro}>
        <ActivityIndicator color={paleta.principal} />
      </View>
    )
  }

  const { moradores, euId } = casaQuery.data
  const lista = tarefasParaCombinar(tarefasQuery.data, moradores)
  const opcoes = opcoesDeEscolha(moradores, euId).map((opcao) => ({
    valor: opcao.valor,
    rotulo: opcao.rotulo,
    amostra: opcao.cor ? (paleta[opcao.cor as Cor] ?? paleta.cinza) : undefined,
  }))
  const sozinho = !opcoes.some((opcao) => opcao.valor === 'rodizio')

  return (
    <Tela
      titulo={titulo}
      legenda={legenda}
      rodape={<Botao titulo="Pronto" aoTocar={() => router.back()} />}
    >
      {gravacao.isError ? <Aviso mensagem={mensagemDoErro(gravacao.error)} /> : null}
      {sozinho ? (
        <Aviso tom="nota" mensagem="O rodízio aparece quando outro adulto entrar na casa." />
      ) : null}
      {lista.length === 0 ? (
        <Aviso tom="nota" mensagem="Ainda não há tarefas para combinar." />
      ) : (
        lista.map((tarefa) => {
          const sugestao = sugestaoPara(tarefa, moradores)
          return (
            <View key={tarefa.id} style={estilos.linha}>
              <Text style={estilos.titulo}>{tarefa.titulo}</Text>
              <Chips<Escolha>
                rotulo={sugestao === 'rodizio' ? 'Sugestão: rodízio' : 'Quem faz'}
                opcoes={opcoes}
                valor={escolhaAtual(tarefa)}
                aoEscolher={(escolha) => {
                  if (escolha !== escolhaAtual(tarefa)) gravacao.mutate({ tarefa, escolha })
                }}
              />
            </View>
          )
        })
      )}
    </Tela>
  )
}

const estilos = StyleSheet.create({
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.papel },
  linha: { gap: espacos.xs },
  titulo: { ...textos.corpo, ...pesos.medio, color: cores.tinta },
})
