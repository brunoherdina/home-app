import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { Platform, StyleSheet, Switch, Text, View } from 'react-native'
import { Botao } from '../../design-system/componentes/Botao'
import { cores, espacos, textos } from '../../design-system/tokens'
import { comDia, comHora, dataCurta, horaPorExtenso, prazoSugerido } from './prazo'
import { useCores } from '../../design-system/tema'

type Props = {
  /** ISO, ou `null` sem prazo. */
  valor: string | null
  aoMudar: (valor: string | null) => void
  erro?: string
}

/**
 * Prazo da tarefa única (ADR-0026): uma chave e, ligada, dia e hora.
 *
 * No Android, dia e hora são dois botões que abrem o seletor do sistema, um de
 * cada vez — o Android não tem seletor de data e hora juntos. No iOS o seletor
 * compacto já é os dois. O valor sai em ISO (`toISOString()`), e o servidor
 * guarda com fuso: quem lê vê na hora do próprio aparelho.
 */
export function CampoDePrazo({ valor, aoMudar, erro }: Props) {
  const cores = useCores()
  const prazo = valor ? new Date(valor) : null
  const agora = new Date()

  function abre(modo: 'date' | 'time') {
    if (!prazo) return
    DateTimePickerAndroid.open({
      value: prazo,
      mode: modo,
      is24Hour: true,
      minimumDate: modo === 'date' ? agora : undefined,
      positiveButton: { label: 'OK' },
      negativeButton: { label: 'Cancelar' },
      onValueChange: (_evento, escolhido) => {
        aoMudar((modo === 'date' ? comDia(prazo, escolhido) : comHora(prazo, escolhido)).toISOString())
      },
    })
  }

  return (
    <View style={estilos.grupo}>
      <View style={estilos.linha}>
        <Text style={estilos.rotulo}>Tem prazo</Text>
        <Switch
          accessibilityLabel="Tem prazo"
          value={prazo !== null}
          onValueChange={(ligado) => aoMudar(ligado ? prazoSugerido(agora).toISOString() : null)}
          trackColor={{ true: cores.principal, false: cores.cinza }}
          thumbColor={cores.papel}
        />
      </View>
      {prazo ? (
        Platform.OS === 'ios' ? (
          <DateTimePicker
            value={prazo}
            mode="datetime"
            display="compact"
            locale="pt-BR"
            minimumDate={agora}
            onValueChange={(_evento, escolhido) => aoMudar(escolhido.toISOString())}
          />
        ) : (
          <View style={estilos.botoes}>
            <View style={estilos.botao}>
              <Botao titulo={dataCurta(prazo)} icone="calendar-outline" variante="suave" compacto aoTocar={() => abre('date')} />
            </View>
            <View style={estilos.botao}>
              <Botao titulo={horaPorExtenso(prazo)} icone="time-outline" variante="suave" compacto aoTocar={() => abre('time')} />
            </View>
          </View>
        )
      ) : null}
      <Text style={estilos.explicacao}>
        {prazo
          ? 'Se passar, por enquanto nada acontece: o cartão só mostra que passou.'
          : 'Sem prazo, a tarefa espera até alguém fazer.'}
      </Text>
      {erro ? <Text style={estilos.erro}>{erro}</Text> : null}
    </View>
  )
}

const estilos = StyleSheet.create({
  grupo: { gap: espacos.xs },
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rotulo: { ...textos.corpo, color: cores.tinta, flexShrink: 1 },
  botoes: { flexDirection: 'row', gap: espacos.sm },
  botao: { flex: 1 },
  explicacao: { ...textos.legenda, color: cores.cinza },
  erro: { ...textos.legenda, color: cores.coral },
})
