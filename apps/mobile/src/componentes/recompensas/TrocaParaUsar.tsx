import type { PedidoDeTroca } from '@casa/contracts'
import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Icone } from '../../design-system/componentes/Icone'
import { criaEstilos } from '../../design-system/tema'
import { espacos, pesos, textos } from '../../design-system/tokens'
import { iconeDaRecompensa } from '../crianca/icones'
import { nomeDaRecompensa } from './rotulos'
import { relogio, restantePorExtenso, rodando, segundosQueFaltam } from './tempoDaTroca'

type Props = {
  troca: PedidoDeTroca
  /** Quando a resposta com este `uso` chegou (relógio do aparelho, em ms). */
  recebidoEm: number
  aoComecar: () => void
  aoPausar: () => void
  /** A contagem chegou a zero na tela: hora de perguntar ao servidor. */
  aoAcabar: () => void
  ocupado: boolean
  desabilitado: boolean
}

/**
 * Uma troca liberada com tempo para usar (ADR-0034): Começar e Pausar, e a
 * contagem regressiva enquanto roda. Na troca sem tempo, um "Usei" só.
 *
 * O número da tela é desenho: quem conta é o servidor. Ao chegar a zero, a
 * tela pede a lista de novo, e é a resposta dele que tira a troca daqui.
 */
export function TrocaParaUsar({ troca, recebidoEm, aoComecar, aoPausar, aoAcabar, ocupado, desabilitado }: Props) {
  const estilos = useEstilos()
  const contando = rodando(troca)
  const [agora, setAgora] = useState(() => Date.now())
  const avisouOFim = useRef(false)

  useEffect(() => {
    setAgora(Date.now())
    avisouOFim.current = false
    if (!contando) return
    const relogioDaTela = setInterval(() => setAgora(Date.now()), 1000)
    return () => clearInterval(relogioDaTela)
  }, [contando, recebidoEm])

  const faltam = troca.uso ? segundosQueFaltam(troca.uso, recebidoEm, agora) : null

  useEffect(() => {
    if (contando && faltam === 0 && !avisouOFim.current) {
      avisouOFim.current = true
      aoAcabar()
    }
  }, [contando, faltam, aoAcabar])

  const nome = nomeDaRecompensa(troca.titulo, troca.minutos)

  return (
    <Cartao destaque={contando ? 'principal' : undefined} tingido={contando} style={estilos.cartao}>
      <View style={estilos.topo}>
        <Icone nome={iconeDaRecompensa(troca.titulo)} tamanho={24} cor={contando ? 'principal' : 'moss'} />
        <Text style={estilos.nome} numberOfLines={2}>
          {nome}
        </Text>
      </View>

      {faltam === null ? (
        <Botao
          titulo="Usei"
          variante="suave"
          compacto
          icone="checkmark"
          aoTocar={aoComecar}
          ocupado={ocupado}
          desabilitado={desabilitado}
        />
      ) : contando ? (
        <View style={estilos.linha}>
          <Text
            style={estilos.contagem}
            accessibilityRole="timer"
            accessibilityLabel={`${restantePorExtenso(faltam)} de ${troca.titulo}`}
          >
            {relogio(faltam)}
          </Text>
          <Botao
            titulo="Pausar"
            variante="suave"
            compacto
            icone="pause"
            aoTocar={aoPausar}
            ocupado={ocupado}
            desabilitado={desabilitado}
          />
        </View>
      ) : (
        <View style={estilos.linha}>
          <Text style={estilos.resta}>{restantePorExtenso(faltam)}</Text>
          <Botao
            titulo="Começar"
            variante="suave"
            compacto
            icone="play"
            aoTocar={aoComecar}
            ocupado={ocupado}
            desabilitado={desabilitado}
          />
        </View>
      )}
    </Cartao>
  )
}

const useEstilos = criaEstilos((cores) => ({
  cartao: { gap: espacos.sm },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  nome: { ...textos.corpo, ...pesos.medio, color: cores.tinta, flex: 1 },
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espacos.md },
  contagem: { ...textos.titulo, fontVariant: ['tabular-nums'], color: cores.tinta },
  resta: { ...textos.corpo, color: cores.cinza, flex: 1 },
}))
