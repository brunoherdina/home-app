import { useMutation, useQueryClient } from '@tanstack/react-query'
import { pontosDaTarefa, type MoradorPublico, type Pedido, type Tarefa } from '@casa/contracts'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { cores, espacos, raios, textos } from '../../design-system/tokens'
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
    <View style={estilos.bloco}>
      <Text style={estilos.titulo}>Para confirmar</Text>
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
                variante="texto"
                aoTocar={() => decisao.mutate({ pedido, aprovar: true })}
                ocupado={ocupado && decisao.variables?.aprovar === true}
                desabilitado={ocupado}
              />
              <Botao
                titulo="Recusar"
                variante="texto"
                aoTocar={() => confirmaRecusa(pedido, quem, titulo)}
                ocupado={ocupado && decisao.variables?.aprovar === false}
                desabilitado={ocupado}
              />
            </View>
          </View>
        )
      })}
    </View>
  )
}

const estilos = StyleSheet.create({
  bloco: {
    gap: espacos.sm,
    padding: espacos.md,
    borderRadius: raios.md,
    borderWidth: 1,
    borderColor: cores.coral,
  },
  titulo: { ...textos.legenda, color: cores.cinza, textTransform: 'uppercase' },
  pedido: { gap: espacos.xs },
  texto: { ...textos.corpo, color: cores.tinta },
  tarefa: { fontWeight: '600' },
  botoes: { flexDirection: 'row', gap: espacos.md },
})
