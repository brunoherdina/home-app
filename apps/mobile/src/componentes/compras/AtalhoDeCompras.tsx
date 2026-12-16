import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { cores, espacos, raios, textos } from '../../design-system/tokens'
import { buscaListas, chaveDasCompras } from '../../lib/api/compras'
import { faltamNaCasa, faltamPorExtenso } from './rotulos'

/**
 * A porta da lista de compras, no topo da aba Tarefas (ADR-0021: não vira aba;
 * as 4 abas do §5 ficam como estão até o Figma).
 *
 * Erro aqui não derruba a aba: sem a contagem, o atalho só não diz quanto
 * falta, e continua abrindo a lista.
 */
export function AtalhoDeCompras() {
  const router = useRouter()
  const listas = useQuery({ queryKey: chaveDasCompras, queryFn: buscaListas })
  const faltam = listas.data ? faltamNaCasa(listas.data) : null

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        faltam === null ? 'Abrir as listas de compras' : `Compras. ${faltamPorExtenso(faltam)}`
      }
      onPress={() => router.push('/compras')}
      style={({ pressed }) => [estilos.atalho, pressed && estilos.pressionado]}
    >
      <View>
        <Text style={estilos.titulo}>Compras</Text>
        <Text style={estilos.legenda}>
          {faltam === null ? 'Mercado, padaria e o que mais a casa precisar' : faltamPorExtenso(faltam)}
        </Text>
      </View>
      <Text style={estilos.abrir}>Abrir</Text>
    </Pressable>
  )
}

const estilos = StyleSheet.create({
  atalho: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    padding: espacos.md,
    borderRadius: raios.md,
    borderWidth: 1,
    borderColor: cores.moss,
  },
  pressionado: { opacity: 0.85 },
  titulo: { ...textos.corpo, color: cores.tinta, fontWeight: '600' },
  legenda: { ...textos.legenda, color: cores.cinza },
  abrir: { ...textos.legenda, color: cores.moss, fontWeight: '600' },
})
