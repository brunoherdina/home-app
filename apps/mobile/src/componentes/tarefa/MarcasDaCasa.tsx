import { useQuery } from '@tanstack/react-query'
import type { MoradorPublico } from '@casa/contracts'
import { StyleSheet, Text, View } from 'react-native'
import { cores, espacos, pesos, textos } from '../../design-system/tokens'
import { buscaMarcasDaCasa, chaveDaPreferencia } from '../../lib/api/tarefas'

const COMO_LER = { curto: 'curte', detesto: 'detesta' } as const

/**
 * O que outras pessoas marcaram nesta tarefa, quando elas deixam ver
 * (ADR-0037): o adulto que ligou "mostrar o que eu marco" e a criança cuja
 * chave um adulto ligou. Quem recorta é o servidor; sem ninguém para mostrar,
 * ou com erro, não aparece nada.
 */
export function MarcasDaCasa({ tarefaId, moradores }: { tarefaId: string; moradores: readonly MoradorPublico[] }) {
  const consulta = useQuery({
    queryKey: [...chaveDaPreferencia, tarefaId, 'casa'],
    queryFn: () => buscaMarcasDaCasa(tarefaId),
  })
  const nomes = new Map(moradores.map((morador) => [morador.id, morador.apelido]))
  const linhas = (consulta.data?.marcas ?? []).filter((marca) => nomes.has(marca.moradorId))
  if (linhas.length === 0) return null

  return (
    <View style={estilos.grupo}>
      <Text style={estilos.rotulo}>Quem deixa ver o que marcou</Text>
      {linhas.map((marca) => (
        <Text key={marca.moradorId} style={estilos.linha}>
          <Text style={estilos.nome}>{nomes.get(marca.moradorId)}</Text> {COMO_LER[marca.valor]}
        </Text>
      ))}
    </View>
  )
}

const estilos = StyleSheet.create({
  grupo: { gap: espacos.xs },
  rotulo: { ...textos.rotulo, color: cores.cinza },
  linha: { ...textos.corpo, color: cores.tinta },
  nome: { ...pesos.medio },
})
