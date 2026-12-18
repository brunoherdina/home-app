import { ScrollView, Text, View } from 'react-native'
import { Pressionavel } from './Pressionavel'
import { espacos, pesos, raios, textos } from '../tokens'
import { criaEstilos } from '../tema'

type Opcao<T extends string> = {
  valor: T
  rotulo: string
  /** Cor de preenchimento da bolinha — a cor do morador, já resolvida. */
  amostra?: string
}

type Props<T extends string> = {
  /** Lido pelo leitor de tela; não aparece. */
  rotulo: string
  opcoes: readonly Opcao<T>[]
  valor: T
  aoEscolher: (valor: T) => void
}

/**
 * Filtro de escolha única que ROLA de lado — o primo do `Segmentos` para
 * quando o número de opções depende da casa (uma por morador). `Segmentos`
 * divide a largura em partes iguais e quebra com cinco nomes; aqui cada chip
 * tem a largura do seu nome e o que não cabe rola.
 */
export function ChipsDeFiltro<T extends string>({ rotulo, opcoes, valor, aoEscolher }: Props<T>) {
  const estilos = useEstilos()
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="radiogroup"
      accessibilityLabel={rotulo}
      contentContainerStyle={estilos.linha}
    >
      {opcoes.map((opcao) => {
        const escolhida = opcao.valor === valor
        return (
          <Pressionavel
            key={opcao.valor}
            accessibilityRole="radio"
            accessibilityState={{ selected: escolhida }}
            accessibilityLabel={opcao.rotulo}
            onPress={() => aoEscolher(opcao.valor)}
            encolhe={0.94}
            style={[estilos.chip, escolhida && estilos.escolhido]}
          >
            {opcao.amostra ? (
              <View style={[estilos.amostra, { backgroundColor: opcao.amostra }]} />
            ) : null}
            <Text style={[estilos.texto, escolhida && estilos.textoEscolhido]}>{opcao.rotulo}</Text>
          </Pressionavel>
        )
      })}
    </ScrollView>
  )
}

const useEstilos = criaEstilos((cores) => ({
  linha: { flexDirection: 'row', gap: espacos.xs, paddingVertical: espacos.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espacos.xs,
    minHeight: 40,
    paddingHorizontal: espacos.md,
    borderRadius: raios.pilula,
    borderWidth: 2,
    borderColor: cores.linha,
    backgroundColor: cores.superficie,
  },
  escolhido: { borderColor: cores.principal, backgroundColor: cores.principalClaro },
  amostra: { width: 12, height: 12, borderRadius: raios.pilula },
  texto: { ...textos.corpo, color: cores.tinta },
  textoEscolhido: { color: cores.principal, ...pesos.medio },
}))
