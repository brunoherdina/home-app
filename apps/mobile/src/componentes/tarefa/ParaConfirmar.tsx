import { useMutation, useQueryClient } from '@tanstack/react-query'
import { pontosDaTarefa, type MoradorPublico, type Pedido, type Tarefa } from '@casa/contracts'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Icone } from '../../design-system/componentes/Icone'
import { cores, espacos, pesos, textos } from '../../design-system/tokens'
import { aprovaPedido, recusaPedido } from '../../lib/api/pedidos'
import { depoisDeMudarTarefas } from '../../lib/api/tarefas'
import { mensagemDoErro } from '../../lib/erros'
import { pontosPorExtenso } from './rotulos'

type Props = {
  pedidos: readonly Pedido[]
  tarefas: ReadonlyMap<string, Tarefa>
  moradores: ReadonlyMap<string, MoradorPublico>
}

/**
 * O bloco "Para confirmar" do ADULTO na aba Tarefas: o que as crianças marcaram
 * como feito e espera alguém confirmar (ADR-0019). Qualquer adulto da casa
 * confirma; o primeiro que tocar decide, e o pedido some da lista dos outros.
 *
 * Confirmar é o que dá os pontos à criança. Recusar não tira nada: só libera
 * a criança para pedir de novo.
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
    Alert.alert(`Recusar "${titulo}"?`, `${quem} não ganha os pontos e pode marcar de novo.`, [
      { text: 'Voltar', style: 'cancel' },
      { text: 'Recusar', style: 'destructive', onPress: () => decisao.mutate({ pedido, aprovar: false }) },
    ])
  }

  return (
    <Cartao destaque="coral" tingido style={estilos.bloco}>
      <View style={estilos.cabecalho}>
        <Icone nome="hand-left-outline" tamanho={16} cor="coral" />
        <Text style={estilos.titulo}>
          Para confirmar · {pedidos.length}
        </Text>
      </View>
      {decisao.isError ? <Aviso mensagem={mensagemDoErro(decisao.error)} /> : null}
      {pedidos.map((pedido) => {
        const tarefa = tarefas.get(pedido.tarefaId)
        const quem = moradores.get(pedido.criancaId)?.apelido ?? 'A criança'
        const titulo = tarefa?.titulo ?? 'Tarefa'
        const vale = tarefa ? ` · vale ${pontosPorExtenso(pontosDaTarefa(tarefa))}` : ''
        const ocupado = decisao.isPending && decisao.variables?.pedido.id === pedido.id
        return (
          <View key={pedido.id} style={estilos.pedido}>
            <Text style={estilos.texto}>
              {quem} disse que fez <Text style={estilos.tarefa}>{titulo}</Text>
              {vale}
            </Text>
            <View style={estilos.botoes}>
              <Botao
                titulo="Confirmar"
                variante="primario"
                compacto
                icone="checkmark"
                aoTocar={() => decisao.mutate({ pedido, aprovar: true })}
                ocupado={ocupado && decisao.variables?.aprovar === true}
                desabilitado={ocupado}
              />
              <Botao
                titulo="Recusar"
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

const estilos = StyleSheet.create({
  bloco: { gap: espacos.sm },
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  titulo: { ...textos.rotulo, color: cores.tinta },
  pedido: { gap: espacos.xs, paddingTop: espacos.sm, borderTopWidth: 1, borderTopColor: cores.linha },
  texto: { ...textos.corpo, color: cores.tinta },
  tarefa: { ...pesos.medio },
  botoes: { flexDirection: 'row', gap: espacos.md },
})
