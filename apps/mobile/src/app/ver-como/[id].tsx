import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Tarefa } from '@casa/contracts'
import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { CartaoDaCrianca } from '../../componentes/crianca/CartaoDaCrianca'
import { feitasPorUltimo } from '../../componentes/tarefa/filtro'
import { progressoDasObrigatorias, separaObrigatorias } from '../../componentes/tarefa/obrigatoria'
import {
  pedidoDeHoje,
  pedidosDaCrianca,
  pontosParaGanharHoje,
  recompensasDaCrianca,
  tarefasDaCrianca,
} from '../../componentes/crianca/listaDaCrianca'
import { RecompensasDoDia } from '../../componentes/crianca/RecompensasDoDia'
import { CartaoDeSaldo } from '../../componentes/recompensas/CartaoDeSaldo'
import { livreHoje, regraDoDia } from '../../componentes/recompensas/regraDoDia'
import { livreParaTrocar } from '../../componentes/recompensas/rotulos'
import { avisoPertoDaVirada, inicioDeHoje } from '../../componentes/recompensas/viradaDosPontos'
import { SemConexao } from '../../componentes/SemConexao'
import { Aviso } from '../../design-system/componentes/Aviso'
import { cores, espacos, pesos, textos } from '../../design-system/tokens'
import { buscaCasa, chaveDaCasa } from '../../lib/api/casa'
import { ErroDaApi } from '../../lib/api/cliente'
import { buscaPedidos, chaveDosPedidos } from '../../lib/api/pedidos'
import {
  buscaAjustesDaCrianca,
  buscaRecompensas,
  buscaSaldoDaCrianca,
  chaveDasRecompensas,
  chaveDosAjustes,
  chaveDoSaldo,
} from '../../lib/api/recompensas'
import {
  buscaTarefas,
  chaveDasTarefas,
  depoisDeMudarTarefas,
  pedeConclusaoPelaCrianca,
} from '../../lib/api/tarefas'
import { mensagemDoErro } from '../../lib/erros'
import { useCores } from '../../design-system/tema'

const VAZIO_DA_CRIANCA = 'Tudo em dia por aqui. Quando tiver algo novo, aparece nesta tela.'

/**
 * "Ver como {criança}": o adulto vê, no próprio celular, a aba Tarefas como
 * ela aparece no aparelho da criança — as tarefas que ela pode fazer, o saldo
 * dela e o que dá para ganhar hoje.
 *
 * A leitura são as mesmas respostas que o adulto já recebe (tarefas, pedidos,
 * recompensas e o saldo de UMA criança, ADR-0022), passadas pelas mesmas
 * funções da tela dela (`listaDaCrianca`).
 *
 * E o adulto pode fazer o que ela faria (ADR-0033): "Fiz" manda o mesmo pedido
 * que sairia do aparelho dela, em nome dela, e "Trocar" abre as trocas dela.
 * Os pontos só entram quando um adulto confirmar em "Para confirmar", como
 * sempre — é o fluxo de verdade, para a casa usar antes de a criança ter o app.
 *
 * Fica de fora o topo com "Sua parte" e "A casa": o servidor só devolve a
 * parte de quem pergunta, e o saldo já é o número que a criança acompanha.
 */
