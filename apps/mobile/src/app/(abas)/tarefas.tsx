import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { pontosDaTarefa, type Tarefa } from '@casa/contracts'
import { Redirect, useIsFocused, useRouter } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, RefreshControl, SectionList, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { PrimeirosPassos } from '../../componentes/PrimeirosPassos'
import { AtalhoDeCompras } from '../../componentes/compras/AtalhoDeCompras'
import { CartaoDaCrianca } from '../../componentes/crianca/CartaoDaCrianca'
import { TelaDeCelebracao, useCelebracao } from '../../componentes/crianca/Celebracao'
import {
  pedidoDeHoje,
  pontosParaGanharHoje,
  recompensasDaCrianca,
  tarefasDaCrianca,
} from '../../componentes/crianca/listaDaCrianca'
import { RecompensasDoDia } from '../../componentes/crianca/RecompensasDoDia'
import { progressoDasObrigatorias, separaObrigatorias } from '../../componentes/tarefa/obrigatoria'
import { outrosDiasPorUltimo, primeiraDeOutroDia } from '../../componentes/tarefa/frequencia'
import { jaCombinou } from '../../componentes/tarefa/combinar'
import { ConviteDeLembretes } from '../../componentes/lembretes/ConviteDeLembretes'
import { BarraDaMeta } from '../../componentes/meta/BarraDaMeta'
import { CartaoDeSaldo } from '../../componentes/recompensas/CartaoDeSaldo'
import { livreHoje, regraDoDia } from '../../componentes/recompensas/regraDoDia'
import { livreParaTrocar } from '../../componentes/recompensas/rotulos'
import { avisoPertoDaVirada, inicioDeHoje } from '../../componentes/recompensas/viradaDosPontos'
import { SemConexao } from '../../componentes/SemConexao'
import { CartaoDeTarefa } from '../../componentes/tarefa/CartaoDeTarefa'
import { ParaConfirmar } from '../../componentes/tarefa/ParaConfirmar'
import {
  feitasPorUltimo,
  filtraTarefas,
  filtroValido,
  opcoesDeFiltro,
  pelasMinhasMarcas,
  vazioDoFiltro,
  type Filtro,
} from '../../componentes/tarefa/filtro'
import { pontosPorExtenso } from '../../componentes/tarefa/rotulos'
import { Aviso } from '../../design-system/componentes/Aviso'
import { BotaoFlutuante } from '../../design-system/componentes/BotaoFlutuante'
import { Icone, type NomeDeIcone } from '../../design-system/componentes/Icone'
import { ChipsDeFiltro } from '../../design-system/componentes/ChipsDeFiltro'
import { Esqueleto } from '../../design-system/componentes/Esqueleto'
import {
  entradaDeAviso,
  saidaSuave,
  useCascataInicial,
  usePulsoAoMudar,
} from '../../design-system/movimento'
import { espacos, pesos, raios, textos, type Cor } from '../../design-system/tokens'
import { buscaCasa, buscaMeta, chaveDaCasa, chaveDaMeta } from '../../lib/api/casa'
import { ErroDaApi } from '../../lib/api/cliente'
import { buscaPedidos, chaveDosPedidos } from '../../lib/api/pedidos'
import {
  buscaMeusAjustes,
  buscaMeuSaldo,
  buscaRecompensas,
  chaveDasRecompensas,
  chaveDosAjustes,
  chaveDoSaldo,
} from '../../lib/api/recompensas'
import {
  buscaMinhasPreferencias,
  buscaPontos,
  buscaTarefas,
  chaveDasMinhasPreferencias,
  chaveDasTarefas,
  chaveDosPontos,
  concluiTarefa,
  depoisDeMudarTarefas,
} from '../../lib/api/tarefas'
import { mensagemDoErro } from '../../lib/erros'
import { criaEstilos, useCores, type CorDaPaleta } from '../../design-system/tema'

/** A criança não cria tarefa, então o vazio dela não fala do "+". */
const VAZIO_DA_CRIANCA = 'Tudo em dia por aqui. Quando tiver algo novo, aparece nesta tela.'

/**
 * Com a aba aberta no aparelho da criança, os pedidos e os pontos são lidos de
 * novo de tempos em tempos: é assim que "Esperando um adulto" vira festa sem
 * ela precisar puxar a tela.
 */
