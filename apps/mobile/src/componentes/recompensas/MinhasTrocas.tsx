import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Recompensa } from '@casa/contracts'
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
  buscaMeusAjustes,
  buscaMeuSaldo,
  buscaRecompensas,
  chaveDasRecompensas,
  chaveDosAjustes,
  chaveDoSaldo,
  depoisDeMudarRecompensas,
  pedeTroca,
} from '../../lib/api/recompensas'
import { mensagemDoErro } from '../../lib/erros'
import { iconeDaRecompensa } from '../crianca/icones'
import { tarefasDaCrianca } from '../crianca/listaDaCrianca'
import { pontosPorExtenso } from '../tarefa/rotulos'
import { regraDoDia, situacaoDaRecompensa } from './regraDoDia'
import { livreParaTrocar, nomeDaRecompensa, soTrocas } from './rotulos'
import { avisoDaVirada, inicioDeHoje } from './viradaDosPontos'
import { criaEstilos, useCores } from '../../design-system/tema'

/** Quantas trocas liberadas aparecem: as últimas, para lembrar o que já usou. */
const LIBERADAS_NA_TELA = 3

/**
 * O que a CRIANÇA vê na aba Casa (ADR-0022): o saldo dela, o que dá para
 * trocar e as trocas que esperam um adulto. O saldo é só dela — o de outra
 * criança não existe nesta tela nem na resposta do servidor.
 *
 * O botão de trocar já desconta o que está reservado em troca pendente; se
 * mesmo assim o servidor recusar (um adulto liberou outra coisa antes), a
 * mensagem dele aparece.
 */
export function MinhasTrocas() {
  const cores = useCores()
  const estilos = useEstilos()
  const cache = useQueryClient()
  const saldoQuery = useQuery({ queryKey: [...chaveDoSaldo, 'eu'], queryFn: buscaMeuSaldo })
  const recompensasQuery = useQuery({ queryKey: chaveDasRecompensas, queryFn: buscaRecompensas })
  const pedidosQuery = useQuery({ queryKey: chaveDosPedidos, queryFn: () => buscaPedidos() })
  // As regras de hoje (ADR-0031, ADR-0032): o limite do dia, as obrigatórias e
  // quando o saldo zera. Sem elas
  // (servidor antigo, erro de rede), a tela segue como antes e o servidor
  // continua sendo quem recusa.
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  const tarefasQuery = useQuery({ queryKey: chaveDasTarefas, queryFn: buscaTarefas })
  const ajustesQuery = useQuery({ queryKey: [...chaveDosAjustes, 'eu'], queryFn: buscaMeusAjustes })

  const troca = useMutation({
    mutationFn: (recompensa: Recompensa) => pedeTroca(recompensa.id),
    onSettled: () => depoisDeMudarRecompensas(cache),
  })

  const consultas = [saldoQuery, recompensasQuery, pedidosQuery]
  const comErro = consultas.find((consulta) => consulta.isError)
  if (comErro) return <Aviso mensagem={mensagemDoErro(comErro.error)} />
  if (!saldoQuery.data || !recompensasQuery.data || !pedidosQuery.data) {
    return <ActivityIndicator color={cores.principal} />
  }

  const { saldo } = saldoQuery.data
  const livre = livreParaTrocar(saldo, pedidosQuery.data, inicioDeHoje(ajustesQuery.data))
  const virada = avisoDaVirada(saldo, ajustesQuery.data)
  const trocas = soTrocas(pedidosQuery.data)
  const esperando = trocas.filter((pedido) => pedido.estado === 'pendente')
  const euId = casaQuery.data?.euId
  const regra = regraDoDia(
    ajustesQuery.data?.limiteDiario ?? null,
    euId && tarefasQuery.data ? tarefasDaCrianca(tarefasQuery.data, euId) : [],
    pedidosQuery.data,
  )
  const liberadas = trocas
    .filter((pedido) => pedido.estado === 'aprovado')
    .slice(-LIBERADAS_NA_TELA)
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

      {recompensasQuery.data.length === 0 ? (
        <Text style={estilos.nota}>Ainda não tem recompensa. Um adulto da casa cria as recompensas.</Text>
      ) : (
        // Em grade de duas, como prateleira: a figura da atividade é o que a
        // criança reconhece primeiro, antes de ler.
        <View style={estilos.grade}>
          {recompensasQuery.data.map((recompensa) => {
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

      {liberadas.length > 0 ? (
        <View style={estilos.liberadas}>
          <Text style={estilos.rotulo}>Liberadas</Text>
          {liberadas.map((pedido) => (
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
