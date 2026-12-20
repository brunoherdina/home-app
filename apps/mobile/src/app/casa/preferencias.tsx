import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { MinhasPreferencias, Preferencia, Tarefa } from '@casa/contracts'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Segmentos } from '../../design-system/componentes/Segmentos'
import { Tela } from '../../design-system/componentes/Tela'
import { cores, espacos, pesos, textos } from '../../design-system/tokens'
import { useCores } from '../../design-system/tema'
import { ChaveDeCompartilhamento } from '../../componentes/tarefa/ChaveDeCompartilhamento'
import { tarefasDaCrianca } from '../../componentes/crianca/listaDaCrianca'
import { buscaCasa, chaveDaCasa } from '../../lib/api/casa'
import {
  buscaMeuCompartilhamento,
  buscaMinhasPreferencias,
  buscaTarefas,
  chaveDaPreferencia,
  chaveDasMinhasPreferencias,
  chaveDasTarefas,
  chaveDoCompartilhamento,
  gravaMeuCompartilhamento,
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
 * tarefa.
 *
 * Quem vê (ADR-0037): o adulto tem aqui a chave dele, "mostrar o que eu marco
 * aos outros adultos", desligada de início. A criança também marca (fatia 5)
 * e vê só as tarefas dela; quem decide se os adultos veem o que ela marca é um
 * adulto, nos ajustes dela, e a tela só conta a ela como está.
 */
export default function MinhasPreferenciasTela() {
  const paleta = useCores()
  const cache = useQueryClient()
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  const tarefasQuery = useQuery({ queryKey: chaveDasTarefas, queryFn: buscaTarefas })
  const euId = casaQuery.data?.euId
  const souCrianca = casaQuery.data?.moradores.find((morador) => morador.id === euId)?.papel === 'crianca'
  // A criança só fica sabendo de quem vê: a chave dela é de um adulto.
  const compartilhamentoQuery = useQuery({
    queryKey: [...chaveDoCompartilhamento, 'eu'],
    queryFn: buscaMeuCompartilhamento,
    enabled: souCrianca,
  })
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

  const legenda = souCrianca
    ? compartilhamentoQuery.data?.outrosVeem
      ? 'Os adultos da casa veem o que você marca.'
      : 'Só você vê o que marcou.'
    : 'Marque o que você acha de cada tarefa.'

  if (marcasQuery.isError || tarefasQuery.isError) {
    return (
      <Tela titulo="O que você curte e detesta" legenda={legenda}>
        <Aviso mensagem={mensagemDoErro(marcasQuery.error ?? tarefasQuery.error)} />
      </Tela>
    )
  }

  if (!tarefasQuery.data || !marcasQuery.data || !euId) {
    return (
      <View style={estilos.centro}>
        <ActivityIndicator color={paleta.principal} />
      </View>
    )
  }

  const marcas = new Map(marcasQuery.data.preferencias.map((marca) => [marca.tarefaId, marca.valor]))
  // A criança vê as tarefas dela, as mesmas da aba Tarefas do aparelho dela.
  const lista = souCrianca ? tarefasDaCrianca(tarefasQuery.data, euId) : tarefasQuery.data

  return (
    <Tela titulo="O que você curte e detesta" legenda={legenda}>
      {gravacao.isError ? <Aviso mensagem={mensagemDoErro(gravacao.error)} /> : null}
      {souCrianca ? null : (
        <ChaveDeCompartilhamento
          rotulo="Mostrar o que eu marco aos outros adultos"
          explicacao={(ligada) =>
            ligada
              ? 'Os outros adultos da casa veem o que você marcou, na tela de cada tarefa. Seu detesto também conta para o bônus automático.'
              : 'Só você vê o que marcou. Ninguém da casa fica sabendo, e o bônus automático não liga.'
          }
          chave={[...chaveDoCompartilhamento, 'eu']}
          busca={buscaMeuCompartilhamento}
          grava={gravaMeuCompartilhamento}
        />
      )}
      {lista.length === 0 ? (
        <Aviso tom="nota" mensagem="Ainda não há tarefas para marcar." />
      ) : (
        lista.map((tarefa: Tarefa) => (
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
