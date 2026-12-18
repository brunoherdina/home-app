import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LUGARES_SUGERIDOS, type ListaDeCompra } from '@casa/contracts'
import { Redirect, useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  View,
} from 'react-native'
import { SemConexao } from '../../componentes/SemConexao'
import { faltamPorExtenso } from '../../componentes/compras/rotulos'
import { useSouCrianca } from '../../componentes/compras/useSouCrianca'
import { Aviso } from '../../design-system/componentes/Aviso'
import { BotaoFlutuante } from '../../design-system/componentes/BotaoFlutuante'
import { espacos, pesos, raios, textos, sombras } from '../../design-system/tokens'
import { ErroDaApi } from '../../lib/api/cliente'
import { buscaListas, chaveDasCompras, criaLista, depoisDeMudarCompras } from '../../lib/api/compras'
import { mensagemDoErro } from '../../lib/erros'
import { criaEstilos, useCores } from '../../design-system/tema'

/**
 * As listas de compras da casa, uma por lugar (ADR-0021).
 *
 * Sem realtime ainda: a tela busca de novo sempre que volta a ficar visível e
 * no puxar para baixo. O Épico 3b troca isso pelo canal ao vivo.
 */
export default function Compras() {
  const cores = useCores()
  const estilos = useEstilos()
  const router = useRouter()
  const cache = useQueryClient()
  const souCrianca = useSouCrianca()
  const listas = useQuery({ queryKey: chaveDasCompras, queryFn: buscaListas })
  const [puxando, setPuxando] = useState(false)

  // Voltar do detalhe ou de outro app traz o "faltam" de quem comprou.
  const { refetch } = listas
  useFocusEffect(
    useCallback(() => {
      void refetch()
    }, [refetch]),
  )

  // O atalho da tela vazia cria a lista com um toque e já abre ela.
  const criacao = useMutation({
    mutationFn: (nome: string) => criaLista({ nome }),
    onSuccess: async (lista) => {
      await depoisDeMudarCompras(cache)
      router.push(`/compras/${lista.id}`)
    },
  })

  if (listas.error instanceof ErroDaApi && listas.error.status === 401) {
    return <Redirect href="/entrar" />
  }
  if (listas.isError) {
    return <SemConexao aoTentarDeNovo={() => void listas.refetch()} ocupado={listas.isFetching} />
  }
  if (!listas.data) {
    return (
      <View style={estilos.centro}>
        <ActivityIndicator color={cores.principal} />
      </View>
    )
  }

  const vazio = souCrianca ? (
    <Aviso tom="nota" mensagem="Nenhuma lista ainda. Um adulto da casa cria as listas." />
  ) : (
    <View style={estilos.vazio}>
      <Text style={estilos.explicacao}>
        Uma lista para cada lugar. Toque num deles para começar, ou em + para dar outro nome.
      </Text>
      <View style={estilos.sugestoes}>
        {LUGARES_SUGERIDOS.map((lugar) => (
          <Pressable
            key={lugar}
            accessibilityRole="button"
            accessibilityLabel={`Criar a lista ${lugar}`}
            disabled={criacao.isPending}
            onPress={() => criacao.mutate(lugar)}
            style={({ pressed }) => [estilos.sugestao, pressed && estilos.pressionado]}
          >
            <Text style={estilos.textoDaSugestao}>{lugar}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  )

  return (
    <View style={estilos.raiz}>
      <FlatList
        data={listas.data}
        keyExtractor={(lista) => lista.id}
        contentContainerStyle={estilos.conteudo}
        refreshControl={
          <RefreshControl
            refreshing={puxando}
            onRefresh={() => {
              setPuxando(true)
              void listas.refetch().finally(() => setPuxando(false))
            }}
            colors={[cores.principal]}
            tintColor={cores.principal}
          />
        }
        ListHeaderComponent={
          criacao.isError ? <Aviso mensagem={mensagemDoErro(criacao.error)} /> : null
        }
        ListEmptyComponent={vazio}
        renderItem={({ item }) => (
          <CartaoDaLista lista={item} aoAbrir={() => router.push(`/compras/${item.id}`)} />
        )}
      />
      {souCrianca === false ? (
        <BotaoFlutuante rotulo="Nova lista" aoTocar={() => router.push('/compras/nova')} />
      ) : null}
    </View>
  )
}

function CartaoDaLista({ lista, aoAbrir }: { lista: ListaDeCompra; aoAbrir: () => void }) {
  const estilos = useEstilos()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${lista.nome}. ${faltamPorExtenso(lista.faltam)}`}
      onPress={aoAbrir}
      style={({ pressed }) => [estilos.cartao, pressed && estilos.pressionado]}
    >
      <Text style={estilos.nome}>{lista.nome}</Text>
      <Text style={lista.faltam > 0 ? estilos.faltam : estilos.nada}>
        {faltamPorExtenso(lista.faltam)}
      </Text>
    </Pressable>
  )
}

const useEstilos = criaEstilos((cores) => ({
  raiz: { flex: 1, backgroundColor: cores.papel },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.papel },
  conteudo: { padding: espacos.lg, gap: espacos.sm, paddingBottom: espacos.xl * 3 },
  cartao: {
    minHeight: 64,
    justifyContent: 'center',
    padding: espacos.md,
    borderRadius: raios.md,
    backgroundColor: cores.superficie,
    ...sombras.cartao,
    gap: espacos.xs,
  },
  pressionado: { opacity: 0.85 },
  nome: { ...textos.corpo, color: cores.tinta, ...pesos.medio },
  faltam: { ...textos.legenda, color: cores.principal, ...pesos.medio },
  nada: { ...textos.legenda, color: cores.cinza },
  vazio: { gap: espacos.md },
  explicacao: { ...textos.corpo, color: cores.cinza },
  sugestoes: { flexDirection: 'row', flexWrap: 'wrap', gap: espacos.sm },
  sugestao: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: espacos.md,
    borderRadius: raios.pilula,
    backgroundColor: cores.principalClaro,
  },
  textoDaSugestao: { ...textos.corpo, color: cores.principal, ...pesos.medio },
}))
