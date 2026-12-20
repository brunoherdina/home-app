import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BONUS_MAXIMO, BONUS_MINIMO, type BonusDaCasa as Bonus } from '@casa/contracts'
import { StyleSheet, Switch, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Segmentos } from '../../design-system/componentes/Segmentos'
import { cores, espacos, textos } from '../../design-system/tokens'
import { useCores } from '../../design-system/tema'
import { buscaBonusDaCasa, chaveDoBonus, gravaBonusDaCasa } from '../../lib/api/casa'
import { depoisDeMudarTarefas } from '../../lib/api/chaves'
import { mensagemDoErro } from '../../lib/erros'
import { pontosPorExtenso } from './rotulos'

const OPCOES = Array.from({ length: BONUS_MAXIMO - BONUS_MINIMO + 1 }, (_, i) => {
  const pontos = String(BONUS_MINIMO + i)
  return { valor: pontos, rotulo: `+${pontos}` }
})

/**
 * O bônus da tarefa detestada como ajuste da casa (ADR-0038): liga ou
 * desliga, e escolhe quanto vale, de 1 a 5. Gravado no toque, como as chaves
 * de quem vê as marcas. Só o adulto vê este bloco; o servidor recusa a
 * criança de todo jeito.
 *
 * Depois de gravar, as tarefas são lidas de novo: cada uma traz o valor do
 * bônus da casa, e o cartão e o "vale tantos pontos" dependem dele.
 */
export function BonusDaCasa() {
  const paleta = useCores()
  const cache = useQueryClient()
  const consulta = useQuery({ queryKey: chaveDoBonus, queryFn: buscaBonusDaCasa })
  const gravacao = useMutation({
    mutationFn: gravaBonusDaCasa,
    onMutate: async (dados) => {
      await cache.cancelQueries({ queryKey: chaveDoBonus })
      const anterior = cache.getQueryData<Bonus>(chaveDoBonus)
      cache.setQueryData(chaveDoBonus, dados)
      return { anterior }
    },
    onError: (_erro, _dados, contexto) => {
      if (contexto?.anterior) cache.setQueryData(chaveDoBonus, contexto.anterior)
    },
    onSuccess: async (dados) => {
      cache.setQueryData(chaveDoBonus, dados)
      await depoisDeMudarTarefas(cache)
    },
  })

  if (consulta.isError || !consulta.data) return null
  const bonus = consulta.data

  return (
    <View style={estilos.grupo}>
      <View style={estilos.linha}>
        <Text style={estilos.rotulo}>Bônus da tarefa que todos detestam</Text>
        <Switch
          accessibilityLabel="Bônus da tarefa que todos detestam"
          value={bonus.ativo}
          onValueChange={(ativo) => gravacao.mutate({ ...bonus, ativo })}
          trackColor={{ true: paleta.principal, false: cores.cinza }}
          thumbColor={cores.papel}
        />
      </View>
      {bonus.ativo ? (
        <>
          <Segmentos
            rotulo="Quanto vale o bônus"
            opcoes={OPCOES}
            valor={String(bonus.pontos)}
            aoEscolher={(pontos) => gravacao.mutate({ ...bonus, pontos: Number(pontos) })}
          />
          <Text style={estilos.explicacao}>
            Em rodízio, quem estiver da vez numa tarefa que todos detestam ganha +
            {pontosPorExtenso(bonus.pontos)} além do peso dela.
          </Text>
        </>
      ) : (
        <Text style={estilos.explicacao}>
          Desligado: nenhuma tarefa dá bônus, nem as marcadas como detestadas.
        </Text>
      )}
      {gravacao.isError ? <Aviso mensagem={mensagemDoErro(gravacao.error)} /> : null}
    </View>
  )
}

const estilos = StyleSheet.create({
  grupo: { gap: espacos.sm },
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espacos.sm },
  rotulo: { ...textos.corpo, color: cores.tinta, flexShrink: 1 },
  explicacao: { ...textos.legenda, color: cores.cinza },
})
