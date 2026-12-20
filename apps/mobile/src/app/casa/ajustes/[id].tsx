import { LIMITE_DIARIO_MAXIMO, ZERA_PADRAO, type ZeraEm, type ZeraOsPontos } from '@casa/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Switch, Text, View } from 'react-native'
import { Aviso } from '../../../design-system/componentes/Aviso'
import { Botao } from '../../../design-system/componentes/Botao'
import { Campo } from '../../../design-system/componentes/Campo'
import { Chips } from '../../../design-system/componentes/Chips'
import { Tela } from '../../../design-system/componentes/Tela'
import { espacos, textos } from '../../../design-system/tokens'
import { criaEstilos, useCores } from '../../../design-system/tema'
import { leCusto } from '../../../componentes/recompensas/rotulos'
import { DIAS_POR_EXTENSO, diaDoMesPorExtenso, viradaDeHoje } from '../../../componentes/recompensas/viradaDosPontos'
import { ORDEM_DA_SEMANA } from '../../../componentes/tarefa/obrigatoria'
import { buscaCasa, chaveDaCasa } from '../../../lib/api/casa'
import { buscaAjustesDaCrianca, chaveDosAjustes, gravaAjustesDaCrianca } from '../../../lib/api/recompensas'
import { ChaveDeCompartilhamento } from '../../../componentes/tarefa/ChaveDeCompartilhamento'
import {
  buscaCompartilhamentoDaCrianca,
  chaveDoCompartilhamento,
  gravaCompartilhamentoDaCrianca,
} from '../../../lib/api/tarefas'
import { mensagemDoErro } from '../../../lib/erros'

/** O limite que a chave sugere ao ser ligada: um ponto de partida, um toque para mudar. */
const LIMITE_SUGERIDO = 10

const QUANDO_ZERA: readonly { valor: ZeraEm; rotulo: string }[] = [
  { valor: 'mes', rotulo: 'Todo mês' },
  { valor: 'semana', rotulo: 'Toda semana' },
  { valor: 'nunca', rotulo: 'Nunca' },
]

/** De segunda a domingo, como o resto do app. O valor é o dia (0 = domingo) em texto. */
const DIAS_DA_SEMANA = ORDEM_DA_SEMANA.map((dia) => ({ valor: String(dia), rotulo: DIAS_POR_EXTENSO[dia] }))

/** O dia da semana que a escolha "Toda semana" ganha ao ser tocada: domingo. */
const DOMINGO = 0

/** Lê o dia do mês digitado: 1 a 31, ou `null`. */
function leDiaDoMes(texto: string): number | null {
  const limpo = texto.trim()
  if (!/^\d{1,2}$/.test(limpo)) return null
  const dia = Number(limpo)
  return dia >= 1 && dia <= 31 ? dia : null
}

/**
 * Os ajustes de UMA criança (ADR-0031, ADR-0032), que um adulto configura: o
 * limite de pontos que ela pode gastar em trocas num dia, e quando o saldo
 * dela zera. A regra das obrigatórias vale sempre e não tem chave: a tela só
 * lembra dela.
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
  const [zeraEm, setZeraEm] = useState<ZeraEm>(ZERA_PADRAO.zeraEm)
  const [diaDaSemana, setDiaDaSemana] = useState(DOMINGO)
  const [textoDoDia, setTextoDoDia] = useState(String(ZERA_PADRAO.zeraNoDia))
  const [carregou, setCarregou] = useState(false)

  // Uma vez, quando os ajustes chegam: depois disso a tela é de quem edita.
  useEffect(() => {
    if (carregou || !ajustesQuery.data) return
    setCarregou(true)
    const { limiteDiario, zeraEm: zera, zeraNoDia } = ajustesQuery.data
    setLimitado(limiteDiario !== null)
    if (limiteDiario !== null) setTexto(String(limiteDiario))
    setZeraEm(zera)
    if (zera === 'semana' && zeraNoDia !== null) setDiaDaSemana(zeraNoDia)
    if (zera === 'mes' && zeraNoDia !== null) setTextoDoDia(String(zeraNoDia))
  }, [ajustesQuery.data, carregou])

  const gravacao = useMutation({
    mutationFn: (dados: { limiteDiario: number | null } & ZeraOsPontos) => gravaAjustesDaCrianca(id, dados),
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

  const diaDoMes = leDiaDoMes(textoDoDia)
  const erroDoDia = zeraEm === 'mes' && diaDoMes === null ? 'Um dia de 1 a 31.' : undefined
  const zera: ZeraOsPontos =
    zeraEm === 'mes'
      ? { zeraEm, zeraNoDia: diaDoMes ?? ZERA_PADRAO.zeraNoDia }
      : zeraEm === 'semana'
        ? { zeraEm, zeraNoDia: diaDaSemana }
        : { zeraEm, zeraNoDia: null }
  const virada = viradaDeHoje(zera)

  function salva() {
    if (limitado && !limiteValido) return
    if (zeraEm === 'mes' && diaDoMes === null) return
    gravacao.mutate({ limiteDiario: limitado ? limite : null, ...zera })
  }

  return (
    <Tela
      titulo={`Ajustes de ${crianca.apelido}`}
      legenda="As regras dos pontos e das trocas dela."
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
        <Chips rotulo="Os pontos zeram" opcoes={QUANDO_ZERA} valor={zeraEm} aoEscolher={setZeraEm} />
        {zeraEm === 'mes' ? (
          <Campo
            rotulo="Em que dia do mês"
            value={textoDoDia}
            onChangeText={setTextoDoDia}
            keyboardType="number-pad"
            maxLength={2}
            erro={erroDoDia}
          />
        ) : null}
        {zeraEm === 'semana' ? (
          <Chips
            rotulo="Em que dia da semana"
            opcoes={DIAS_DA_SEMANA}
            valor={String(diaDaSemana)}
            aoEscolher={(valor) => setDiaDaSemana(Number(valor))}
          />
        ) : null}
        <Text style={estilos.explicacao}>
          {virada === null
            ? `Os pontos de ${crianca.apelido} se acumulam sem prazo.`
            : `À meia-noite desse dia o saldo de ${crianca.apelido} volta a zero, e as trocas já feitas continuam valendo. A próxima vez é ${diaDoMesPorExtenso(virada)}.`}
          {zeraEm === 'mes' && diaDoMes !== null && diaDoMes > 28 ? ' Em mês mais curto, zera no último dia.' : ''}
        </Text>
      </View>

      <ChaveDeCompartilhamento
        rotulo="Os adultos veem o que ela marca"
        explicacao={(ligada) =>
          ligada
            ? `Os adultos da casa veem o que ${crianca.apelido} marca como curte e detesta, na tela de cada tarefa. Muda na hora, sem o Salvar.`
            : `Só ${crianca.apelido} vê o que marca como curte e detesta. Muda na hora, sem o Salvar.`
        }
        chave={[...chaveDoCompartilhamento, id]}
        busca={() => buscaCompartilhamentoDaCrianca(id)}
        grava={(dados) => gravaCompartilhamentoDaCrianca(id, dados)}
      />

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
