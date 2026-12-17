import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Recompensa } from '@casa/contracts'
import { Alert, ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Icone } from '../../design-system/componentes/Icone'
import { PilulaDePontos } from '../../design-system/componentes/PilulaDePontos'
import { cores, espacos, pesos, raios, textos } from '../../design-system/tokens'
import { buscaPedidos, chaveDosPedidos } from '../../lib/api/pedidos'
import {
  buscaMeuSaldo,
  buscaRecompensas,
  chaveDasRecompensas,
  chaveDoSaldo,
  depoisDeMudarRecompensas,
  pedeTroca,
} from '../../lib/api/recompensas'
import { mensagemDoErro } from '../../lib/erros'
import { iconeDaRecompensa } from '../crianca/icones'
import { pontosPorExtenso } from '../tarefa/rotulos'
import { livreParaTrocar, minutosPorExtenso, soTrocas } from './rotulos'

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
  const cache = useQueryClient()
  const saldoQuery = useQuery({ queryKey: [...chaveDoSaldo, 'eu'], queryFn: buscaMeuSaldo })
  const recompensasQuery = useQuery({ queryKey: chaveDasRecompensas, queryFn: buscaRecompensas })
  const pedidosQuery = useQuery({ queryKey: chaveDosPedidos, queryFn: () => buscaPedidos() })

  const troca = useMutation({
    mutationFn: (recompensa: Recompensa) => pedeTroca(recompensa.id),
    onSettled: () => depoisDeMudarRecompensas(cache),
  })

  const consultas = [saldoQuery, recompensasQuery, pedidosQuery]
  const comErro = consultas.find((consulta) => consulta.isError)
  if (comErro) return <Aviso mensagem={mensagemDoErro(comErro.error)} />
  if (!saldoQuery.data || !recompensasQuery.data || !pedidosQuery.data) {
    return <ActivityIndicator color={cores.moss} />
  }

  const { saldo } = saldoQuery.data
  const livre = livreParaTrocar(saldo, pedidosQuery.data)
  const trocas = soTrocas(pedidosQuery.data)
  const esperando = trocas.filter((pedido) => pedido.estado === 'pendente')
  const liberadas = trocas
    .filter((pedido) => pedido.estado === 'aprovado')
    .slice(-LIBERADAS_NA_TELA)
    .reverse()

  function confirmaTroca(recompensa: Recompensa) {
    Alert.alert(
      `Trocar por ${minutosPorExtenso(recompensa.minutos)} de ${recompensa.titulo}?`,
      `Custa ${pontosPorExtenso(recompensa.custo)}. Um adulto da casa vai liberar.`,
      [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Trocar', onPress: () => troca.mutate(recompensa) },
      ],
    )
  }

  return (
    <View style={estilos.grupo}>
      <Cartao style={estilos.saldo}>
        <Icone nome="star" tamanho={22} cor="amber" />
        <View
          style={estilos.saldoTexto}
          accessible
          accessibilityLabel={`Seus pontos para trocar: ${pontosPorExtenso(saldo)}`}
        >
          <Text style={estilos.rotulo}>Seus pontos para trocar</Text>
          <Text style={estilos.numero}>{saldo}</Text>
        </View>
      </Cartao>

      {troca.isError ? <Aviso mensagem={mensagemDoErro(troca.error)} /> : null}

      {esperando.map((pedido) => (
        <Cartao key={pedido.id} destaque="amber" tingido style={estilos.linha}>
          <Icone nome="hourglass-outline" tamanho={22} cor="amber" />
          <Text style={estilos.corpoDaLinha}>
            {minutosPorExtenso(pedido.minutos)} de {pedido.titulo}: esperando um adulto
          </Text>
        </Cartao>
      ))}

      {recompensasQuery.data.length === 0 ? (
        <Text style={estilos.nota}>Ainda não tem recompensa. Um adulto da casa cria as recompensas.</Text>
      ) : (
        recompensasQuery.data.map((recompensa) => {
          const falta = recompensa.custo - livre
          const ocupado = troca.isPending && troca.variables?.id === recompensa.id
          return (
            <Cartao key={recompensa.id} style={estilos.linha}>
              <View style={estilos.figura}>
                <Icone nome={iconeDaRecompensa(recompensa.titulo)} tamanho={28} cor="moss" />
              </View>
              <View style={estilos.textoDaLinha}>
                <Text style={estilos.titulo}>
                  {minutosPorExtenso(recompensa.minutos)} de {recompensa.titulo}
                </Text>
                <PilulaDePontos pontos={recompensa.custo} sinal={false} />
                {falta > 0 ? <Text style={estilos.nota}>Faltam {pontosPorExtenso(falta)}</Text> : null}
              </View>
              <Botao
                titulo="Trocar"
                variante="suave"
                compacto
                aoTocar={() => confirmaTroca(recompensa)}
                ocupado={ocupado}
                desabilitado={falta > 0 || troca.isPending}
              />
            </Cartao>
          )
        })
      )}

      {liberadas.length > 0 ? (
        <View style={estilos.liberadas}>
          <Text style={estilos.rotulo}>Liberadas</Text>
          {liberadas.map((pedido) => (
            <Text key={pedido.id} style={estilos.nota}>
              {minutosPorExtenso(pedido.minutos)} de {pedido.titulo}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  )
}

const estilos = StyleSheet.create({
  grupo: { gap: espacos.sm },
  saldo: { flexDirection: 'row', alignItems: 'center', gap: espacos.md },
  saldoTexto: { gap: espacos.xs },
  rotulo: { ...textos.rotulo, color: cores.cinza },
  numero: { ...textos.titulo, color: cores.tinta },
  corpoDaLinha: { ...textos.corpo, color: cores.tinta, flex: 1 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  textoDaLinha: { flex: 1, gap: espacos.xs },
  figura: {
    width: 52,
    height: 52,
    borderRadius: raios.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.mossClaro,
  },
  titulo: { ...textos.corpo, ...pesos.medio, color: cores.tinta },
  nota: { ...textos.legenda, color: cores.cinza },
  liberadas: { gap: espacos.xs, paddingTop: espacos.sm },
})
