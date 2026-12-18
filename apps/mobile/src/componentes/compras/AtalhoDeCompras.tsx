import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import { Icone } from '../../design-system/componentes/Icone'
import { espacos, pesos, raios, sombras, textos } from '../../design-system/tokens'
import { buscaListas, chaveDasCompras } from '../../lib/api/compras'
import { faltamNaCasa, faltamPorExtenso, numeroDoSelo } from './rotulos'
import { criaEstilos } from '../../design-system/tema'

/**
 * A porta da lista de compras: um botão de ícone na linha do topo da aba
 * Tarefas, ao lado da sua parte e da casa (ADR-0021: não vira aba; as 4 abas do
 * §5 ficam como estão até o Figma).
 *
 * O número no canto é quanto falta comprar, somado por lista. Erro aqui não
 * derruba a aba: sem a contagem, o botão só não mostra o número, e continua
 * abrindo a lista.
 */
export function AtalhoDeCompras() {
  const estilos = useEstilos()
  const router = useRouter()
  const listas = useQuery({ queryKey: chaveDasCompras, queryFn: buscaListas })
  const faltam = listas.data ? faltamNaCasa(listas.data) : null
  const selo = faltam === null ? null : numeroDoSelo(faltam)

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        faltam === null ? 'Abrir as listas de compras' : `Compras. ${faltamPorExtenso(faltam)}`
      }
      hitSlop={espacos.xs}
      onPress={() => router.push('/compras')}
      style={({ pressed }) => [estilos.botao, pressed && estilos.pressionado]}
    >
      <Icone nome="cart-outline" tamanho={24} cor="principal" />
      {selo ? (
        <View style={estilos.selo}>
          <Text style={estilos.numero}>{selo}</Text>
        </View>
      ) : null}
    </Pressable>
  )
}

const useEstilos = criaEstilos((cores) => ({
  botao: {
    width: 48,
    height: 48,
    borderRadius: raios.pilula,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.superficie,
    ...sombras.cartao,
  },
  pressionado: { opacity: 0.85 },
  selo: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 20,
    height: 20,
    paddingHorizontal: espacos.xs,
    borderRadius: raios.pilula,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.principal,
  },
  numero: { ...textos.legenda, ...pesos.forte, fontSize: 11, lineHeight: 14, color: cores.papel },
}))
