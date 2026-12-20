import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PedidoDeTroca, Recompensa } from '@casa/contracts'
import { useCallback } from 'react'
import { Alert, ActivityIndicator, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Icone } from '../../design-system/componentes/Icone'
import { PilulaDePontos } from '../../design-system/componentes/PilulaDePontos'
import { espacos, pesos, raios, textos } from '../../design-system/tokens'
import { buscaCasa, chaveDaCasa } from '../../lib/api/casa'
import { buscaPedidos, chaveDosPedidos } from '../../lib/api/pedidos'
import { buscaTarefas, chaveDasTarefas } from '../../lib/api/tarefas'
import {
  buscaAjustesDaCrianca,
  buscaMeusAjustes,
  buscaMeuSaldo,
  buscaRecompensas,
  buscaSaldoDaCrianca,
  chaveDasRecompensas,
  chaveDosAjustes,
  chaveDoSaldo,
  comecaUsoDaTroca,
  depoisDeMudarRecompensas,
  pausaUsoDaTroca,
  pedeTroca,
  pedeTrocaPelaCrianca,
} from '../../lib/api/recompensas'
import { mensagemDoErro } from '../../lib/erros'
import { iconeDaRecompensa } from '../crianca/icones'
import { pedidosDaCrianca, tarefasDaCrianca } from '../crianca/listaDaCrianca'
import { pontosPorExtenso } from '../tarefa/rotulos'
import { regraDoDia, situacaoDaRecompensa } from './regraDoDia'
import { livreParaTrocar, nomeDaRecompensa, soTrocas } from './rotulos'
import { paraUsar, rodando, usada } from './tempoDaTroca'
import { TrocaParaUsar } from './TrocaParaUsar'
import { avisoDaVirada, inicioDeHoje } from './viradaDosPontos'
import { criaEstilos, useCores } from '../../design-system/tema'

/** Quantas trocas já usadas aparecem: as últimas, para lembrar o que já usou. */
const USADAS_NA_TELA = 3

/**
 * O que a CRIANÇA vê na aba Casa (ADR-0022): o saldo dela, o que dá para
 * trocar e as trocas que esperam um adulto. O saldo é só dela — o de outra
 * criança não existe nesta tela nem na resposta do servidor.
 *
 * O botão de trocar já desconta o que está reservado em troca pendente; se
 * mesmo assim o servidor recusar (um adulto liberou outra coisa antes), a
 * mensagem dele aparece.
 *
 * Com `criancaId`, é a mesma tela no celular de um adulto, na "Ver como"
 * (ADR-0033): o saldo e os ajustes daquela criança, e "Trocar" pede em nome
 * dela. O pedido nasce igual e um adulto libera em "Para confirmar".
 *
 * Troca liberada vira "Para usar" (ADR-0034): Começar, Pausar e a contagem do
 * que resta, quantas vezes sobrar tempo. Quando acaba, vai para "Já usadas".
 * Na "Ver como", o adulto começa e pausa pela criança.
 */