const MS_ENTRE_BUSCAS = 15_000

/** Quanto tempo o "+3 pontos" fica na tela depois de concluir. */
const MS_DO_RECADO = 4000

/**
 * Um dos dois números da linha do topo: a sua parte ou a casa. Pílula, e não
 * cartão, para o topo caber numa linha e as tarefas aparecerem logo.
 */
function PilulaDoTopo({
  rotulo,
  numero,
  icone,
  cor,
}: {
  rotulo: string
  numero: number
  icone: NomeDeIcone
  cor: CorDaPaleta
}) {
  const estilos = useEstilos()
  // O número dá um pulo quando muda (concluiu, um adulto confirmou).
  const pulso = usePulsoAoMudar(numero)
  return (
    <View
      style={estilos.pilula}
      accessible
      accessibilityLabel={`${rotulo}: ${pontosPorExtenso(numero)}`}
    >
      <Icone nome={icone} tamanho={18} cor={cor} />
      <View style={estilos.pilulaTextos}>
        <Text style={estilos.pilulaRotulo} numberOfLines={1}>
          {rotulo}
        </Text>
        <Animated.Text style={[estilos.pilulaNumero, pulso]}>{numero}</Animated.Text>
      </View>
    </View>
  )
}

/**
 * A aba Tarefas — o loop central do Épico 2: ver o que tem, concluir.
 *
 * Três leituras do cache: a casa (moradores e quem é você), as tarefas e os
 * pontos. Concluir invalida as três (`depoisDeMudarTarefas`), e a lista
 * reflete a vez que o rodízio passou adiante sem a tela recarregar.
 *
 * Os pontos aparecem aqui, uma vez, e em nenhum outro lugar: a SUA parte e a
 * da casa. Não há número ao lado de morador nenhum (ADR-0010).
 *
 * O topo é uma linha só (sua parte, a casa e o botão de Compras), e o filtro
 * fica preso no alto ao rolar: é uma SectionList de uma seção, com o filtro
 * no cabeçalho da seção, que gruda; o resto do topo rola junto com a lista.
 */
