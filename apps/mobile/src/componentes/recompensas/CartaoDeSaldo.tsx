import { StyleSheet, Text, View } from 'react-native'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Icone } from '../../design-system/componentes/Icone'
import { cores, espacos, textos } from '../../design-system/tokens'
import { pontosPorExtenso } from '../tarefa/rotulos'

/**
 * O saldo da CRIANÇA no topo da aba Tarefas: o número que ela mais quer ver, e
 * o caminho para trocar (a seção "Trocar pontos" da aba Casa).
 *
 * Só desenha: quem lê o saldo é a tela. No aparelho dela é `GET /eu/saldo`; no
 * "Ver como" do adulto, o saldo daquela criança. Nunca ao lado de outro número
 * de morador (ADR-0022).
 */
export function CartaoDeSaldo({
  pontos,
  aoTrocar,
  aviso,
}: {
  pontos: number
  aoTrocar: () => void
  /** Quando os pontos zeram, se for logo (ADR-0032). */
  aviso?: string | null
}) {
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
          {aviso ? <Text style={estilos.aviso}>{aviso}</Text> : null}
        </View>
      </View>
      <Botao
        titulo="Trocar"
        variante="suave"
        compacto
        icone="gift-outline"
        aoTocar={aoTrocar}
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
  aviso: { ...textos.legenda, color: cores.tinta },
})
