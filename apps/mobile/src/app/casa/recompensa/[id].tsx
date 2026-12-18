import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native'
import { FormularioDeRecompensa } from '../../../componentes/recompensas/FormularioDeRecompensa'
import { nomeDaRecompensa } from '../../../componentes/recompensas/rotulos'
import { Aviso } from '../../../design-system/componentes/Aviso'
import { Botao } from '../../../design-system/componentes/Botao'
import { cores, espacos } from '../../../design-system/tokens'
import {
  buscaRecompensas,
  chaveDasRecompensas,
  depoisDeMudarRecompensas,
  editaRecompensa,
  removeRecompensa,
} from '../../../lib/api/recompensas'
import { mensagemDoErro } from '../../../lib/erros'
import { useCores } from '../../../design-system/tema'

/**
 * Editar ou remover uma recompensa — o toque na linha dela, na aba Casa
 * (ADR-0029). Como a tela de tarefa, a recompensa vem da lista em cache: se
 * sumiu (outro adulto removeu), a tela diz isso em vez de abrir um formulário
 * vazio.
 */
export default function EditarRecompensa() {
  const cores = useCores()
  const { id } = useLocalSearchParams<{ id: string }>()
  const cache = useQueryClient()
  const consulta = useQuery({ queryKey: chaveDasRecompensas, queryFn: buscaRecompensas })

  const edicao = useMutation({
    mutationFn: (dados: Parameters<typeof editaRecompensa>[1]) => editaRecompensa(id, dados),
    onSuccess: async () => {
      await depoisDeMudarRecompensas(cache)
      router.back()
    },
  })

  // Remover volta ANTES de invalidar, como apagar tarefa: esperando o refetch,
  // a tela piscaria "não existe mais" no caminho de volta.
  const remocao = useMutation({
    mutationFn: () => removeRecompensa(id),
    onSuccess: () => {
      router.back()
      void depoisDeMudarRecompensas(cache)
    },
  })

  if (consulta.isPending) {
    return (
      <View style={estilos.centro}>
        <ActivityIndicator color={cores.principal} />
      </View>
    )
  }

  const recompensa = consulta.data?.find((candidata) => candidata.id === id)

  if (!recompensa) {
    return (
      <View style={estilos.sumiu}>
        <Aviso tom="nota" mensagem={consulta.isError ? mensagemDoErro(consulta.error) : 'Essa recompensa não existe mais.'} />
        <Botao titulo="Voltar" aoTocar={() => router.back()} />
      </View>
    )
  }

  /**
   * Remover não mexe em troca já feita: a liberada fica no histórico e no
   * saldo, e a que espera um adulto continua em "Para confirmar".
   */
  function confirmaRemocao() {
    Alert.alert(
      `Remover "${nomeDaRecompensa(recompensa!.titulo, recompensa!.minutos)}"?`,
      'Ela sai da lista das crianças. Trocas já liberadas ficam como estão, e pedido esperando continua para um adulto responder.',
      [
        { text: 'Manter', style: 'cancel' },
        { text: 'Remover', style: 'destructive', onPress: () => remocao.mutate() },
      ],
    )
  }

  const falha = edicao.error ?? remocao.error

  return (
    <FormularioDeRecompensa
      titulo="Ajustar a recompensa"
      legenda="Mudar o preço ou o tempo não muda troca já pedida."
      valoresIniciais={{ titulo: recompensa.titulo, minutos: recompensa.minutos, custo: recompensa.custo }}
      rotuloDoEnvio="Salvar"
      aoEnviar={(dados) => edicao.mutate(dados)}
      enviando={edicao.isPending}
      erro={falha ? mensagemDoErro(falha) : undefined}
      rodapeExtra={
        <Botao
          titulo="Remover recompensa"
          variante="texto"
          aoTocar={confirmaRemocao}
          ocupado={remocao.isPending}
          desabilitado={edicao.isPending}
        />
      }
    />
  )
}

const estilos = StyleSheet.create({
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.papel },
  sumiu: { flex: 1, padding: espacos.lg, gap: espacos.md, backgroundColor: cores.papel },
})
