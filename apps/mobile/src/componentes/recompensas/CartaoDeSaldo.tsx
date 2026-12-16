import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Icone } from '../../design-system/componentes/Icone'
import { cores, espacos, textos } from '../../design-system/tokens'
import { buscaMeuSaldo, chaveDoSaldo } from '../../lib/api/recompensas'
import { pontosPorExtenso } from '../tarefa/rotulos'

/**
 * O saldo da CRIANÇA no topo da aba Tarefas: o número que ela mais quer ver, e
 * o caminho para trocar (a seção "Trocar pontos" da aba Casa).
 *
 * É o saldo dela mesma, lido de `GET /eu/saldo` — nunca de outra pessoa, nunca
 * ao lado de outro número de morador (ADR-0022). Divide o cache com a tela de
 * trocas, então trocar lá e voltar aqui já mostra o valor novo.
 *
 * Erro aqui some com o cartão em vez de derrubar a aba: as tarefas continuam.
 */
export function CartaoDeSaldo() {
  const router = useRouter()
  const saldo = useQuery({ queryKey: [...chaveDoSaldo, 'eu'], queryFn: buscaMeuSaldo })
  if (!saldo.data) return null
  const pontos = saldo.data.saldo

  return (
    <Cartao destaque="amber" tingido style={estilos.cartao}>
      <View
        style={estilos.linha}
        accessible
        accessibilityLabel={`Você tem ${pontosPorExtenso(pontos)} para trocar`}
      >
        <Icone nome="star" tamanho={28} cor="amber" />
        <View style={estilos.textos}>
          <Text style={estilos.numero}>{pontos}</Text>
          <Text style={estilos.legenda}>
            {pontos === 1 ? 'ponto para trocar' : 'pontos para trocar'}
          </Text>
        </View>
      </View>
      <Botao
        titulo="Trocar"
        variante="suave"
        compacto
        icone="gift-outline"
        aoTocar={() => router.push('/casa')}
      />
    </Cartao>
  )
}

const estilos = StyleSheet.create({
  cartao: { flexDirection: 'row', alignItems: 'center', gap: espacos.md },
  linha: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: espacos.md },
  textos: { flex: 1 },
  numero: { ...textos.titulo, color: cores.tinta },
  legenda: { ...textos.legenda, color: cores.cinza },
})
