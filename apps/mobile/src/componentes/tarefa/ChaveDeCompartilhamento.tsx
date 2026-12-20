import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Compartilhamento } from '@casa/contracts'
import { StyleSheet, Switch, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { cores, espacos, textos } from '../../design-system/tokens'
import { useCores } from '../../design-system/tema'
import { mensagemDoErro } from '../../lib/erros'

type Props = {
  rotulo: string
  /** O que a chave quer dizer agora, ligada ou desligada. */
  explicacao: (ligada: boolean) => string
  chave: readonly unknown[]
  busca: () => Promise<Compartilhamento>
  grava: (dados: Compartilhamento) => Promise<Compartilhamento>
}

/**
 * Uma chave de quem vê as marcas de curto e detesto (ADR-0037), gravada no
 * toque. Serve às duas: a do adulto, na tela de marcar, e a de uma criança,
 * nos ajustes dela. Nasce desligada no servidor; erro ao ler some com a chave
 * em vez de mostrar um estado que não é o de verdade.
 */
export function ChaveDeCompartilhamento({ rotulo, explicacao, chave, busca, grava }: Props) {
  const paleta = useCores()
  const cache = useQueryClient()
  const consulta = useQuery({ queryKey: chave, queryFn: busca })
  const gravacao = useMutation({
    mutationFn: grava,
    onMutate: async (dados) => {
      await cache.cancelQueries({ queryKey: chave })
      const anterior = cache.getQueryData<Compartilhamento>(chave)
      cache.setQueryData(chave, dados)
      return { anterior }
    },
    onError: (_erro, _dados, contexto) => {
      if (contexto?.anterior) cache.setQueryData(chave, contexto.anterior)
    },
    onSuccess: (dados) => cache.setQueryData(chave, dados),
  })

  if (consulta.isError || !consulta.data) return null
  const ligada = consulta.data.outrosVeem

  return (
    <View style={estilos.grupo}>
      <View style={estilos.linha}>
        <Text style={estilos.rotulo}>{rotulo}</Text>
        <Switch
          accessibilityLabel={rotulo}
          value={ligada}
          onValueChange={(valor) => gravacao.mutate({ outrosVeem: valor })}
          trackColor={{ true: paleta.principal, false: cores.cinza }}
          thumbColor={cores.papel}
        />
      </View>
      <Text style={estilos.explicacao}>{explicacao(ligada)}</Text>
      {gravacao.isError ? <Aviso mensagem={mensagemDoErro(gravacao.error)} /> : null}
    </View>
  )
}

const estilos = StyleSheet.create({
  grupo: { gap: espacos.xs },
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espacos.sm },
  rotulo: { ...textos.corpo, color: cores.tinta, flexShrink: 1 },
  explicacao: { ...textos.legenda, color: cores.cinza },
})
