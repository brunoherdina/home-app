import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import type { MoradorPublico } from '@casa/contracts'
import { Redirect, useNavigation, useRouter } from 'expo-router'
import { useLayoutEffect, useState } from 'react'
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { AvisoDeEmail } from '../../componentes/AvisoDeEmail'
import { CriancaNaCasa } from '../../componentes/Criancas'
import { MetaNaCasa } from '../../componentes/meta/MetaNaCasa'
import { MinhasTrocas } from '../../componentes/recompensas/MinhasTrocas'
import { Recompensas } from '../../componentes/recompensas/Recompensas'
import { SemConexao } from '../../componentes/SemConexao'
import { MudancaDoBonusEsperando } from '../../componentes/tarefa/MudancaDoBonusEsperando'
import { Avatar } from '../../design-system/componentes/Avatar'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Esqueleto } from '../../design-system/componentes/Esqueleto'
import { entradaEmCascata, rearranjo, saidaSuave } from '../../design-system/movimento'
import { cores, espacos, textos } from '../../design-system/tokens'
import { sai } from '../../lib/api/auth'
import { buscaCasa, chaveDaCasa } from '../../lib/api/casa'
import { ErroDaApi } from '../../lib/api/cliente'
import { chaveDasRecompensas, chaveDoSaldo } from '../../lib/api/chaves'
import { chaveDosPedidos } from '../../lib/api/pedidos'
import { useCores } from '../../design-system/tema'

/**
 * A aba Casa — quem mora aqui, convidar e sair. Para o adulto, também as
 * recompensas que os pontos compram; para a criança, o saldo dela e as trocas
 * (ADR-0022).
 *
 * Até o Épico 2 era aqui que a casa povoada listava as tarefas; com as abas
 * (decisão de escopo 6) a lista mora na aba Tarefas, e esta fica com o que é
 * da casa. O conteúdo de verdade dela — nível, ofensiva, meta coletiva — é o
 * Épico 3.
 *
 * O que esta tela NÃO mostra é tão deliberado quanto o que mostra: nenhum
 * morador tem contador nem pontos ao lado, e a lista não é ordenada por nada
 * que se pareça com desempenho (manifesto §2 — sem pódio, sem ranking). A
 * ordem vem do servidor, que a devolve por data de entrada.
 *
 * Desenho (revisão de dez/2026): o nome da casa vai no cabeçalho, uma lista só
 * de quem mora aqui (cada criança no próprio cartão, com o que o adulto faz por
 * ela), e cada formulário abre a própria tela (`app/casa/`), onde o teclado é
 * resolvido pela `Tela`. Antes os formulários cresciam no meio da rolagem e o
 * teclado cobria o campo.
 */