export default function VerComo() {
  const cores = useCores()
  const { id } = useLocalSearchParams<{ id: string }>()
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  const tarefasQuery = useQuery({ queryKey: chaveDasTarefas, queryFn: buscaTarefas })
  const pedidosQuery = useQuery({
    queryKey: [...chaveDosPedidos, 'pendente'],
    queryFn: () => buscaPedidos('pendente'),
  })
  const saldoQuery = useQuery({ queryKey: [...chaveDoSaldo, id], queryFn: () => buscaSaldoDaCrianca(id) })
  const recompensasQuery = useQuery({ queryKey: chaveDasRecompensas, queryFn: buscaRecompensas })
  const ajustesQuery = useQuery({ queryKey: [...chaveDosAjustes, id], queryFn: () => buscaAjustesDaCrianca(id) })
  const [puxando, setPuxando] = useState(false)
  const [recado, setRecado] = useState<string | null>(null)
  const cache = useQueryClient()
  const router = useRouter()

  const conclusao = useMutation({
    mutationFn: (tarefa: Tarefa) => pedeConclusaoPelaCrianca(id, tarefa.id),
    onMutate: () => setRecado(null),
    onSuccess: (_pedido, tarefa) => {
      setRecado(`"${tarefa.titulo}" foi para "Para confirmar", na aba Tarefas. Confirme lá para os pontos entrarem.`)
    },
    onSettled: () => depoisDeMudarTarefas(cache),
  })

  const consultas = [casaQuery, tarefasQuery, pedidosQuery, saldoQuery, recompensasQuery]
  const comErro = consultas.find((consulta) => consulta.isError)

  if (comErro?.error instanceof ErroDaApi && comErro.error.status === 401) {
    return <Redirect href="/entrar" />
  }
  if (comErro) {
    return (
      <SemConexao
        aoTentarDeNovo={() => consultas.forEach((consulta) => void consulta.refetch())}
        ocupado={consultas.some((consulta) => consulta.isFetching)}
      />
    )
  }
  if (
    casaQuery.isPending ||
    !tarefasQuery.data ||
    !pedidosQuery.data ||
    !saldoQuery.data ||
    !recompensasQuery.data
  ) {
    return (
      <View style={estilos.centro}>
        <ActivityIndicator color={cores.principal} />
      </View>
    )
  }

  const crianca = casaQuery.data?.moradores.find((morador) => morador.id === id && morador.papel === 'crianca')
  if (!crianca) {
    return (
      <View style={estilos.conteudo}>
        <Stack.Screen options={{ title: 'Ver como criança' }} />
        <Aviso tom="nota" mensagem="Essa criança não está mais na casa." />
      </View>
    )
  }

  const { apelido } = crianca
  const lista = feitasPorUltimo(tarefasDaCrianca(tarefasQuery.data, crianca.id))
  const pedidos = pedidosDaCrianca(pedidosQuery.data, crianca.id)
  const { saldo } = saldoQuery.data

  // Como no aparelho dela: o combinado do dia primeiro, depois o "mais pontos" (ADR-0030).
  const { obrigatorias, opcionais } = separaObrigatorias(lista)
  const progresso = progressoDasObrigatorias(obrigatorias)

  function cartao(tarefa: Tarefa) {
    return (
      <CartaoDaCrianca
        key={tarefa.id}
        tarefa={tarefa}
        aoFazer={() => confirmaFiz(tarefa)}
        fazendo={conclusao.isPending && conclusao.variables?.id === tarefa.id}
        esperandoAdulto={pedidoDeHoje(pedidos, tarefa.id) !== undefined}
      />
    )
  }

  // Confirma antes, como no aparelho da criança: o pedido não se desfaz, só se recusa.
  function confirmaFiz(tarefa: Tarefa) {
    if (conclusao.isPending) return
    Alert.alert(
      `${apelido} fez "${tarefa.titulo}"?`,
      'Vai para "Para confirmar", igual ao "Fiz" no aparelho da criança.',
      [
        { text: 'Ainda não', style: 'cancel' },
        { text: 'Fiz', onPress: () => conclusao.mutate(tarefa) },
      ],
    )
  }

  function abreTrocas() {
    router.push(`/ver-como/trocas/${id}`)
  }

  return (
    <ScrollView
      contentContainerStyle={estilos.conteudo}
      refreshControl={
        <RefreshControl
          refreshing={puxando}
          onRefresh={() => {
            setPuxando(true)
            void Promise.all(consultas.map((consulta) => consulta.refetch())).finally(() => setPuxando(false))
          }}
          colors={[cores.principal]}
          tintColor={cores.principal}
        />
      }
    >
      <Stack.Screen options={{ title: `Como ${apelido} vê` }} />
      <Aviso
        tom="nota"
        mensagem={`É assim que ${apelido} vê a aba Tarefas no próprio aparelho. Daqui você também marca "Fiz" e troca pontos por ${apelido}.`}
      />
      {recado ? <Aviso tom="nota" mensagem={recado} /> : null}
      {conclusao.isError ? <Aviso mensagem={mensagemDoErro(conclusao.error)} /> : null}
      <CartaoDeSaldo
        pontos={saldo}
        aoTrocar={abreTrocas}
        aviso={avisoPertoDaVirada(saldo, ajustesQuery.data)}
      />
      {lista.length === 0 ? <Aviso tom="nota" mensagem={VAZIO_DA_CRIANCA} /> : null}
      {obrigatorias.length > 0 ? (
        <Text accessibilityRole="header" style={estilos.tituloDaSecao}>
          O combinado de hoje · {progresso.feitas} de {progresso.total}
        </Text>
      ) : null}
      {obrigatorias.map(cartao)}
      {obrigatorias.length > 0 && opcionais.length > 0 ? (
        <Text accessibilityRole="header" style={estilos.tituloDaSecao}>
          Se quiser ajudar mais
        </Text>
      ) : null}
      {opcionais.map(cartao)}
      <RecompensasDoDia
        recompensas={recompensasDaCrianca(recompensasQuery.data)}
        livre={livreHoje(
          livreParaTrocar(saldo, pedidos, inicioDeHoje(ajustesQuery.data)),
          regraDoDia(ajustesQuery.data?.limiteDiario ?? null, lista, pedidos),
        )}
        paraGanharHoje={pontosParaGanharHoje(lista, pedidos)}
        aoTrocar={abreTrocas}
      />
    </ScrollView>
  )
}

const estilos = StyleSheet.create({
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.papel },
  conteudo: { padding: espacos.lg, gap: espacos.sm, paddingBottom: espacos.xl * 2, backgroundColor: cores.papel },
  tituloDaSecao: { ...textos.corpo, ...pesos.forte, color: cores.tinta, marginTop: espacos.sm },
})
