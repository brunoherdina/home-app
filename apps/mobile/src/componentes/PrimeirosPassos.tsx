import { useState, type ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Icone } from '../design-system/componentes/Icone'
import { espacos, pesos, raios, textos, sombras } from '../design-system/tokens'
import { Convite } from './Convite'
import { criaEstilos } from '../design-system/tema'

type Props = {
  /** Quantas pessoas moram na casa — inclusive quem está olhando. */
  moradores: number
  /** "Sua parte" de `GET /api/casa/pontos`. */
  suaParte: number
}

/**
 * A Fase 1 do onboarding (story 12): convidar um morador → concluir uma tarefa.
 *
 * Um cartão no topo da aba Tarefas, e não uma tela no caminho: o princípio 3
 * do roadmap pede nudge, não portão. Nada aqui é gravado — o estado de cada
 * passo é DERIVADO do que já existe (quantos moram na casa, se a sua parte
 * passou de zero), e o cartão some sozinho quando os dois estão feitos. Quem
 * entrou por convite já chega com o primeiro passo cumprido.
 *
 * "Concluir" olha a SUA parte, e não o total: o passo é a pessoa fazer o
 * primeiro gesto do loop, não a casa ter pontos.
 *
 * Recolhível: tocar no título deixa só a linha "Primeiros passos · 1 de 2",
 * para quem já viu o convite não ter o cartão inteiro empurrando as tarefas.
 * Recolher não é gravado; ao abrir o app de novo, o cartão volta aberto
 * enquanto faltar passo.
 */
export function PrimeirosPassos({ moradores, suaParte }: Props) {
  const estilos = useEstilos()
  const [aberto, setAberto] = useState(true)
  const convidou = moradores >= 2
  const concluiu = suaParte > 0
  if (convidou && concluiu) return null
  const feitos = Number(convidou) + Number(concluiu)

  return (
    <View style={estilos.cartao}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: aberto }}
        accessibilityLabel={`Primeiros passos, ${feitos} de 2 feitos`}
        onPress={() => setAberto((atual) => !atual)}
        style={estilos.cabecalho}
      >
        <Text style={estilos.titulo}>Primeiros passos</Text>
        <Text style={estilos.progresso}>{feitos} de 2</Text>
        <Icone nome={aberto ? 'chevron-up' : 'chevron-down'} tamanho={18} cor="principal" />
      </Pressable>
      {aberto ? <Conteudo convidou={convidou} concluiu={concluiu} /> : null}
    </View>
  )
}

function Conteudo({ convidou, concluiu }: { convidou: boolean; concluiu: boolean }) {
  const estilos = useEstilos()
  return (
    <>
      <Passo numero={1} feito={convidou} titulo="Chame quem mora com você">
        {convidou ? null : <Convite />}
      </Passo>
      <Passo numero={2} feito={concluiu} titulo="Conclua uma tarefa">
        {concluiu ? null : (
          <Text style={estilos.dica}>
            Toque em Concluir em qualquer tarefa abaixo. Os pontos entram na sua parte e na da casa.
          </Text>
        )}
      </Passo>
    </>
  )
}

function Passo({
  numero,
  feito,
  titulo,
  children,
}: {
  numero: number
  feito: boolean
  titulo: string
  children?: ReactNode
}) {
  const estilos = useEstilos()
  return (
    <View style={estilos.passo} accessibilityLabel={`${titulo}${feito ? ', feito' : ''}`}>
      <View style={estilos.linha}>
        <View style={[estilos.marca, feito && estilos.marcaFeita]}>
          <Text style={[estilos.numero, feito && estilos.numeroFeito]}>{feito ? '✓' : numero}</Text>
        </View>
        <Text style={[estilos.tituloDoPasso, feito && estilos.tituloFeito]}>{titulo}</Text>
      </View>
      {children}
    </View>
  )
}

const useEstilos = criaEstilos((cores) => ({
  cartao: {
    gap: espacos.md,
    padding: espacos.md,
    borderRadius: raios.md,
    backgroundColor: cores.superficie,
    ...sombras.cartao,
  },
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm, minHeight: 32 },
  titulo: { ...textos.corpo, color: cores.principal, ...pesos.medio, flex: 1 },
  progresso: { ...textos.legenda, color: cores.cinza },
  passo: { gap: espacos.xs },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  marca: {
    width: 28,
    height: 28,
    borderRadius: raios.pilula,
    borderWidth: 1,
    borderColor: cores.principal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marcaFeita: { backgroundColor: cores.lime, borderColor: cores.lime },
  numero: { ...textos.legenda, color: cores.principal, ...pesos.medio },
  numeroFeito: { color: cores.papel },
  tituloDoPasso: { ...textos.corpo, color: cores.tinta, flexShrink: 1 },
  tituloFeito: { color: cores.cinza, textDecorationLine: 'line-through' },
  dica: { ...textos.legenda, color: cores.cinza },
}))