export default function Tarefas() {
  const cores = useCores()
  const estilos = useEstilos()
  const router = useRouter()
  // Os cartões entram em cascata na primeira vez que a lista aparece.
  const cascata = useCascataInicial()
  const cache = useQueryClient()
  const focada = useIsFocused()
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  const euDaCasa = casaQuery.data?.moradores.find((morador) => morador.id === casaQuery.data?.euId)
  const criancaId = euDaCasa?.papel === 'crianca' ? euDaCasa.id : null
  // Enquanto a aba está aberta, adulto e criança buscam de novo a cada 15s: o
  // adulto vê o "Para confirmar" chegar sem puxar a tela, e todos veem a
  // tarefa que outra pessoa acabou de fazer (ADR-0028). Fora da aba, ou com o
  // app em segundo plano (focusManager no _layout), para.
  const intervalo = focada ? MS_ENTRE_BUSCAS : false
  const tarefasQuery = useQuery({ queryKey: chaveDasTarefas, queryFn: buscaTarefas, refetchInterval: intervalo })
  const pontosQuery = useQuery({ queryKey: chaveDosPontos, queryFn: buscaPontos, refetchInterval: intervalo })
  // A meta da semana (ADR-0042). Erro aqui (servidor antigo) só some com a
  // barra: por isso ela não entra em `consultas`, que derruba a aba.
  const metaQuery = useQuery({ queryKey: chaveDaMeta, queryFn: buscaMeta, refetchInterval: intervalo })
  // O adulto vê os pendentes de todas as crianças ("Para confirmar"); a
  // criança vê só os dela ("Esperando um adulto"). Quem recorta é o banco.
  const pedidosQuery = useQuery({
    queryKey: [...chaveDosPedidos, 'pendente'],
    queryFn: () => buscaPedidos('pendente'),
    refetchInterval: intervalo,
  })
  // Só no aparelho da criança: o saldo dela (mesmo cache do cartão de trocas) e
  // as recompensas, para "O que dá para ganhar". Erro aqui some com a parte de
  // baixo em vez de derrubar a aba: as tarefas continuam.
  const saldoQuery = useQuery({
    queryKey: [...chaveDoSaldo, 'eu'],
    queryFn: buscaMeuSaldo,
    enabled: criancaId !== null,
    refetchInterval: intervalo,
  })
  // As MINHAS marcas de curto e detesto (ADR-0035, fatia 3): só no aparelho do
  // adulto, só para ordenar as Livres. Erro aqui deixa a ordem de sempre.
  const marcasQuery = useQuery({
    queryKey: chaveDasMinhasPreferencias,
    queryFn: buscaMinhasPreferencias,
    enabled: euDaCasa !== undefined && criancaId === null,
  })
  const minhasMarcas = useMemo(
    () => new Map((marcasQuery.data?.preferencias ?? []).map((marca) => [marca.tarefaId, marca.valor])),
    [marcasQuery.data],
  )
  const recompensasQuery = useQuery({
    queryKey: chaveDasRecompensas,
    queryFn: buscaRecompensas,
    enabled: criancaId !== null,
  })
  // O limite do dia (ADR-0031): sem ele, a dica de recompensas segue só o saldo.
  const ajustesQuery = useQuery({
    queryKey: [...chaveDosAjustes, 'eu'],
    queryFn: buscaMeusAjustes,
    enabled: criancaId !== null,
  })
  const celebracao = useCelebracao(criancaId, pontosQuery.data?.suaParte)
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [recado, setRecado] = useState<string | null>(null)
  // O giro do "puxar para atualizar" é do GESTO, não de qualquer refetch: as
  // invalidações de concluir também refazem as consultas, e o giro no topo a
  // cada conclusão pareceria a tela recarregando.
  const [puxando, setPuxando] = useState(false)

  // Voltar para a aba busca na hora o que mudou enquanto ela estava atrás (a
  // aba continua montada, então o React Query não faria isso sozinho).
  const jaFocou = useRef(false)
  useEffect(() => {
    if (!focada) return
    if (!jaFocou.current) {
      jaFocou.current = true // a primeira vez é a montagem, que já busca
      return
    }
    void cache.invalidateQueries({ queryKey: chaveDosPedidos })
    void cache.invalidateQueries({ queryKey: chaveDasTarefas })
  }, [focada, cache])

  useEffect(() => {
    if (!recado) return
    const relogio = setTimeout(() => setRecado(null), MS_DO_RECADO)
    return () => clearTimeout(relogio)
  }, [recado])

  const conclusao = useMutation({
    mutationFn: (tarefa: Tarefa) => concluiTarefa(tarefa.id),
    onSuccess: async (resultado, tarefa) => {
      if (resultado.tipo === 'pedido') {
        setRecado('Boa! Um adulto vai dar uma olhada.')
      } else {
        // O número vem da RESPOSTA, não do cálculo local: é o que foi gravado.
        const { pontos } = resultado.conclusao
        setRecado(`${tarefa.titulo}: feito. Valeu por cuidar da casa! +${pontosPorExtenso(pontos)} na sua parte.`)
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
      Alert.alert(`Terminou "${tarefa.titulo}"?`, 'Um adulto vai dar uma olhada.', [
        { text: 'Ainda não', style: 'cancel' },
        { text: 'Fiz', onPress: () => conclusao.mutate(tarefa) },
      ])
      return
    }
    Alert.alert(
      `Concluir "${tarefa.titulo}"?`,
      `${tarefa.valeHoje ? '' : 'Hoje não é dia dela, mas conta do mesmo jeito. '}Vale ${pontosPorExtenso(pontosDaTarefa(tarefa))} para a sua parte.`,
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
    return <Esqueleto comTopo />
  }
  // A casa sumiu entre o boot e aqui: volta ao ramo do criador.
  if (!casaQuery.data) return <Redirect href="/nova-casa" />

  const { euId } = casaQuery.data
  const pontos = pontosQuery.data
  const souCrianca = moradores.get(euId)?.papel === 'crianca'
  const { moradores: listaDeMoradores } = casaQuery.data
  // Uma pessoa que saiu da casa não deixa o filtro preso numa lista vazia.
  const filtroAtual = filtroValido(filtro, listaDeMoradores)
  const filtradas = souCrianca ? tarefasDaCrianca(tarefasQuery.data, euId) : filtraTarefas(tarefasQuery.data, filtroAtual)
  const lista = outrosDiasPorUltimo(
    feitasPorUltimo(
      !souCrianca && filtroAtual === 'livres' ? pelasMinhasMarcas(filtradas, minhasMarcas) : filtradas,
    ),
  )
  // A criança nem recebe as de outro dia (`tarefasDaCrianca`); o adulto vê no fim.
  const comecaOutrosDias = primeiraDeOutroDia(lista)
  const opcoes = opcoesDeFiltro(listaDeMoradores, euId).map((opcao) => ({
    valor: opcao.valor,
    rotulo: opcao.rotulo,
    amostra: opcao.cor ? (cores[opcao.cor as Cor] ?? cores.cinza) : undefined,
  }))
  const pendentes = pedidosQuery.data ?? []
  const tarefasPorId = new Map(tarefasQuery.data.map((tarefa) => [tarefa.id, tarefa]))

  const vazio = souCrianca ? VAZIO_DA_CRIANCA : vazioDoFiltro(filtroAtual, listaDeMoradores, euId)
  const secoes = souCrianca ? secoesDaCrianca(lista) : [{ key: 'tarefas', titulo: undefined, data: lista }]
  const saldo = saldoQuery.data?.saldo

  return (
    <View style={estilos.raiz}>
      <SectionList
        sections={secoes}
        keyExtractor={(tarefa) => tarefa.id}
        contentContainerStyle={estilos.conteudo}
        stickySectionHeadersEnabled
        refreshControl={
          <RefreshControl
            refreshing={puxando}
            onRefresh={() => {
              setPuxando(true)
              void Promise.all([...consultas, metaQuery].map((consulta) => consulta.refetch())).finally(() =>
                setPuxando(false),
              )
            }}
            colors={[cores.principal]}
            tintColor={cores.principal}
          />
        }
        ListHeaderComponent={
          <View style={estilos.cabecalho}>
            <View style={estilos.topo}>
              <PilulaDoTopo rotulo="Sua parte" numero={pontos.suaParte} icone="star" cor="amber" />
              <PilulaDoTopo rotulo="A casa" numero={pontos.total} icone="home" cor="principal" />
              <AtalhoDeCompras />
            </View>
            <BarraDaMeta dados={metaQuery.data} />
            {souCrianca ? (
              saldo !== undefined ? (
                <CartaoDeSaldo
                  pontos={saldo}
                  aoTrocar={() => router.push('/casa')}
                  aviso={avisoPertoDaVirada(saldo, ajustesQuery.data)}
                />
              ) : null
            ) : (
              <>
                <ParaConfirmar pedidos={pendentes} tarefas={tarefasPorId} moradores={moradores} />
                <PrimeirosPassos
                  moradores={casaQuery.data.moradores.length}
                  suaParte={pontos.suaParte}
                  marcouAlguma={marcasQuery.data ? marcasQuery.data.preferencias.length > 0 : undefined}
                  combinou={jaCombinou(tarefasQuery.data, listaDeMoradores)}
                />
              </>
            )}
            <ConviteDeLembretes
              euId={euId}
              souCrianca={souCrianca}
              confirmaPedidos={!souCrianca && listaDeMoradores.some((morador) => morador.papel === 'crianca')}
              jaFezAlgo={pontos.suaParte > 0}
            />
            {conclusao.isError ? <Aviso mensagem={mensagemDoErro(conclusao.error)} /> : null}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={estilos.filtro}>
            {souCrianca ? null : (
              <ChipsDeFiltro rotulo="Mostrar" opcoes={opcoes} valor={filtroAtual} aoEscolher={setFiltro} />
            )}
            {section.titulo ? (
              <Text accessibilityRole="header" style={estilos.tituloDaSecao}>
                {section.titulo}
              </Text>
            ) : null}
            {recado && section.key === secoes[0]?.key ? (
              <Animated.View
                entering={entradaDeAviso()}
                exiting={saidaSuave()}
                style={estilos.recado}
                accessibilityLiveRegion="polite"
              >
                <Icone nome="checkmark-circle" tamanho={18} cor="lime" />
                <Text style={estilos.recadoTexto}>{recado}</Text>
              </Animated.View>
            ) : null}
          </View>
        )}
        renderSectionFooter={({ section }) =>
          section.data.length === 0 && section.key !== 'opcionais' ? <Aviso tom="nota" mensagem={vazio} /> : null
        }
        ListFooterComponent={
          souCrianca && saldo !== undefined && recompensasQuery.data ? (
            <RecompensasDoDia
              recompensas={recompensasDaCrianca(recompensasQuery.data)}
              livre={livreHoje(
                livreParaTrocar(saldo, pendentes, inicioDeHoje(ajustesQuery.data)),
                regraDoDia(ajustesQuery.data?.limiteDiario ?? null, lista, pendentes),
              )}
              paraGanharHoje={pontosParaGanharHoje(lista, pendentes)}
              aoTrocar={() => router.push('/casa')}
            />
          ) : null
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={cascata(index)} style={estilos.item}>
            {item.id === comecaOutrosDias ? (
              <Text accessibilityRole="header" style={[estilos.tituloDaSecao, estilos.outrosDias]}>
                Outros dias
              </Text>
            ) : null}
            {souCrianca ? (
              <CartaoDaCrianca
                tarefa={item}
                aoFazer={() => confirmaConclusao(item, true)}
                fazendo={conclusao.isPending && conclusao.variables?.id === item.id}
                esperandoAdulto={pedidoDeHoje(pendentes, item.id) !== undefined}
              />
            ) : (
              <CartaoDeTarefa
                tarefa={item}
                moradores={moradores}
                euId={euId}
                aoAbrir={() => router.push(`/tarefa/${item.id}`)}
                aoConcluir={() => confirmaConclusao(item, false)}
                concluindo={conclusao.isPending && conclusao.variables?.id === item.id}
              />
            )}
          </Animated.View>
        )}
      />
      {souCrianca ? null : (
        <BotaoFlutuante rotulo="Nova tarefa" aoTocar={() => router.push('/tarefa/nova')} />
      )}
      <TelaDeCelebracao celebracao={celebracao.atual} aoFechar={celebracao.proxima} />
    </View>
  )
}

/**
 * A lista da criança em duas partes quando ela tem obrigatória hoje (ADR-0030):
 * primeiro o combinado do dia, com quantas já estão feitas, depois o "mais
 * pontos". Sem obrigatória hoje, é a lista de sempre, sem título.
 */
function secoesDaCrianca(lista: Tarefa[]) {
  const { obrigatorias, opcionais } = separaObrigatorias(lista)
  if (obrigatorias.length === 0) return [{ key: 'tarefas', titulo: undefined, data: lista }]
  const { feitas, total } = progressoDasObrigatorias(obrigatorias)
  return [
    { key: 'obrigatorias', titulo: `O combinado de hoje · ${feitas} de ${total}`, data: obrigatorias },
    { key: 'opcionais', titulo: opcionais.length > 0 ? 'Se quiser ajudar mais' : undefined, data: opcionais },
  ]
}

const useEstilos = criaEstilos((cores) => ({
  raiz: { flex: 1, backgroundColor: cores.papel },
  conteudo: { paddingHorizontal: espacos.lg, paddingTop: espacos.md, paddingBottom: espacos.xl * 3 },
  cabecalho: { gap: espacos.md, marginBottom: espacos.sm },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  pilula: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: espacos.sm,
    minHeight: 48,
    paddingHorizontal: espacos.md,
    borderRadius: raios.pilula,
    backgroundColor: cores.amberClaro,
  },
  pilulaTextos: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: espacos.xs,
  },
  pilulaRotulo: { ...textos.legenda, color: cores.cinza, flexShrink: 1 },
  pilulaNumero: { ...textos.subtitulo, color: cores.tinta },
  // Fundo de papel: o filtro gruda no alto e os cartões passam por baixo dele.
  filtro: { gap: espacos.sm, paddingVertical: espacos.sm, backgroundColor: cores.papel },
  recado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espacos.sm,
    paddingHorizontal: espacos.md,
    paddingVertical: espacos.sm,
    borderRadius: raios.pilula,
    backgroundColor: cores.principalClaro,
  },
  recadoTexto: { ...textos.legenda, ...pesos.medio, color: cores.principal, flexShrink: 1 },
  item: { marginBottom: espacos.sm },
  tituloDaSecao: { ...textos.corpo, ...pesos.forte, color: cores.tinta },
  outrosDias: { marginTop: espacos.md, marginBottom: espacos.sm },
}))
