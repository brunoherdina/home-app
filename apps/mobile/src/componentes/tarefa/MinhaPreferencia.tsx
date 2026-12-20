import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { MinhaPreferencia as Marca } from '@casa/contracts'
import { StyleSheet, Text, View } from 'react-native'
import { Chips, type Opcao } from '../../design-system/componentes/Chips'
import { cores, espacos, textos } from '../../design-system/tokens'
import {
  buscaMeuCompartilhamento,
  buscaMinhaPreferencia,
  chaveDaPreferencia,
  chaveDasMinhasPreferencias,
  chaveDoCompartilhamento,
  gravaMinhaPreferencia,
} from '../../lib/api/tarefas'
import { mensagemDoErro } from '../../lib/erros'

type Escolha = 'curto' | 'tanto_faz' | 'detesto'

const OPCOES: readonly Opcao<Escolha>[] = [
  { valor: 'curto', rotulo: 'Curto' },
  { valor: 'tanto_faz', rotulo: 'Tanto faz' },
  { valor: 'detesto', rotulo: 'Detesto' },
]

function comoEscolha(marca: Marca): Escolha {
  return marca.valor ?? 'tanto_faz'
}

function comoMarca(escolha: Escolha): Marca {
  return { valor: escolha === 'tanto_faz' ? null : escolha }
}

/**
 * "Curto", "Tanto faz" ou "Detesto" na tela da tarefa (ADR-0035, fatia 1).
 *
 * É da pessoa, não da tarefa: grava no toque, fora do "Salvar" do formulário,
 * que mexe no que é da casa inteira. A marca aparece na hora (otimista) e
 * volta ao que era se o servidor recusar.
 *
 * Servidor sem a rota (APK novo com servidor antigo) dá erro na leitura: a
 * escolha some em vez de mostrar uma marca que não grava.
 */
export function MinhaPreferencia({ tarefaId }: { tarefaId: string }) {
  const cache = useQueryClient()
  const chave = [...chaveDaPreferencia, tarefaId]
  const consulta = useQuery({ queryKey: chave, queryFn: () => buscaMinhaPreferencia(tarefaId) })
  // Quem vê o que eu marco (ADR-0037): a legenda diz a verdade.
  const compartilhamento = useQuery({
    queryKey: [...chaveDoCompartilhamento, 'eu'],
    queryFn: buscaMeuCompartilhamento,
  })

  const gravacao = useMutation({
    mutationFn: (marca: Marca) => gravaMinhaPreferencia(tarefaId, marca),
    onMutate: async (marca) => {
      await cache.cancelQueries({ queryKey: chave })
      const anterior = cache.getQueryData<Marca>(chave)
      cache.setQueryData(chave, marca)
      return { anterior }
    },
    onError: (_erro, _marca, contexto) => {
      if (contexto?.anterior) cache.setQueryData(chave, contexto.anterior)
    },
    onSuccess: (marca) => {
      cache.setQueryData(chave, marca)
      // A aba Tarefas ordena as Livres pelas minhas marcas.
      void cache.invalidateQueries({ queryKey: chaveDasMinhasPreferencias, exact: true })
    },
  })

  if (consulta.isError) return null

  return (
    <View style={estilos.grupo}>
      <Chips
        rotulo="O que você acha dela?"
        opcoes={OPCOES}
        valor={consulta.data ? comoEscolha(consulta.data) : undefined}
        aoEscolher={(escolha) => gravacao.mutate(comoMarca(escolha))}
        erro={gravacao.error ? mensagemDoErro(gravacao.error) : undefined}
      />
      <Text style={estilos.explicacao}>
        {compartilhamento.data?.outrosVeem
          ? 'Os outros adultos da casa veem o que você marcou. Isso se muda em "O que você curte e detesta", na aba Casa.'
          : 'Só você vê o que marcou. Ninguém da casa fica sabendo.'}
      </Text>
    </View>
  )
}

const estilos = StyleSheet.create({
  grupo: { gap: espacos.xs },
  explicacao: { ...textos.legenda, color: cores.cinza },
})
