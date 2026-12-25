import { Pressable, Text, View } from 'react-native'
import { espacos, pesos, raios, textos } from '../../design-system/tokens'
import { criaEstilos } from '../../design-system/tema'
import { DIAS_CURTOS, ORDEM_DA_SEMANA, alternaDia } from './obrigatoria'

type Props = {
  dias: readonly number[]
  aoMudar: (dias: number[]) => void
}

/**
 * Os sete dias da semana, de segunda a domingo, cada um liga e desliga. É a
 * mesma escolha na frequência da tarefa (ADR-0041) e no combinado da criança
 * (ADR-0030).
 */
export function EscolhaDeDias({ dias, aoMudar }: Props) {
  const estilos = useEstilos()
  return (
    <>
      <Text style={estilos.rotulo}>Em quais dias</Text>
      <View accessibilityRole="none" style={estilos.dias}>
        {ORDEM_DA_SEMANA.map((dia) => {
          const ligado = dias.includes(dia)
          return (
            <Pressable
              key={dia}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: ligado }}
              accessibilityLabel={DIAS_CURTOS[dia]}
              onPress={() => aoMudar(alternaDia(dias, dia))}
              style={[estilos.dia, ligado && estilos.diaLigado]}
            >
              <Text style={[estilos.textoDoDia, ligado && estilos.textoDoDiaLigado]}>{DIAS_CURTOS[dia]}</Text>
            </Pressable>
          )
        })}
      </View>
    </>
  )
}

const useEstilos = criaEstilos((cores) => ({
  rotulo: { ...textos.legenda, color: cores.cinza },
  dias: { flexDirection: 'row', flexWrap: 'wrap', gap: espacos.xs },
  dia: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espacos.sm,
    borderRadius: raios.pilula,
    borderWidth: 2,
    borderColor: cores.linha,
    backgroundColor: cores.superficie,
  },
  diaLigado: { borderColor: cores.principal, backgroundColor: cores.principalClaro },
  textoDoDia: { ...textos.legenda, color: cores.tinta },
  textoDoDiaLigado: { color: cores.principal, ...pesos.medio },
}))
