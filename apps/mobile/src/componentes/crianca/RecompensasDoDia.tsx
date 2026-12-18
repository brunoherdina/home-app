import type { Recompensa } from '@casa/contracts'
import { Text, View } from 'react-native'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Icone } from '../../design-system/componentes/Icone'
import { PilulaDePontos } from '../../design-system/componentes/PilulaDePontos'
import { espacos, pesos, raios, textos } from '../../design-system/tokens'
import { minutosPorExtenso } from '../recompensas/rotulos'
import { pontosPorExtenso } from '../tarefa/rotulos'
import { iconeDaRecompensa } from './icones'
import { alcanceDaRecompensa, type AlcanceDaRecompensa } from './listaDaCrianca'
import { criaEstilos } from '../../design-system/tema'

type Props = {
  /** Só as ativas, já em ordem (`recompensasDaCrianca`). */
  recompensas: readonly Recompensa[]
  /** O saldo menos o que espera um adulto liberar (`livreParaTrocar`). */
  livre: number
  /** A soma das tarefas da lista dela que ainda não pediu hoje. */
  paraGanharHoje: number
  aoTrocar: () => void
}

function textoDoAlcance(alcance: AlcanceDaRecompensa): string {
  if (alcance.tipo === 'ja_da') return 'Já dá para trocar'
  if (alcance.tipo === 'da_hoje') return `Dá hoje: faltam ${pontosPorExtenso(alcance.falta)}`
  return `Faltam ${pontosPorExtenso(alcance.falta)}`
}

/**
 * O que a criança pode ganhar hoje, embaixo das tarefas dela: cada recompensa
 * com o preço e onde ela está — já dá, dá hoje fazendo as tarefas, ou ainda
 * falta. Trocar continua na aba Casa (`MinhasTrocas`), onde está o botão.
 */
export function RecompensasDoDia({ recompensas, livre, paraGanharHoje, aoTrocar }: Props) {
  const estilos = useEstilos()
  if (recompensas.length === 0) return null
  return (
    <View style={estilos.grupo}>
      <Text style={estilos.rotulo}>O que dá para ganhar</Text>
      <Text style={estilos.nota}>
        {paraGanharHoje > 0
          ? `Fazendo as tarefas de hoje: até +${pontosPorExtenso(paraGanharHoje)}.`
          : 'As tarefas de hoje já foram pedidas.'}
      </Text>
      {recompensas.map((recompensa) => {
        const alcance = alcanceDaRecompensa(recompensa.custo, livre, paraGanharHoje)
        const descricao = `${minutosPorExtenso(recompensa.minutos)} de ${recompensa.titulo}`
        return (
          <Cartao
            key={recompensa.id}
            destaque={alcance.tipo === 'ja_da' ? 'principal' : alcance.tipo === 'da_hoje' ? 'amber' : undefined}
          >
            <View
              style={estilos.conteudo}
              accessible
              accessibilityLabel={`${descricao}, custa ${pontosPorExtenso(recompensa.custo)}. ${textoDoAlcance(alcance)}.`}
            >
              <View style={estilos.figura}>
                <Icone nome={iconeDaRecompensa(recompensa.titulo)} tamanho={26} cor="principal" />
              </View>
              <View style={estilos.textos}>
                <Text style={estilos.titulo}>{descricao}</Text>
                <PilulaDePontos pontos={recompensa.custo} sinal={false} />
                <Text style={[estilos.alcance, alcance.tipo === 'ja_da' && estilos.alcanceJa]}>
                  {textoDoAlcance(alcance)}
                </Text>
              </View>
            </View>
          </Cartao>
        )
      })}
      <Botao titulo="Trocar pontos" variante="suave" icone="gift-outline" aoTocar={aoTrocar} />
    </View>
  )
}

const useEstilos = criaEstilos((cores) => ({
  grupo: { gap: espacos.sm, marginTop: espacos.lg },
  rotulo: { ...textos.rotulo, color: cores.cinza },
  nota: { ...textos.legenda, color: cores.cinza },
  conteudo: { flexDirection: 'row', alignItems: 'center', gap: espacos.md },
  figura: {
    width: 52,
    height: 52,
    borderRadius: raios.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.principalClaro,
  },
  textos: { flex: 1, gap: espacos.xs, alignItems: 'flex-start' },
  titulo: { ...textos.corpo, ...pesos.medio, color: cores.tinta },
  alcance: { ...textos.legenda, ...pesos.medio, color: cores.cinza },
  alcanceJa: { color: cores.principal },
}))
