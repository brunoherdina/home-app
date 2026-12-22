import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { pontosDaTarefa, type MoradorPublico, type Pedido, type Tarefa } from '@casa/contracts'
import type { ReactNode } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { cores, espacos, pesos, raios, textos } from '../../design-system/tokens'
import { aprovaPedido, recusaPedido } from '../../lib/api/pedidos'
import { depoisDeMudarTarefas } from '../../lib/api/tarefas'
import { mensagemDoErro } from '../../lib/erros'
import { buscaSaldoDaCrianca, chaveDoSaldo } from '../../lib/api/recompensas'
import { nomeDaRecompensa } from '../recompensas/rotulos'
import { pontosPorExtenso } from './rotulos'

type Props = {
  pedidos: readonly Pedido[]
  tarefas: ReadonlyMap<string, Tarefa>
  moradores: ReadonlyMap<string, MoradorPublico>
}

/**
 * O bloco "Para confirmar" do ADULTO na aba Tarefas: o que as crianças marcaram
 * como feito, e as trocas de pontos que elas pediram (ADR-0019, ADR-0022).
 * Qualquer adulto da casa decide; o primeiro que tocar decide, e o pedido some
 * da lista dos outros.
 *
 * Confirmar uma tarefa dá os pontos à criança; liberar uma troca desconta do
 * saldo dela. Recusar não mexe em nada: só libera a criança para pedir de novo.
 */
export function ParaConfirmar({ pedidos, tarefas, moradores }: Props) {
  const cache = useQueryClient()
  const decisao = useMutation({
    mutationFn: ({ pedido, aprovar }: { pedido: Pedido; aprovar: boolean }) =>
      aprovar ? aprovaPedido(pedido.id) : recusaPedido(pedido.id),
    // Mesmo no erro: um 409 "já decidido" quer dizer que outro adulto chegou
    // antes, e a lista certa é a que o servidor tem agora.
    onSettled: () => depoisDeMudarTarefas(cache),
  })

  if (pedidos.length === 0) return null

  function confirmaRecusa(pedido: Pedido, quem: string, titulo: string) {
    const troca = pedido.tipo === 'trocar_recompensa'
    const pergunta = troca ? `Agora não dá para "${titulo}"?` : `A tarefa "${titulo}" ainda não ficou pronta?`
    const consequencia = troca
      ? `Os pontos continuam com ${quem}, que pode pedir outra hora.`
      : `${quem} pode terminar e marcar Fiz de novo. Os pontos entram quando você confirmar.`
    Alert.alert(pergunta, consequencia, [
      { text: 'Voltar', style: 'cancel' },
      {
        text: troca ? 'Agora não' : 'Devolver',
        style: 'destructive',
        onPress: () => decisao.mutate({ pedido, aprovar: false }),
      },
    ])
  }

  return (
    <Cartao destaque="coral" tingido style={estilos.bloco}>
      <View style={estilos.cabecalho}>
        <View style={estilos.contador}>
          <Text style={estilos.numero}>{pedidos.length}</Text>
        </View>
        <Text style={estilos.titulo} accessibilityRole="header">
          para confirmar
        </Text>
      </View>
      {decisao.isError ? <Aviso mensagem={mensagemDoErro(decisao.error)} /> : null}
      {pedidos.map((pedido) => {
        const quem = moradores.get(pedido.criancaId)?.apelido ?? 'A criança'
        const ocupado = decisao.isPending && decisao.variables?.pedido.id === pedido.id
        const troca = pedido.tipo === 'trocar_recompensa'
        let titulo: string
        let frase: ReactNode
        if (pedido.tipo === 'trocar_recompensa') {
          titulo = nomeDaRecompensa(pedido.titulo, pedido.minutos)
          frase = (
            <>
              {quem} quer trocar {pontosPorExtenso(pedido.custo)} por{' '}
              <Text style={estilos.tarefa}>{titulo}</Text>
            </>
          )
        } else {
          const tarefa = tarefas.get(pedido.tarefaId)
          titulo = tarefa?.titulo ?? 'Tarefa'
          const vale = tarefa ? ` · vale ${pontosPorExtenso(pontosDaTarefa(tarefa))}` : ''
          frase = (
            <>
              {quem} disse que fez <Text style={estilos.tarefa}>{titulo}</Text>
              {vale}
            </>
          )
        }
        return (
          <View key={pedido.id} style={estilos.pedido}>
            <Text style={estilos.texto}>{frase}</Text>
            {troca ? <SaldoDaCrianca criancaId={pedido.criancaId} /> : null}
            <View style={estilos.botoes}>
              <Botao
                titulo={troca ? 'Liberar' : 'Confirmar'}
                variante="primario"
                compacto
                icone="checkmark"
                aoTocar={() => decisao.mutate({ pedido, aprovar: true })}
                ocupado={ocupado && decisao.variables?.aprovar === true}
                desabilitado={ocupado}
              />
              <Botao
                titulo={troca ? 'Agora não' : 'Devolver'}
                variante="texto"
                compacto
                aoTocar={() => confirmaRecusa(pedido, quem, titulo)}
                ocupado={ocupado && decisao.variables?.aprovar === false}
                desabilitado={ocupado}
              />
            </View>
          </View>
        )
      })}
    </Cartao>
  )
}

/**
 * O saldo de UMA criança, ao lado do pedido de troca dela — é o que o adulto
 * precisa para decidir. Nunca em lista, nunca de adulto (ADR-0022).
 */
function SaldoDaCrianca({ criancaId }: { criancaId: string }) {
  const consulta = useQuery({
    queryKey: [...chaveDoSaldo, criancaId],
    queryFn: () => buscaSaldoDaCrianca(criancaId),
  })
  if (!consulta.data) return null
  return <Text style={estilos.saldo}>Tem {pontosPorExtenso(consulta.data.saldo)} para trocar</Text>
}

const estilos = StyleSheet.create({
  saldo: { ...textos.legenda, color: cores.cinza },
  bloco: { gap: espacos.sm },
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  contador: {
    minWidth: 28,
    height: 28,
    paddingHorizontal: espacos.sm,
    borderRadius: raios.pilula,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.coral,
  },
  numero: { ...textos.corpo, ...pesos.forte, color: cores.superficie },
  titulo: { ...textos.subtitulo, color: cores.tinta },
  pedido: { gap: espacos.xs, paddingTop: espacos.sm, borderTopWidth: 1, borderTopColor: cores.linha },
  texto: { ...textos.corpo, color: cores.tinta },
  tarefa: { ...pesos.medio },
  botoes: { flexDirection: 'row', gap: espacos.md },
})
