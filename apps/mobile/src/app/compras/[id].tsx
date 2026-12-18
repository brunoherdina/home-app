import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  listaTerminou,
  type DetalheDaListaDeCompra,
  type ItemDeCompra,
} from '@casa/contracts'
import { Redirect, Stack, router, useIsFocused, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import {
  Alert,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native'
import Animated from 'react-native-reanimated'
import { SemConexao } from '../../componentes/SemConexao'
import { faltamPorExtenso, rotuloDoItem, separaItens } from '../../componentes/compras/rotulos'
import { useSouCrianca } from '../../componentes/compras/useSouCrianca'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Campo } from '../../design-system/componentes/Campo'
import { Esqueleto } from '../../design-system/componentes/Esqueleto'
import { Pressionavel } from '../../design-system/componentes/Pressionavel'
import { entradaSuave, rearranjo, saidaSuave } from '../../design-system/movimento'
import { espacos, pesos, raios, textos } from '../../design-system/tokens'
import { buscaCasa, chaveDaCasa } from '../../lib/api/casa'
import { ErroDaApi } from '../../lib/api/cliente'
import {
  adicionaItem,
  apagaItem,
  buscaLista,
  chaveDasCompras,
  depoisDeMudarCompras,
  limpaComprados,
  marcaComprado,
} from '../../lib/api/compras'
import { concluiTarefa, depoisDeMudarTarefas } from '../../lib/api/tarefas'
import { mensagemDoErro } from '../../lib/erros'
import { criaEstilos, useCores } from '../../design-system/tema'

/**
 * Sem realtime ainda (ADR-0021): com a lista aberta, busca de novo a cada 15 s
 * — o bastante para quem está no mercado ver o que alguém acabou de pôr. O
 * Épico 3b troca isso pelo canal ao vivo.
 */
const MS_ENTRE_BUSCAS = 15_000

/**
 * Uma lista de compras: pôr item, marcar comprado, limpar os comprados.
 *
 * Criança vê e põe item; marcar, apagar e limpar é de adulto (ADR-0021). A
 * tela só esconde os botões — quem recusa de verdade é a policy (0013).
 */
export default function ListaDeCompras() {
  const cores = useCores()
  const estilos = useEstilos()
  const { id } = useLocalSearchParams<{ id: string }>()
  const cache = useQueryClient()
  const focada = useIsFocused()
  const souCrianca = useSouCrianca()
  const chave = [...chaveDasCompras, id]

  const listaQuery = useQuery({
    queryKey: chave,
    queryFn: () => buscaLista(id),
    refetchInterval: focada ? MS_ENTRE_BUSCAS : false,
  })
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })

  const [nome, setNome] = useState('')
  const [quantidade, setQuantidade] = useState('')
  const [puxando, setPuxando] = useState(false)
  const [recado, setRecado] = useState<string | null>(null)

  const adicao = useMutation({
    mutationFn: () => adicionaItem(id, { nome, quantidade }),
    onSuccess: async () => {
      // Só limpa o que foi digitado quando o servidor guardou: sem sinal no
      // mercado, o texto fica para tentar de novo.
      setNome('')
      setQuantidade('')
      await depoisDeMudarCompras(cache)
    },
  })

  /** Marca na hora e desfaz se o servidor recusar: no mercado, cada toque conta. */
  const marcacao = useMutation({
    mutationFn: (item: ItemDeCompra) => marcaComprado(id, item.id, item.compradoEm === null),
    onMutate: async (item) => {
      await cache.cancelQueries({ queryKey: chave })
      const antes = cache.getQueryData<DetalheDaListaDeCompra>(chave)
      if (antes) {
        cache.setQueryData<DetalheDaListaDeCompra>(chave, {
          ...antes,
          itens: antes.itens.map((outro) =>
            outro.id === item.id
              ? { ...outro, compradoEm: outro.compradoEm ? null : new Date().toISOString() }
              : outro,
          ),
        })
      }
      return { antes }
    },
    onError: (_erro, _item, contexto) => {
      if (contexto?.antes) cache.setQueryData(chave, contexto.antes)
    },
    onSettled: () => depoisDeMudarCompras(cache),
  })

  const remocao = useMutation({
    mutationFn: (item: ItemDeCompra) => apagaItem(id, item.id),
    onSuccess: () => depoisDeMudarCompras(cache),
  })

  const limpeza = useMutation({
    mutationFn: () => limpaComprados(id),
    onSuccess: () => depoisDeMudarCompras(cache),
  })

  const conclusao = useMutation({
    mutationFn: (tarefaId: string) => concluiTarefa(tarefaId),
    onSuccess: async (resultado) => {
      setRecado(
        resultado.tipo === 'pedido'
          ? 'Pronto! Agora é só esperar um adulto confirmar a tarefa.'
          : 'Tarefa concluída.',
      )
      await depoisDeMudarTarefas(cache)
    },
  })

  if (listaQuery.error instanceof ErroDaApi && listaQuery.error.status === 401) {
    return <Redirect href="/entrar" />
  }
  if (listaQuery.error instanceof ErroDaApi && listaQuery.error.status === 404) {
    return (
      <View style={estilos.centro}>
        <Aviso tom="nota" mensagem="Essa lista não existe mais." />
        <Botao titulo="Voltar para as listas" variante="texto" aoTocar={() => router.back()} />
      </View>
    )
  }
  if (listaQuery.isError && !listaQuery.data) {
    return (
      <SemConexao aoTentarDeNovo={() => void listaQuery.refetch()} ocupado={listaQuery.isFetching} />
    )
  }
  if (!listaQuery.data) return <Esqueleto cartoes={2} />

  const lista = listaQuery.data
  const { itens } = lista
  const { faltam, comprados } = separaItens(itens)
  const souAdulto = souCrianca === false
  const tarefa = lista.tarefaId
    ? casaQuery.data?.tarefas.find((outra) => outra.id === lista.tarefaId)
    : undefined
  const ofereceConcluir = tarefa !== undefined && listaTerminou(itens) && recado === null

  const erro = [adicao, marcacao, remocao, limpeza, conclusao].find((m) => m.isError)?.error

  function confirmaRemocao(item: ItemDeCompra) {
    Alert.alert(`Tirar "${item.nome}" da lista?`, undefined, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Tirar', style: 'destructive', onPress: () => remocao.mutate(item) },
    ])
  }

  function confirmaLimpeza() {
    Alert.alert(
      'Limpar os comprados?',
      `${comprados.length === 1 ? 'O item comprado sai' : `Os ${comprados.length} itens comprados saem`} da lista.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Limpar', style: 'destructive', onPress: () => limpeza.mutate() },
      ],
    )
  }

  return (
    <>
      <Stack.Screen options={{ title: lista.nome }} />
      <ScrollView
        style={estilos.raiz}
        contentContainerStyle={estilos.conteudo}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={puxando}
            onRefresh={() => {
              setPuxando(true)
              void listaQuery.refetch().finally(() => setPuxando(false))
            }}
            colors={[cores.principal]}
            tintColor={cores.principal}
          />
        }
      >
        <View style={estilos.formulario}>
          <Campo
            rotulo="O que falta"
            value={nome}
            onChangeText={setNome}
            autoCapitalize="sentences"
            maxLength={60}
            placeholder="Pão"
            returnKeyType="done"
            onSubmitEditing={() => {
              if (nome.trim()) adicao.mutate()
            }}
          />
          <Campo
            rotulo="Quanto (se quiser)"
            value={quantidade}
            onChangeText={setQuantidade}
            maxLength={30}
            placeholder="2 kg"
          />
          <Botao
            titulo="Adicionar"
            aoTocar={() => adicao.mutate()}
            ocupado={adicao.isPending}
            desabilitado={nome.trim() === ''}
          />
        </View>

        {erro ? <Aviso mensagem={mensagemDoErro(erro)} /> : null}
        {recado ? <Aviso tom="nota" mensagem={recado} /> : null}

        {ofereceConcluir ? (
          <Animated.View entering={entradaSuave()} exiting={saidaSuave()} style={estilos.oferta}>
            <Text style={estilos.textoDaOferta}>
              Tudo comprado. Concluir a tarefa &quot;{tarefa.titulo}&quot;?
            </Text>
            <Botao
              titulo="Concluir a tarefa"
              aoTocar={() => conclusao.mutate(tarefa.id)}
              ocupado={conclusao.isPending}
            />
          </Animated.View>
        ) : null}

        {/* Marcar um item o leva de "faltam" para "Comprados": ele some de um
            lado e aparece do outro, e o resto da lista escorrega para o lugar. */}
        <Animated.Text layout={rearranjo()} style={estilos.secao}>
          {faltamPorExtenso(faltam.length)}
        </Animated.Text>
        {faltam.map((item) => (
          <Animated.View key={item.id} layout={rearranjo()} entering={entradaSuave()} exiting={saidaSuave()}>
            <LinhaDoItem
              item={item}
              podeMexer={souAdulto}
              aoTocar={() => marcacao.mutate(item)}
              aoSegurar={() => confirmaRemocao(item)}
            />
          </Animated.View>
        ))}

        {comprados.length > 0 ? (
          <>
            <Animated.Text layout={rearranjo()} entering={entradaSuave()} style={estilos.secao}>
              Comprados
            </Animated.Text>
            {comprados.map((item) => (
              <Animated.View
                key={item.id}
                layout={rearranjo()}
                entering={entradaSuave()}
                exiting={saidaSuave()}
              >
                <LinhaDoItem
                  item={item}
                  podeMexer={souAdulto}
                  aoTocar={() => marcacao.mutate(item)}
                  aoSegurar={() => confirmaRemocao(item)}
                />
              </Animated.View>
            ))}
          </>
        ) : null}

        {souAdulto ? (
          <Animated.View layout={rearranjo()} style={estilos.acoes}>
            {comprados.length > 0 ? (
              <Botao
                titulo="Limpar comprados"
                variante="texto"
                aoTocar={confirmaLimpeza}
                ocupado={limpeza.isPending}
              />
            ) : null}
            <Botao
              titulo="Editar lista"
              variante="texto"
              aoTocar={() => router.push(`/compras/editar/${lista.id}`)}
            />
          </Animated.View>
        ) : souCrianca ? (
          <Text style={estilos.nota}>Um adulto da casa marca o que foi comprado.</Text>
        ) : null}
      </ScrollView>
    </>
  )
}

type PropsDaLinha = {
  item: ItemDeCompra
  podeMexer: boolean
  aoTocar: () => void
  aoSegurar: () => void
}

function LinhaDoItem({ item, podeMexer, aoTocar, aoSegurar }: PropsDaLinha) {
  const estilos = useEstilos()
  const comprado = item.compradoEm !== null
  return (
    <Pressionavel
      accessibilityRole={podeMexer ? 'checkbox' : 'text'}
      accessibilityState={podeMexer ? { checked: comprado } : undefined}
      accessibilityLabel={rotuloDoItem(item)}
      accessibilityHint={podeMexer ? 'Toque para marcar. Segure para tirar da lista.' : undefined}
      disabled={!podeMexer}
      onPress={aoTocar}
      onLongPress={aoSegurar}
      encolhe={0.98}
      style={estilos.item}
    >
      <View style={[estilos.caixa, comprado && estilos.caixaMarcada]} />
      <Text style={[estilos.nomeDoItem, comprado && estilos.riscado]}>{rotuloDoItem(item)}</Text>
    </Pressionavel>
  )
}

const useEstilos = criaEstilos((cores) => ({
  raiz: { flex: 1, backgroundColor: cores.papel },
  centro: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: espacos.md,
    padding: espacos.lg,
    backgroundColor: cores.papel,
  },
  conteudo: { padding: espacos.lg, gap: espacos.sm, paddingBottom: espacos.xl * 2 },
  formulario: { gap: espacos.xs },
  oferta: {
    gap: espacos.sm,
    padding: espacos.md,
    borderRadius: raios.md,
    backgroundColor: cores.principalClaro,
  },
  textoDaOferta: { ...textos.corpo, color: cores.tinta },
  secao: { ...textos.legenda, color: cores.cinza, ...pesos.medio, marginTop: espacos.md },
  item: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: espacos.md,
    paddingVertical: espacos.sm,
  },
  caixa: {
    width: 24,
    height: 24,
    borderRadius: raios.sm,
    borderWidth: 2,
    borderColor: cores.principal,
  },
  caixaMarcada: { backgroundColor: cores.principal },
  nomeDoItem: { ...textos.corpo, color: cores.tinta, flexShrink: 1 },
  riscado: { textDecorationLine: 'line-through', color: cores.cinza },
  acoes: { marginTop: espacos.lg, gap: espacos.xs },
  nota: { ...textos.legenda, color: cores.cinza, marginTop: espacos.lg },
}))
