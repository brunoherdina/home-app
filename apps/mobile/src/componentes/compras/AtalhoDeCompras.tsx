import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Icone } from '../../design-system/componentes/Icone'
import { cores, espacos, pesos, raios, textos, sombras } from '../../design-system/tokens'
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
      <View style={estilos.icone}>
        <Icone nome="cart-outline" tamanho={22} cor="moss" />
      </View>
      <View style={estilos.textos}>
        <Text style={estilos.titulo}>Compras</Text>
        <Text style={estilos.legenda}>
          {faltam === null ? 'Mercado, padaria e o que mais a casa precisar' : faltamPorExtenso(faltam)}
        </Text>
      </View>
      <Icone nome="chevron-forward" tamanho={20} cor="moss" />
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
    gap: espacos.md,
    borderRadius: raios.md,
    backgroundColor: cores.superficie,
    ...sombras.cartao,
  },
  icone: {
    width: 40,
    height: 40,
    borderRadius: raios.pilula,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.mossClaro,
  },
  textos: { flex: 1 },
  pressionado: { opacity: 0.85 },
  titulo: { ...textos.corpo, color: cores.tinta, ...pesos.medio },
  legenda: { ...textos.legenda, color: cores.cinza },
})
