import type { MetaDaCasa } from '@casa/contracts'
import { Text, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Icone } from '../../design-system/componentes/Icone'
import { usePulsoAoMudar } from '../../design-system/movimento'
import { criaEstilos } from '../../design-system/tema'
import { espacos, pesos, raios, textos } from '../../design-system/tokens'
import { barraDaMeta } from './meta'

/**
 * A meta da semana (ADR-0042): a barra que enche com os pontos de todo mundo,
 * igual no aparelho do adulto e no da criança. Não diz quem pôs quanto, nem
 * quanto falta, para ler como convite e não como cobrança. Quando enche, o
 * cartão muda de cor e fica assim até domingo.
 *
 * Sem meta combinada (ou com o servidor antigo, que não tem a rota), não
 * aparece nada.
 */
export function BarraDaMeta({ dados }: { dados: MetaDaCasa | undefined }) {
  const estilos = useEstilos()
  const barra = barraDaMeta(dados)
  const pulso = usePulsoAoMudar(dados?.juntos)
  if (!barra) return null

  return (
    <Cartao destaque={barra.chegou ? 'amber' : undefined} tingido={barra.chegou}>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${barra.titulo} ${barra.recompensa}`}
        accessibilityValue={{ min: 0, max: 100, now: Math.floor(barra.cheia * 100), text: barra.linha }}
        accessibilityLiveRegion={barra.chegou ? 'polite' : 'none'}
        style={estilos.conteudo}
      >
        <View style={estilos.linha}>
          <Animated.View style={pulso}>
            <Icone nome={barra.chegou ? 'gift' : 'gift-outline'} tamanho={24} cor={barra.chegou ? 'amber' : 'principal'} />
          </Animated.View>
          <View style={estilos.textos}>
            <Text style={estilos.rotulo}>{barra.titulo}</Text>
            <Text style={estilos.recompensa}>{barra.recompensa}</Text>
          </View>
        </View>
        <View style={estilos.trilho}>
          <View style={[estilos.cheia, barra.chegou && estilos.completa, { width: `${barra.cheia * 100}%` }]} />
        </View>
        <Text style={estilos.rotulo}>{barra.linha}</Text>
      </View>
    </Cartao>
  )
}

const useEstilos = criaEstilos((cores) => ({
  conteudo: { gap: espacos.sm },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  textos: { flex: 1 },
  rotulo: { ...textos.legenda, color: cores.cinza },
  recompensa: { ...textos.corpo, ...pesos.forte, color: cores.tinta },
  trilho: { height: 10, borderRadius: raios.pilula, backgroundColor: cores.linha, overflow: 'hidden' },
  cheia: { height: '100%', borderRadius: raios.pilula, backgroundColor: cores.principal },
  completa: { backgroundColor: cores.amber },
}))
