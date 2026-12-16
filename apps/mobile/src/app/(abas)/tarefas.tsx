import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { pontosDaTarefa, type Pedido, type Tarefa } from '@casa/contracts'
import { Redirect, useRouter } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { PrimeirosPassos } from '../../componentes/PrimeirosPassos'
import { AtalhoDeCompras } from '../../componentes/compras/AtalhoDeCompras'
import { SemConexao } from '../../componentes/SemConexao'
import { CartaoDeTarefa } from '../../componentes/tarefa/CartaoDeTarefa'
import { ParaConfirmar } from '../../componentes/tarefa/ParaConfirmar'
import { pontosPorExtenso } from '../../componentes/tarefa/rotulos'
import { Aviso } from '../../design-system/componentes/Aviso'
import { BotaoFlutuante } from '../../design-system/componentes/BotaoFlutuante'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Icone } from '../../design-system/componentes/Icone'
import { Segmentos } from '../../design-system/componentes/Segmentos'
import { cores, espacos, textos } from '../../design-system/tokens'
import { buscaCasa, chaveDaCasa } from '../../lib/api/casa'
import { ErroDaApi } from '../../lib/api/cliente'
import { buscaPedidos, chaveDosPedidos } from '../../lib/api/pedidos'
import {
  buscaPontos,
  buscaTarefas,
  chaveDasTarefas,
  chaveDosPontos,
  concluiTarefa,
  depoisDeMudarTarefas,
} from '../../lib/api/tarefas'
import { mensagemDoErro } from '../../lib/erros'

type Filtro = 'todas' | 'minhas' | 'livres'

const FILTROS: readonly { valor: Filtro; rotulo: string }[] = [
  { valor: 'todas', rotulo: 'Todas' },
  { valor: 'minhas', rotulo: 'Minhas' },
  { valor: 'livres', rotulo: 'Livres' },
]

/**
 * Os três recortes da MESMA lista (story 10). Livres = só modo Aberta; Minhas
 * = só as que estão com a pessoa (dona no Fixo, da vez no Rodízio).
 */
function filtra(tarefas: readonly Tarefa[], filtro: Filtro, euId: string): Tarefa[] {
  if (filtro === 'livres') return tarefas.filter((tarefa) => tarefa.modo === 'aberta')
  if (filtro === 'minhas') return tarefas.filter((tarefa) => tarefa.responsavelId === euId)
  return [...tarefas]
}

const VAZIO: Record<Filtro, string> = {
  todas: 'Nenhuma tarefa por aqui ainda. Toque em + para criar a primeira.',
  minhas: 'Nada com você agora.',
  livres: 'Nenhuma tarefa livre — todas têm alguém.',
}

/** A criança não cria tarefa, então o vazio dela não fala do "+". */
const VAZIO_DA_CRIANCA = 'Nenhuma tarefa por aqui ainda. Um adulto da casa cria as tarefas.'

/**
 * O pedido que a criança fez HOJE para esta tarefa e ainda espera um adulto.
 * O servidor aceita um por tarefa por dia (ADR-0019); o de ontem não segura o
 * botão de hoje.
 */
function pedidoDeHoje(pedidos: readonly Pedido[], tarefaId: string): Pedido | undefined {
  const hoje = new Date().toDateString()
  return pedidos.find(
    (pedido) =>
      pedido.tipo === 'concluir_tarefa' &&
      pedido.tarefaId === tarefaId &&
      new Date(pedido.criadoEm).toDateString() === hoje,
  )
}

/** Quanto tempo o "+3 pontos" fica na tela depois de concluir. */
const MS_DO_RECADO = 4000

/**
 * A aba Tarefas — o loop central do Épico 2: ver o que tem, concluir.
 *
 * Três leituras do cache: a casa (moradores e quem é você), as tarefas e os
 * pontos. Concluir invalida as três (`depoisDeMudarTarefas`), e a lista
 * reflete a vez que o rodízio passou adiante sem a tela recarregar.
 *
 * Os pontos aparecem aqui, uma vez, e em nenhum outro lugar: a SUA parte e a
 * da casa. Não há número ao lado de morador nenhum (ADR-0010).
 */
