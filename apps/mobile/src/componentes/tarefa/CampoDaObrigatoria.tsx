import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { Platform, Switch, Text, View } from 'react-native'
import { Botao } from '../../design-system/componentes/Botao'
import { espacos, textos } from '../../design-system/tokens'
import { criaEstilos, useCores } from '../../design-system/tema'
import { EscolhaDeDias } from './EscolhaDeDias'
import { diasSemObrigatoria } from './frequencia'
import { DIAS_DE_SEMANA, deDia, diasPorExtenso, paraDia } from './obrigatoria'
import { dataCurta } from './prazo'

export type ValorDaObrigatoria = {
  obrigatoria: boolean
  diasDaSemana: number[] | null
  inicio: string | null
  fim: string | null
}

type Props = {
  valor: ValorDaObrigatoria
  aoMudar: (valor: ValorDaObrigatoria) => void
  /** O apelido da criança com quem a tarefa fica, para a explicação. */
  apelido: string
  erro?: string
}

/** Quanto dura o período quando é ligado: um mês, um toque para mudar. */
const DIAS_DO_PERIODO_SUGERIDO = 30

/**
 * Obrigatória da criança (ADR-0030): uma chave, os dias da semana e, se
 * quiser, um período com começo e fim.
 *
 * Só aparece no formulário quando a tarefa é Fixa, repete e fica com uma
 * criança — o formulário desliga a chave quando qualquer uma das três deixa de
 * valer. Ligar mantém os dias que a tarefa já tinha; a de todo dia começa em
 * segunda a sexta, a escolha mais comum.
 */
export function CampoDaObrigatoria({ valor, aoMudar, apelido, erro }: Props) {
  const cores = useCores()
  const estilos = useEstilos()
  const dias = valor.diasDaSemana ?? []
  const temPeriodo = valor.inicio !== null || valor.fim !== null

  function liga(ligada: boolean) {
    aoMudar(
      ligada
        ? { obrigatoria: true, diasDaSemana: valor.diasDaSemana ?? [...DIAS_DE_SEMANA], inicio: null, fim: null }
        : { obrigatoria: false, diasDaSemana: diasSemObrigatoria(valor.diasDaSemana), inicio: null, fim: null },
    )
  }

  function ligaPeriodo(ligado: boolean) {
    if (!ligado) return aoMudar({ ...valor, inicio: null, fim: null })
    const hoje = new Date()
    const fim = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + DIAS_DO_PERIODO_SUGERIDO)
    aoMudar({ ...valor, inicio: paraDia(hoje), fim: paraDia(fim) })
  }

  return (
    <View style={estilos.grupo}>
      <View style={estilos.linha}>
        <Text style={estilos.rotulo}>Faz parte do combinado</Text>
        <Switch
          accessibilityLabel="Faz parte do combinado"
          value={valor.obrigatoria}
          onValueChange={liga}
          trackColor={{ true: cores.principal, false: cores.cinza }}
          thumbColor={cores.papel}
        />
      </View>
      <Text style={estilos.explicacao}>
        {valor.obrigatoria
          ? `Combinado: ${apelido} faz ${diasPorExtenso(dias)}. As outras tarefas ficam para quando quiser ajudar mais.`
          : `Sem a chave, ${apelido} faz se quiser e ganha pontos do mesmo jeito.`}
      </Text>

      {valor.obrigatoria ? (
        <>
          <EscolhaDeDias dias={dias} aoMudar={(diasDaSemana) => aoMudar({ ...valor, diasDaSemana })} />

          <View style={estilos.linha}>
            <Text style={estilos.rotulo}>Só por um período</Text>
            <Switch
              accessibilityLabel="Só por um período"
              value={temPeriodo}
              onValueChange={ligaPeriodo}
              trackColor={{ true: cores.principal, false: cores.cinza }}
              thumbColor={cores.papel}
            />
          </View>
          {temPeriodo ? (
            <View style={estilos.periodo}>
              <CampoDeDia
                rotulo="Começa"
                valor={valor.inicio}
                aoMudar={(inicio) => aoMudar({ ...valor, inicio })}
              />
              <CampoDeDia rotulo="Termina" valor={valor.fim} aoMudar={(fim) => aoMudar({ ...valor, fim })} />
            </View>
          ) : (
            <Text style={estilos.explicacao}>Sem período, vale a partir de hoje e não acaba.</Text>
          )}
        </>
      ) : null}
      {erro ? <Text style={estilos.erro}>{erro}</Text> : null}
    </View>
  )
}

/** Um dia do período: botão que abre o seletor do sistema (Android) ou o seletor compacto (iOS). */
function CampoDeDia({
  rotulo,
  valor,
  aoMudar,
}: {
  rotulo: string
  valor: string | null
  aoMudar: (dia: string) => void
}) {
  const estilos = useEstilos()
  const data = valor ? deDia(valor) : new Date()

  return (
    <View style={estilos.campoDeDia}>
      <Text style={estilos.subrotulo}>{rotulo}</Text>
      {Platform.OS === 'ios' ? (
        <DateTimePicker
          value={data}
          mode="date"
          display="compact"
          locale="pt-BR"
          onValueChange={(_evento, escolhido) => aoMudar(paraDia(escolhido))}
        />
      ) : (
        <Botao
          titulo={dataCurta(data)}
          icone="calendar-outline"
          variante="suave"
          compacto
          aoTocar={() =>
            DateTimePickerAndroid.open({
              value: data,
              mode: 'date',
              positiveButton: { label: 'OK' },
              negativeButton: { label: 'Cancelar' },
              onValueChange: (_evento, escolhido) => aoMudar(paraDia(escolhido)),
            })
          }
        />
      )}
    </View>
  )
}

const useEstilos = criaEstilos((cores) => ({
  grupo: { gap: espacos.sm },
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rotulo: { ...textos.corpo, color: cores.tinta, flexShrink: 1 },
  subrotulo: { ...textos.legenda, color: cores.cinza },
  explicacao: { ...textos.legenda, color: cores.cinza },
  periodo: { flexDirection: 'row', gap: espacos.md },
  campoDeDia: { flex: 1, gap: espacos.xs },
  erro: { ...textos.legenda, color: cores.coral },
}))