export function MinhasTrocas({ criancaId }: { criancaId?: string } = {}) {
  const cores = useCores()
  const estilos = useEstilos()
  const cache = useQueryClient()
  const pelaCrianca = criancaId !== undefined
  const saldoQuery = useQuery({
    queryKey: [...chaveDoSaldo, criancaId ?? 'eu'],
    queryFn: () => (pelaCrianca ? buscaSaldoDaCrianca(criancaId) : buscaMeuSaldo()),
  })
  const recompensasQuery = useQuery({ queryKey: chaveDasRecompensas, queryFn: buscaRecompensas })
  const pedidosQuery = useQuery({ queryKey: chaveDosPedidos, queryFn: () => buscaPedidos() })
  // As regras de hoje (ADR-0031, ADR-0032): o limite do dia, as obrigatórias e
  // quando o saldo zera. Sem elas
  // (servidor antigo, erro de rede), a tela segue como antes e o servidor
  // continua sendo quem recusa.
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  const tarefasQuery = useQuery({ queryKey: chaveDasTarefas, queryFn: buscaTarefas })
  const ajustesQuery = useQuery({
    queryKey: [...chaveDosAjustes, criancaId ?? 'eu'],
    queryFn: () => (pelaCrianca ? buscaAjustesDaCrianca(criancaId) : buscaMeusAjustes()),
  })

  const troca = useMutation({
    mutationFn: (recompensa: Recompensa) =>
      pelaCrianca ? pedeTrocaPelaCrianca(criancaId, recompensa.id) : pedeTroca(recompensa.id),
    onSettled: () => depoisDeMudarRecompensas(cache),
  })

  // Começar e Pausar (ADR-0034). A resposta já traz o tempo novo, mas a lista
  // inteira é refeita: é dela que a tela lê, e o momento da resposta é o ponto
  // de partida da contagem.
  const uso = useMutation({
    mutationFn: ({ troca, acao }: { troca: PedidoDeTroca; acao: 'comecar' | 'pausar' }) =>
      acao === 'comecar' ? comecaUsoDaTroca(troca.id) : pausaUsoDaTroca(troca.id),
    onSettled: () => cache.invalidateQueries({ queryKey: chaveDosPedidos }),
  })
  const aoAcabarOTempo = useCallback(() => {
    void cache.invalidateQueries({ queryKey: chaveDosPedidos })
  }, [cache])

  const consultas = [saldoQuery, recompensasQuery, pedidosQuery]
  const comErro = consultas.find((consulta) => consulta.isError)
  if (comErro) return <Aviso mensagem={mensagemDoErro(comErro.error)} />
  if (!saldoQuery.data || !recompensasQuery.data || !pedidosQuery.data) {
    return <ActivityIndicator color={cores.principal} />
  }

  const { saldo } = saldoQuery.data
  const euId = criancaId ?? casaQuery.data?.euId
  // A criança só recebe os pedidos dela; o adulto recebe os da casa, e aqui
  // só contam os daquela criança.
  const pedidos = pelaCrianca ? pedidosDaCrianca(pedidosQuery.data, criancaId) : pedidosQuery.data
  // O servidor já manda só as ativas para a criança; para o adulto, manda
  // todas, e aqui ficam só as que ela veria.
  const vitrine = pelaCrianca ? recompensasQuery.data.filter((r) => r.ativa) : recompensasQuery.data
  const livre = livreParaTrocar(saldo, pedidos, inicioDeHoje(ajustesQuery.data))
  const virada = avisoDaVirada(saldo, ajustesQuery.data)
  const trocas = soTrocas(pedidos)
  const esperando = trocas.filter((pedido) => pedido.estado === 'pendente')
  const regra = regraDoDia(
    ajustesQuery.data?.limiteDiario ?? null,
    euId && tarefasQuery.data ? tarefasDaCrianca(tarefasQuery.data, euId) : [],
    pedidos,
  )
  // A que está contando vem primeiro; depois, da liberada há mais tempo.
  const praUsar = trocas.filter(paraUsar).sort((a, b) => Number(rodando(b)) - Number(rodando(a)))
  const usadas = trocas.filter(usada).slice(-USADAS_NA_TELA).reverse()
  // Servidor sem o tempo da troca (anterior ao ADR-0034): a lista de antes.
  const liberadasSemTempo = trocas
    .filter((pedido) => pedido.estado === 'aprovado' && !pedido.uso)
    .slice(-USADAS_NA_TELA)
    .reverse()

  function confirmaTroca(recompensa: Recompensa) {
    Alert.alert(
      `Trocar por ${nomeDaRecompensa(recompensa.titulo, recompensa.minutos)}?`,
      `Custa ${pontosPorExtenso(recompensa.custo)}. Um adulto da casa vai liberar.`,
      [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Trocar', onPress: () => troca.mutate(recompensa) },
      ],
    )
  }

  return (
    <View style={estilos.grupo}>
      <Cartao destaque="amber" tingido style={estilos.saldo}>
        <View style={estilos.estrela}>
          <Icone nome="star" tamanho={28} cor="amber" />
        </View>
        <View
          style={estilos.saldoTexto}
          accessible
          accessibilityLabel={`Seus pontos para trocar: ${pontosPorExtenso(saldo)}`}
        >
          <Text style={estilos.numero}>{saldo}</Text>
          <Text style={estilos.saldoLegenda}>pontos para trocar</Text>
        </View>
      </Cartao>
      {virada ? <Text style={estilos.nota}>{virada}</Text> : null}

      {regra.obrigatoriasQueFaltam.length > 0 ? (
        <Aviso
          tom="nota"
          mensagem={`Primeiro as obrigatórias de hoje: ${regra.obrigatoriasQueFaltam
            .map((tarefa) => tarefa.titulo)
            .join(', ')}. Depois dá para trocar.`}
        />
      ) : regra.restaHoje !== null ? (
        <Text style={estilos.nota}>
          {regra.restaHoje > 0
            ? `Hoje ainda dá para gastar ${pontosPorExtenso(regra.restaHoje)}.`
            : 'Hoje já trocaste tudo o que dá. Amanhã tem mais.'}
        </Text>
      ) : null}

      {troca.isError ? <Aviso mensagem={mensagemDoErro(troca.error)} /> : null}

      {esperando.map((pedido) => (
        <Cartao key={pedido.id} destaque="amber" tingido style={estilos.linha}>
          <Icone nome="hourglass-outline" tamanho={22} cor="amber" />
          <Text style={estilos.corpoDaLinha}>
            {nomeDaRecompensa(pedido.titulo, pedido.minutos)}: esperando um adulto
          </Text>
        </Cartao>
      ))}

      {uso.isError ? <Aviso mensagem={mensagemDoErro(uso.error)} /> : null}

      {praUsar.length > 0 ? (
        <View style={estilos.liberadas}>
          <Text style={estilos.rotulo}>Para usar</Text>
          {praUsar.map((pedido) => (
            <TrocaParaUsar
              key={pedido.id}
              troca={pedido}
              recebidoEm={pedidosQuery.dataUpdatedAt}
              aoComecar={() => uso.mutate({ troca: pedido, acao: 'comecar' })}
              aoPausar={() => uso.mutate({ troca: pedido, acao: 'pausar' })}
              aoAcabar={aoAcabarOTempo}
              ocupado={uso.isPending && uso.variables?.troca.id === pedido.id}
              desabilitado={uso.isPending}
            />
          ))}
        </View>
      ) : null}

      {vitrine.length === 0 ? (
        <Text style={estilos.nota}>Ainda não tem recompensa. Um adulto da casa cria as recompensas.</Text>
      ) : (
        // Em grade de duas, como prateleira: a figura da atividade é o que a
        // criança reconhece primeiro, antes de ler.
        <View style={estilos.grade}>
          {vitrine.map((recompensa) => {
            const situacao = situacaoDaRecompensa(recompensa.custo, livre, regra)
            const falta = recompensa.custo - livre
            const ocupado = troca.isPending && troca.variables?.id === recompensa.id
            return (
              <Cartao key={recompensa.id} style={estilos.peca}>
                <View style={[estilos.figura, falta > 0 && estilos.figuraLonge]}>
                  <Icone
                    nome={iconeDaRecompensa(recompensa.titulo)}
                    tamanho={32}
                    cor={falta > 0 ? 'cinza' : 'moss'}
                  />
                </View>
                <Text style={estilos.titulo} numberOfLines={2}>
                  {nomeDaRecompensa(recompensa.titulo, recompensa.minutos)}
                </Text>
                <PilulaDePontos pontos={recompensa.custo} sinal={false} />
                <View style={estilos.rodapeDaPeca}>
                  {situacao.tipo === 'faltam' ? (
                    <Text style={estilos.falta}>Faltam {pontosPorExtenso(situacao.faltam)}</Text>
                  ) : situacao.tipo === 'depois_das_obrigatorias' ? (
                    <Text style={estilos.falta}>Depois das obrigatórias</Text>
                  ) : situacao.tipo === 'so_amanha' ? (
                    <Text style={estilos.falta}>Só amanhã</Text>
                  ) : (
                    <Botao
                      titulo="Trocar"
                      variante="suave"
                      compacto
                      aoTocar={() => confirmaTroca(recompensa)}
                      ocupado={ocupado}
                      desabilitado={troca.isPending}
                    />
                  )}
                </View>
              </Cartao>
            )
          })}
        </View>
      )}

      {usadas.length > 0 ? (
        <View style={estilos.liberadas}>
          <Text style={estilos.rotulo}>Já usadas</Text>
          {usadas.map((pedido) => (
            <View key={pedido.id} style={estilos.liberada}>
              <Icone nome="checkmark-circle" tamanho={20} cor="lime" />
              <Text style={estilos.corpoDaLinha}>
                {nomeDaRecompensa(pedido.titulo, pedido.minutos)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {liberadasSemTempo.length > 0 ? (
        <View style={estilos.liberadas}>
          <Text style={estilos.rotulo}>Liberadas</Text>
          {liberadasSemTempo.map((pedido) => (
            <View key={pedido.id} style={estilos.liberada}>
              <Icone nome="checkmark-circle" tamanho={20} cor="lime" />
              <Text style={estilos.corpoDaLinha}>
                {nomeDaRecompensa(pedido.titulo, pedido.minutos)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  )
}

const useEstilos = criaEstilos((cores) => ({
  grupo: { gap: espacos.sm },
  saldo: { flexDirection: 'row', alignItems: 'center', gap: espacos.md, paddingVertical: espacos.lg },
  estrela: {
    width: 52,
    height: 52,
    borderRadius: raios.pilula,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.superficie,
  },
  saldoTexto: { flex: 1 },
  numero: { ...textos.titulo, fontSize: 40, lineHeight: 46, color: cores.tinta },
  saldoLegenda: { ...textos.corpo, color: cores.tinta },
  rotulo: { ...textos.rotulo, color: cores.cinza },
  corpoDaLinha: { ...textos.corpo, color: cores.tinta, flex: 1 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  grade: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: espacos.sm },
  peca: { width: '48.5%', alignItems: 'center', gap: espacos.sm, paddingVertical: espacos.md },
  figura: {
    width: 64,
    height: 64,
    borderRadius: raios.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.principalClaro,
  },
  figuraLonge: { backgroundColor: cores.linha },
  titulo: { ...textos.corpo, ...pesos.medio, color: cores.tinta, textAlign: 'center' },
  rodapeDaPeca: { alignSelf: 'stretch', minHeight: 44, justifyContent: 'center' },
  falta: { ...textos.legenda, color: cores.cinza, textAlign: 'center' },
  nota: { ...textos.legenda, color: cores.cinza },
  liberadas: { gap: espacos.sm, paddingTop: espacos.sm },
  liberada: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
}))