export default function Tarefas() {
  const router = useRouter()
  const cache = useQueryClient()
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  const tarefasQuery = useQuery({ queryKey: chaveDasTarefas, queryFn: buscaTarefas })
  const pontosQuery = useQuery({ queryKey: chaveDosPontos, queryFn: buscaPontos })
  // O adulto vê os pendentes de todas as crianças ("Para confirmar"); a
  // criança vê só os dela ("Esperando um adulto"). Quem recorta é o banco.
  const pedidosQuery = useQuery({
    queryKey: [...chaveDosPedidos, 'pendente'],
    queryFn: () => buscaPedidos('pendente'),
  })
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [recado, setRecado] = useState<string | null>(null)
  // O giro do "puxar para atualizar" é do GESTO, não de qualquer refetch: as
  // invalidações de concluir também refazem as consultas, e o giro no topo a
  // cada conclusão pareceria a tela recarregando.
  const [puxando, setPuxando] = useState(false)

  useEffect(() => {
    if (!recado) return
    const relogio = setTimeout(() => setRecado(null), MS_DO_RECADO)
    return () => clearTimeout(relogio)
  }, [recado])

  const conclusao = useMutation({
    mutationFn: (tarefa: Tarefa) => concluiTarefa(tarefa.id),
    onSuccess: async (resultado, tarefa) => {
      if (resultado.tipo === 'pedido') {
        setRecado(`${tarefa.titulo}: pronto! Agora é só esperar um adulto confirmar.`)
      } else {
        // O número vem da RESPOSTA, não do cálculo local: é o que foi gravado.
        const { pontos } = resultado.conclusao
        setRecado(`${tarefa.titulo}: feito! +${pontosPorExtenso(pontos)} na sua parte.`)
      }
      await depoisDeMudarTarefas(cache)
    },
  })

  const moradores = useMemo(
    () => new Map((casaQuery.data?.moradores ?? []).map((morador) => [morador.id, morador])),
    [casaQuery.data],
  )

  /**
   * Confirma antes, porque conclusão não se desfaz: é evento append-only, e
   * "desfazer" ainda não existe (migration 0007). Um toque errado seria ponto
   * para sempre na sua parte.
   */
  function confirmaConclusao(tarefa: Tarefa, souCrianca: boolean) {
    if (souCrianca) {
      Alert.alert(
        `Você fez "${tarefa.titulo}"?`,
        `Um adulto da casa vai confirmar. Depois disso, vale ${pontosPorExtenso(pontosDaTarefa(tarefa))} para você.`,
        [
          { text: 'Ainda não', style: 'cancel' },
          { text: 'Fiz', onPress: () => conclusao.mutate(tarefa) },
        ],
      )
      return
    }
    Alert.alert(
      `Concluir "${tarefa.titulo}"?`,
      `Vale ${pontosPorExtenso(pontosDaTarefa(tarefa))} para a sua parte.`,
      [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Concluir', onPress: () => conclusao.mutate(tarefa) },
      ],
    )
  }

  const consultas = [casaQuery, tarefasQuery, pontosQuery, pedidosQuery]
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
  if (casaQuery.isPending || !tarefasQuery.data || !pontosQuery.data) {
    return (
      <View style={estilos.centro}>
        <ActivityIndicator color={cores.moss} />
      </View>
    )
  }
  // A casa sumiu entre o boot e aqui: volta ao ramo do criador.
  if (!casaQuery.data) return <Redirect href="/nova-casa" />

  const { euId } = casaQuery.data
  const pontos = pontosQuery.data
  const lista = filtra(tarefasQuery.data, filtro, euId)
  const souCrianca = moradores.get(euId)?.papel === 'crianca'
  const pendentes = pedidosQuery.data ?? []
  const tarefasPorId = new Map(tarefasQuery.data.map((tarefa) => [tarefa.id, tarefa]))

  return (
    <View style={estilos.raiz}>
      <FlatList
        data={lista}
        keyExtractor={(tarefa) => tarefa.id}
        contentContainerStyle={estilos.conteudo}
        refreshControl={
          <RefreshControl
            refreshing={puxando}
            onRefresh={() => {
              setPuxando(true)
              void Promise.all(consultas.map((consulta) => consulta.refetch())).finally(() =>
                setPuxando(false),
              )
            }}
            colors={[cores.moss]}
            tintColor={cores.moss}
          />
        }
        ListHeaderComponent={
          <View style={estilos.cabecalho}>
            <Cartao style={estilos.pontos}>
              <View
                style={estilos.pontosItem}
                accessible
                accessibilityLabel={`Sua parte: ${pontosPorExtenso(pontos.suaParte)}`}
              >
                <Text style={estilos.pontosRotulo}>Sua parte</Text>
                <View style={estilos.pontosLinha}>
                  <Icone nome="star" tamanho={18} cor="amber" />
                  <Text style={estilos.pontosNumero}>{pontos.suaParte}</Text>
                </View>
              </View>
              <View style={estilos.pontosDivisoria} />
              <View
                style={estilos.pontosItem}
                accessible
                accessibilityLabel={`A casa: ${pontosPorExtenso(pontos.total)}`}
              >
                <Text style={estilos.pontosRotulo}>A casa</Text>
                <View style={estilos.pontosLinha}>
                  <Icone nome="home" tamanho={18} cor="moss" />
                  <Text style={estilos.pontosNumero}>{pontos.total}</Text>
                </View>
              </View>
            </Cartao>
            <AtalhoDeCompras />
            {recado ? <Aviso tom="nota" mensagem={recado} /> : null}
            {souCrianca ? null : (
              <>
                <ParaConfirmar pedidos={pendentes} tarefas={tarefasPorId} moradores={moradores} />
                <PrimeirosPassos
                  moradores={casaQuery.data.moradores.length}
                  suaParte={pontos.suaParte}
                />
              </>
            )}
            {conclusao.isError ? <Aviso mensagem={mensagemDoErro(conclusao.error)} /> : null}
            <Segmentos rotulo="Mostrar" opcoes={FILTROS} valor={filtro} aoEscolher={setFiltro} />
          </View>
        }
        ListEmptyComponent={
          <Aviso
            tom="nota"
            mensagem={souCrianca && filtro === 'todas' ? VAZIO_DA_CRIANCA : VAZIO[filtro]}
          />
        }
        renderItem={({ item }) => (
          <CartaoDeTarefa
            tarefa={item}
            moradores={moradores}
            euId={euId}
            aoAbrir={souCrianca ? undefined : () => router.push(`/tarefa/${item.id}`)}
            aoConcluir={
              // A criança pede Aberta e o Fixo dela; o resto o banco recusaria.
              souCrianca && item.modo !== 'aberta' && item.responsavelId !== euId
                ? undefined
                : () => confirmaConclusao(item, souCrianca)
            }
            concluindo={conclusao.isPending && conclusao.variables?.id === item.id}
            rotuloDoConcluir={souCrianca ? 'Fiz' : 'Concluir'}
            esperandoAdulto={souCrianca && pedidoDeHoje(pendentes, item.id) !== undefined}
          />
        )}
      />
      {souCrianca ? null : (
        <BotaoFlutuante rotulo="Nova tarefa" aoTocar={() => router.push('/tarefa/nova')} />
      )}
    </View>
  )
}

const estilos = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: cores.papel },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.papel },
  conteudo: { padding: espacos.lg, gap: espacos.sm, paddingBottom: espacos.xl * 3 },
  cabecalho: { gap: espacos.md, marginBottom: espacos.sm },
  pontos: { flexDirection: 'row', alignItems: 'center' },
  pontosItem: { flex: 1, gap: espacos.xs },
  pontosRotulo: { ...textos.rotulo, color: cores.cinza },
  pontosLinha: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  pontosNumero: { ...textos.titulo, color: cores.tinta },
  pontosDivisoria: { width: 1, alignSelf: 'stretch', backgroundColor: cores.linha, marginHorizontal: espacos.md },
})
