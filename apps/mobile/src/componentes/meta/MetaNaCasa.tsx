import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'
import { Botao } from '../../design-system/componentes/Botao'
import { cores, espacos, textos } from '../../design-system/tokens'
import { buscaMeta, chaveDaMeta } from '../../lib/api/casa'
import { BarraDaMeta } from './BarraDaMeta'

/**
 * A meta na aba Casa do ADULTO (ADR-0042): é daqui que se combina, se troca e
 * se tira. A aba Tarefas só mostra a barra. Com erro ou servidor antigo, a
 * seção inteira some: é um convite, e convite que daria erro não ajuda.
 */
export function MetaNaCasa() {
  const router = useRouter()
  const consulta = useQuery({ queryKey: chaveDaMeta, queryFn: buscaMeta })
  if (!consulta.data) return null
  const temMeta = consulta.data.meta !== null

  return (
    <View style={estilos.secao}>
      <Text style={estilos.rotulo}>Meta da semana</Text>
      {temMeta ? (
        <BarraDaMeta dados={consulta.data} />
      ) : (
        <Text style={estilos.nota}>
          Todo mundo junta pontos para uma recompensa da casa inteira, como pizza no sábado.
        </Text>
      )}
      <Botao
        titulo={temMeta ? 'Mudar a meta' : 'Combinar uma meta'}
        variante="suave"
        compacto
        icone="gift-outline"
        aoTocar={() => router.push('/casa/meta')}
      />
    </View>
  )
}

const estilos = StyleSheet.create({
  secao: { gap: espacos.sm },
  rotulo: { ...textos.rotulo, color: cores.cinza },
  nota: { ...textos.legenda, color: cores.cinza },
})
