import { pontosDaTarefa, type Tarefa } from '@casa/contracts'
import { Text, View } from 'react-native'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Icone } from '../../design-system/componentes/Icone'
import { PilulaDePontos } from '../../design-system/componentes/PilulaDePontos'
import { espacos, pesos, raios, textos } from '../../design-system/tokens'
import { feitaPorExtenso, quandoVolta } from '../tarefa/frequencia'
import { situacaoDoPrazo } from '../tarefa/prazo'
import { iconeDaTarefa } from './icones'
import { criaEstilos } from '../../design-system/tema'

type Props = {
  tarefa: Tarefa
  aoFazer: () => void
  fazendo: boolean
  /** Ela já avisou hoje e o pedido espera um adulto. */
  esperandoAdulto: boolean
}

/**
 * A tarefa na tela da criança (C3): figura grande, o nome, quanto vale e um
 * botão "Fiz" do tamanho do polegar. Fica de fora o que é para adulto ler:
 * modo, peso e de quem é a vez. Ela só vê as tarefas que pode fazer, então o
 * cartão não precisa explicar por que um botão sumiu.
 */
export function CartaoDaCrianca({ tarefa, aoFazer, fazendo, esperandoAdulto: pediu }: Props) {
  const estilos = useEstilos()
  // Feita hoje (por ela ou por outra pessoa) não tem botão até o próximo dia
  // dela; o pedido de outra criança também segura a tarefa (ADR-0028).
  const feita = tarefa.hoje === 'feita'
  const esperandoAdulto = !feita && (pediu || tarefa.hoje === 'esperando')
  const parada = feita || esperandoAdulto
  const volta = quandoVolta(tarefa)
  return (
    <Cartao destaque={parada ? undefined : 'principal'} style={estilos.cartao}>
      <View style={estilos.linha}>
        <View style={[estilos.figura, esperandoAdulto && estilos.figuraEsperando, feita && estilos.figuraFeita]}>
          <Icone
            nome={iconeDaTarefa(tarefa.titulo)}
            tamanho={36}
            cor={esperandoAdulto ? 'cinza' : 'moss'}
          />
        </View>
        <View style={estilos.textos}>
          <Text style={estilos.titulo} numberOfLines={2}>
            {tarefa.titulo}
          </Text>
          <PilulaDePontos pontos={pontosDaTarefa(tarefa)} />
          {tarefa.prazo ? <Prazo prazo={tarefa.prazo} /> : null}
        </View>
      </View>
      {feita ? (
        <View style={estilos.esperando} accessible accessibilityLabel={feitaPorExtenso(tarefa)}>
          <Icone nome="checkmark-circle" tamanho={22} cor="principal" />
          <Text style={estilos.feitaTexto}>{volta ? `Feita hoje! Volta ${volta}` : 'Feita hoje!'}</Text>
        </View>
      ) : esperandoAdulto ? (
        <View style={estilos.esperando} accessible accessibilityLabel="Esperando um adulto ver">
          <Icone nome="hourglass-outline" tamanho={22} cor="cinza" />
          <Text style={estilos.esperandoTexto}>Esperando um adulto</Text>
        </View>
      ) : (
        <Botao titulo="Fiz" icone="checkmark-circle" aoTocar={aoFazer} ocupado={fazendo} />
      )}
    </Cartao>
  )
}

function Prazo({ prazo }: { prazo: string }) {
  const estilos = useEstilos()
  const situacao = situacaoDoPrazo(prazo, new Date())
  return (
    <View style={estilos.prazo}>
      <Icone nome="time-outline" tamanho={16} cor={situacao.passou ? 'coral' : 'cinza'} />
      <Text style={[estilos.prazoTexto, situacao.passou && estilos.prazoPassou]}>{situacao.texto}</Text>
    </View>
  )
}

const useEstilos = criaEstilos((cores) => ({
  prazo: { flexDirection: 'row', alignItems: 'center', gap: espacos.xs },
  prazoTexto: { ...textos.legenda, color: cores.tinta, flexShrink: 1 },
  prazoPassou: { ...pesos.medio, color: cores.coral },
  cartao: { gap: espacos.md },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espacos.md },
  figura: {
    width: 64,
    height: 64,
    borderRadius: raios.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.principalClaro,
  },
  figuraEsperando: { backgroundColor: cores.linha },
  textos: { flex: 1, gap: espacos.xs, alignItems: 'flex-start' },
  titulo: { ...textos.subtitulo, color: cores.tinta },
  esperando: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espacos.sm,
    minHeight: 52,
    borderRadius: raios.md,
    backgroundColor: cores.papel,
  },
  esperandoTexto: { ...textos.corpo, ...pesos.medio, color: cores.cinza },
  figuraFeita: { opacity: 0.6 },
  feitaTexto: { ...textos.corpo, ...pesos.forte, color: cores.principal },
}))