export default function Casa() {
  const cores = useCores()
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  const cache = useQueryClient()
  const router = useRouter()
  const navegacao = useNavigation()
  const [puxando, setPuxando] = useState(false)

  // O nome da casa no cabeçalho da aba, e não repetido num título dentro da
  // página logo abaixo do cabeçalho "Casa".
  const nomeDaCasa = casaQuery.data?.casa.nome
  useLayoutEffect(() => {
    if (nomeDaCasa) navegacao.setOptions({ headerTitle: nomeDaCasa })
  }, [navegacao, nomeDaCasa])

  /**
   * `cache.clear()` não é higiene, é correção: sem ele a casa e os moradores de
   * quem saiu ficam no cache, e a próxima pessoa a entrar NESTE aparelho vê a
   * tela da anterior no intervalo entre o login e a primeira resposta. Num app
   * de duas pessoas na mesma casa isso passa despercebido; em qualquer outro
   * caso é vazamento de dado entre contas.
   *
   * `sai()` nunca rejeita (lib/api/auth.ts) — não há `onError` a escrever.
   */
  const saida = useMutation({
    mutationFn: sai,
    onSuccess: () => {
      cache.clear()
      router.replace('/entrar')
    },
  })

  function confirmaSaida(souAdulto: boolean) {
    const volta = souAdulto
      ? 'Para voltar, é só entrar de novo com e-mail e senha.'
      : 'Para voltar, é só pedir um código novo para um adulto.'
    Alert.alert('Sair da conta?', volta, [
      { text: 'Ficar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: () => saida.mutate() },
    ])
  }

  function atualiza() {
    setPuxando(true)
    void Promise.all([
      cache.invalidateQueries({ queryKey: chaveDaCasa }),
      cache.invalidateQueries({ queryKey: chaveDasRecompensas }),
      cache.invalidateQueries({ queryKey: chaveDoSaldo }),
      cache.invalidateQueries({ queryKey: chaveDosPedidos }),
    ]).finally(() => setPuxando(false))
  }

  if (casaQuery.isPending) return <Esqueleto cartoes={3} />

  if (casaQuery.isError) {
    if (casaQuery.error instanceof ErroDaApi && casaQuery.error.status === 401) {
      return <Redirect href="/entrar" />
    }
    return (
      <SemConexao aoTentarDeNovo={() => void casaQuery.refetch()} ocupado={casaQuery.isFetching} />
    )
  }

  // A casa sumiu entre o boot e aqui (conta sem casa, cache limpo). Devolve ao
  // ramo do criador em vez de desenhar uma casa vazia que não existe.
  if (!casaQuery.data) return <Redirect href="/nova-casa" />

  const { euId, moradores } = casaQuery.data
  // O papel só decide o que a tela OFERECE. Quem barra a criança de convidar
  // ou cadastrar é o banco (ADR-0019); aqui é para ela não ver botão que daria
  // erro.
  const souAdulto = moradores.find((morador) => morador.id === euId)?.papel !== 'crianca'
  const adultos = moradores.filter((morador) => morador.papel !== 'crianca')
  const criancas = moradores.filter((morador) => morador.papel === 'crianca')
  // Para o adulto, cada criança ganha o próprio cartão (com ações); na lista
  // ficam só os adultos. Para a criança, todo mundo na lista, sem ação.
  const naLista = souAdulto ? adultos : moradores

  // Seções entram em cascata na abertura; quando uma criança entra ou sai, o
  // que está embaixo escorrega para o lugar novo em vez de pular.
  const quemMora = (indice: number) => (
    <Animated.View entering={entradaEmCascata(indice)} layout={rearranjo()} style={estilos.secao}>
      <Text style={estilos.rotulo}>Quem mora aqui</Text>
      <Cartao style={estilos.lista}>
        {naLista.map((morador, indice) => (
          <LinhaDeMorador
            key={morador.id}
            morador={morador}
            ehVoce={morador.id === euId}
            primeira={indice === 0}
          />
        ))}
      </Cartao>
      {souAdulto ? (
        <>
          {criancas.map((crianca) => (
            <Animated.View key={crianca.id} layout={rearranjo()} exiting={saidaSuave()}>
              <CriancaNaCasa crianca={crianca} />
            </Animated.View>
          ))}
          {criancas.length === 0 ? (
            <Text style={estilos.nota}>
              Criança mora na casa, tem tarefas e ganha pontos. O que ela marca como feito espera um
              adulto confirmar.
            </Text>
          ) : null}
          <Animated.View layout={rearranjo()} style={estilos.adicionar}>
            <View style={estilos.metade}>
              <Botao
                titulo="Convidar adulto"
                variante="suave"
                compacto
                icone="person-add-outline"
                aoTocar={() => router.push('/casa/convidar')}
              />
            </View>
            <View style={estilos.metade}>
              <Botao
                titulo="Adicionar criança"
                variante="suave"
                compacto
                icone="happy-outline"
                aoTocar={() => router.push('/casa/nova-crianca')}
              />
            </View>
          </Animated.View>
        </>
      ) : null}
    </Animated.View>
  )

  return (
    <ScrollView
      contentContainerStyle={estilos.conteudo}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={puxando}
          onRefresh={atualiza}
          colors={[cores.principal]}
          tintColor={cores.principal}
        />
      }
    >
      {souAdulto ? (
        <>
          {/* Só o adulto tem e-mail; o aviso some quando confirma (ADR-0025). */}
          <AvisoDeEmail />
          {/* Mudar o bônus espera o sim de todos os adultos (ADR-0038). */}
          <MudancaDoBonusEsperando euId={euId} />
          {quemMora(0)}
          {/* A meta de todo mundo (ADR-0042): aqui se combina; a barra mora em Tarefas. */}
          <MetaNaCasa />
          <Animated.View entering={entradaEmCascata(1)} layout={rearranjo()} style={estilos.secao}>
            <Text style={estilos.rotulo}>Recompensas</Text>
            <Recompensas />
          </Animated.View>
          {/* A marca de cada um (ADR-0035): só quem marcou vê. */}
          <View style={estilos.secao}>
            <Text style={estilos.rotulo}>Suas tarefas</Text>
            {/* Quem faz o quê (fatia 1 da revisão de UX): a mesma tela do passo
                dos Primeiros passos, para recombinar quando a casa mudar. */}
            <Botao
              titulo="Quem faz o quê"
              variante="suave"
              compacto
              icone="people-outline"
              aoTocar={() => router.push('/casa/combinar')}
            />
            <Botao
              titulo="O que você curte e detesta"
              variante="suave"
              compacto
              icone="heart-outline"
              aoTocar={() => router.push('/casa/preferencias')}
            />
          </View>
        </>
      ) : (
        <>
          {/* Para a criança, a troca vem primeiro: é o que ela abre esta aba
              para fazer (a aba se chama Trocas no aparelho dela). */}
          <Animated.View entering={entradaEmCascata(0)} layout={rearranjo()} style={estilos.secao}>
            <Text style={estilos.rotulo}>Trocar pontos</Text>
            <MinhasTrocas />
          </Animated.View>
          {/* A criança também marca o que curte e detesta (ADR-0037). */}
          <View style={estilos.secao}>
            <Text style={estilos.rotulo}>Suas tarefas</Text>
            <Botao
              titulo="O que você curte e detesta"
              variante="suave"
              compacto
              icone="heart-outline"
              aoTocar={() => router.push('/casa/preferencias')}
            />
          </View>
          {quemMora(1)}
        </>
      )}

      {/* Configurações num lugar só (ADR-0038): o bônus, quem vê as marcas, os
          ajustes das crianças e a cor do app. Perto do fim: é ajuste, feito de
          vez em quando, e não o que se abre a aba para ver. */}
      <View style={estilos.secao}>
        <Botao
          titulo="Configurações"
          variante="suave"
          compacto
          icone="settings-outline"
          aoTocar={() => router.push('/configuracoes')}
        />
      </View>

      {/* Variante `texto` e no fim da rolagem de propósito: sair é a ação mais
          rara desta tela e a única que custa digitar a senha de volta. */}
      <Animated.View entering={entradaEmCascata(2)} layout={rearranjo()} style={estilos.fim}>
        <Botao
          titulo="Sair da conta"
          variante="texto"
          icone="log-out-outline"
          aoTocar={() => confirmaSaida(souAdulto)}
          ocupado={saida.isPending}
        />
      </Animated.View>
    </ScrollView>
  )
}

