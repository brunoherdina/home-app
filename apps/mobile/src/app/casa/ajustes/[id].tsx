import { LIMITE_DIARIO_MAXIMO } from '@casa/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Switch, Text, View } from 'react-native'
import { Aviso } from '../../../design-system/componentes/Aviso'
import { Botao } from '../../../design-system/componentes/Botao'
import { Campo } from '../../../design-system/componentes/Campo'
import { Tela } from '../../../design-system/componentes/Tela'
import { espacos, textos } from '../../../design-system/tokens'
import { criaEstilos, useCores } from '../../../design-system/tema'
import { leCusto } from '../../../componentes/recompensas/rotulos'
import { buscaCasa, chaveDaCasa } from '../../../lib/api/casa'
import { buscaAjustesDaCrianca, chaveDosAjustes, gravaAjustesDaCrianca } from '../../../lib/api/recompensas'
import { mensagemDoErro } from '../../../lib/erros'

/** O limite que a chave sugere ao ser ligada: um ponto de partida, um toque para mudar. */
const LIMITE_SUGERIDO = 10

/**
 * Os ajustes de UMA criança (ADR-0031), que um adulto configura: o limite de
 * pontos que ela pode gastar em trocas num dia. A regra das obrigatórias vale
 * sempre e não tem chave: a tela só lembra dela.
 *
 * Quem garante tudo é o servidor: a criança que abrisse esta tela levaria 403
 * ao salvar.
 */
export default function AjustesDaCrianca() {
  const cores = useCores()
  const estilos = useEstilos()
  const cache = useQueryClient()
  const { id } = useLocalSearchParams<{ id: string }>()
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  const ajustesQuery = useQuery({ queryKey: [...chaveDosAjustes, id], queryFn: () => buscaAjustesDaCrianca(id) })

  const [limitado, setLimitado] = useState(false)
  const [texto, setTexto] = useState(String(LIMITE_SUGERIDO))
  const [carregou, setCarregou] = useState(false)

  // Uma vez, quando os ajustes chegam: depois disso a tela é de quem edita.
  useEffect(() => {
    if (carregou || !ajustesQuery.data) return
    setCarregou(true)
    const { limiteDiario } = ajustesQuery.data
    setLimitado(limiteDiario !== null)
    if (limiteDiario !== null) setTexto(String(limiteDiario))
  }, [ajustesQuery.data, carregou])

  const gravacao = useMutation({
    mutationFn: (limiteDiario: number | null) => gravaAjustesDaCrianca(id, { limiteDiario }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: chaveDosAjustes })
      router.back()
    },
  })

  const crianca = casaQuery.data?.moradores.find((morador) => morador.id === id && morador.papel === 'crianca')

  if (casaQuery.isPending || ajustesQuery.isPending) {
    return (
      <View style={estilos.centro}>
        <ActivityIndicator color={cores.principal} />
      </View>
    )
  }

  if (!crianca) {
    return (
      <Tela
        titulo="Criança não encontrada"
        legenda="Ela pode ter sido removida da casa."
        rodape={<Botao titulo="Voltar" aoTocar={() => router.back()} />}
      >
        {casaQuery.isError ? <Aviso mensagem={mensagemDoErro(casaQuery.error)} /> : null}
      </Tela>
    )
  }

  const limite = leCusto(texto)
  const limiteValido = limite !== null && limite >= 1 && limite <= LIMITE_DIARIO_MAXIMO
  const erroDoLimite =
    limitado && !limiteValido ? `Um número de 1 a ${LIMITE_DIARIO_MAXIMO}.` : undefined

  function salva() {
    if (!limitado) return gravacao.mutate(null)
    if (limiteValido) gravacao.mutate(limite)
  }

  return (
    <Tela
      titulo={`Ajustes de ${crianca.apelido}`}
      legenda="As regras das trocas dela."
      rodape={<Botao titulo="Salvar" aoTocar={salva} ocupado={gravacao.isPending} />}
    >
      {ajustesQuery.isError ? <Aviso mensagem={mensagemDoErro(ajustesQuery.error)} /> : null}
      {gravacao.isError ? <Aviso mensagem={mensagemDoErro(gravacao.error)} /> : null}

      <View style={estilos.grupo}>
        <View style={estilos.linha}>
          <Text style={estilos.rotulo}>Limite de pontos por dia</Text>
          <Switch
            accessibilityLabel="Limite de pontos por dia"
            value={limitado}
            onValueChange={setLimitado}
            trackColor={{ true: cores.principal, false: cores.cinza }}
            thumbColor={cores.papel}
          />
        </View>
        <Text style={estilos.explicacao}>
          {limitado
            ? `${crianca.apelido} pode trocar até este tanto de pontos por dia, contando as trocas que esperam um adulto.`
            : `Sem limite, ${crianca.apelido} troca o quanto o saldo deixar.`}
        </Text>
        {limitado ? (
          <Campo
            rotulo="Até quantos pontos por dia"
            value={texto}
            onChangeText={setTexto}
            keyboardType="number-pad"
            maxLength={3}
            erro={erroDoLimite}
          />
        ) : null}
      </View>

      <View style={estilos.grupo}>
        <Text style={estilos.rotulo}>Obrigatórias antes das trocas</Text>
        <Text style={estilos.explicacao}>
          Enquanto {crianca.apelido} não fizer as tarefas obrigatórias do dia, as trocas daquele dia esperam. As
          obrigatórias se marcam em cada tarefa.
        </Text>
      </View>
    </Tela>
  )
}

const useEstilos = criaEstilos((cores) => ({
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.papel },
  grupo: { gap: espacos.sm },
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rotulo: { ...textos.corpo, color: cores.tinta, flexShrink: 1 },
  explicacao: { ...textos.legenda, color: cores.cinza },
}))