/**
 * Apelido e cor, e nada além disso — é o `moradorPublicoSchema` desenhado.
 * Sem pontos nem contador ao lado da pessoa (manifesto §2, ADR-0010).
 */
function LinhaDeMorador({
  morador,
  ehVoce,
  primeira,
}: {
  morador: MoradorPublico
  ehVoce: boolean
  primeira: boolean
}) {
  return (
    <View style={[estilos.morador, !primeira && estilos.divisoria]}>
      <Avatar apelido={morador.apelido} cor={morador.cor} />
      <View style={estilos.quem}>
        <Text style={estilos.apelido} numberOfLines={1}>
          {ehVoce ? `${morador.apelido} (você)` : morador.apelido}
        </Text>
        <Text style={estilos.papel}>{morador.papel === 'crianca' ? 'Criança' : 'Adulto'}</Text>
      </View>
    </View>
  )
}

const estilos = StyleSheet.create({
  conteudo: { padding: espacos.lg, gap: espacos.xl, backgroundColor: cores.papel, flexGrow: 1 },
  secao: { gap: espacos.sm },
  rotulo: { ...textos.rotulo, color: cores.cinza },
  nota: { ...textos.legenda, color: cores.cinza },
  lista: { paddingVertical: 0, gap: 0 },
  morador: { flexDirection: 'row', alignItems: 'center', gap: espacos.md, paddingVertical: espacos.sm + espacos.xs },
  divisoria: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: cores.linha },
  quem: { flex: 1 },
  apelido: { ...textos.corpo, color: cores.tinta },
  papel: { ...textos.legenda, color: cores.cinza },
  adicionar: { flexDirection: 'row', gap: espacos.sm, paddingTop: espacos.xs },
  metade: { flex: 1 },
  fim: { paddingTop: espacos.md },
})
