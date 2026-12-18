import { useQuery } from '@tanstack/react-query'
import type { Pedido } from '@casa/contracts'
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Modal, Text, View } from 'react-native'
import { Botao } from '../../design-system/componentes/Botao'
import { Icone } from '../../design-system/componentes/Icone'
import { espacos, raios, textos } from '../../design-system/tokens'
import { buscaPedidos, chaveDosPedidos } from '../../lib/api/pedidos'
import {
  detalheDaCelebracao,
  fraseDaCelebracao,
  oQueCelebrar,
  type Celebracao,
  type TrocaLiberada,
} from '../../lib/celebracao'
import { gravaVisto, leVisto } from '../../lib/celebracaoGuardada'
import { iconeDaRecompensa } from './icones'
import { criaEstilos } from '../../design-system/tema'

function trocasLiberadas(pedidos: readonly Pedido[]): TrocaLiberada[] {
  return pedidos.flatMap((pedido) =>
    pedido.tipo === 'trocar_recompensa'
      ? [{ id: pedido.id, titulo: pedido.titulo, minutos: pedido.minutos, decididoEm: pedido.decididoEm }]
      : [],
  )
}

/**
 * A festa da criança (C3): quando um adulto confirma pontos ou libera uma
 * troca, a próxima vez que ela abre a aba vê uma tela inteira dizendo isso.
 *
 * Quem decide o que é novo é `oQueCelebrar` (lógica pura, com teste); aqui só
 * entra o que chega do servidor e o que o aparelho lembra. Uma festa por vez,
 * na ordem em que aconteceram. Só roda no aparelho da criança: o adulto não
 * tem saldo nem trocas.
 */
export function useCelebracao(criancaId: string | null, suaParte: number | undefined) {
  const ativo = criancaId !== null
  const aprovados = useQuery({
    queryKey: [...chaveDosPedidos, 'aprovado'],
    queryFn: () => buscaPedidos('aprovado'),
    enabled: ativo,
  })
  const [fila, setFila] = useState<Celebracao[]>([])
  const conferindo = useRef(false)

  useEffect(() => {
    if (!criancaId || suaParte === undefined || !aprovados.data || conferindo.current) return
    conferindo.current = true
    const trocas = trocasLiberadas(aprovados.data)
    void (async () => {
      try {
        const anterior = await leVisto(criancaId)
        // Não deu para ler o que já foi visto: sem festa agora, e sem
        // regravar o ponto de partida por cima do que estava lá.
        if (anterior === undefined) return
        const { celebrar, visto } = oQueCelebrar(anterior, { suaParte, trocasLiberadas: trocas })
        await gravaVisto(criancaId, visto)
        if (celebrar.length > 0) setFila((atual) => [...atual, ...celebrar])
      } finally {
        conferindo.current = false
      }
    })()
  }, [criancaId, suaParte, aprovados.data])

  return {
    atual: fila[0] ?? null,
    proxima: () => setFila((atual) => atual.slice(1)),
  }
}

type Props = { celebracao: Celebracao | null; aoFechar: () => void }

export function TelaDeCelebracao({ celebracao, aoFechar }: Props) {
  const estilos = useEstilos()
  const escala = useRef(new Animated.Value(1)).current

  useEffect(() => {
    if (!celebracao) return
    let cancelado = false
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => true)
      .then((semMovimento) => {
        if (cancelado || semMovimento) return
        escala.setValue(0.4)
        Animated.spring(escala, { toValue: 1, friction: 4, tension: 80, useNativeDriver: true }).start()
      })
    return () => {
      cancelado = true
    }
  }, [celebracao, escala])

  if (!celebracao) return null
  const ehPontos = celebracao.tipo === 'pontos'
  const frase = fraseDaCelebracao(celebracao)
  const detalhe = detalheDaCelebracao(celebracao)

  return (
    <Modal visible animationType="fade" onRequestClose={aoFechar}>
      <View style={estilos.tela} accessibilityViewIsModal>
        <Animated.View
          style={[estilos.figura, ehPontos ? estilos.figuraPontos : estilos.figuraTroca, { transform: [{ scale: escala }] }]}
        >
          <Icone
            nome={ehPontos ? 'star' : iconeDaRecompensa(celebracao.titulo)}
            tamanho={96}
            cor={ehPontos ? 'amber' : 'moss'}
          />
        </Animated.View>
        <Text style={estilos.frase} accessibilityRole="header">
          {frase}
        </Text>
        <Text style={estilos.detalhe}>{detalhe}</Text>
        <View style={estilos.botao}>
          <Botao titulo="Oba!" aoTocar={aoFechar} />
        </View>
      </View>
    </Modal>
  )
}

const useEstilos = criaEstilos((cores) => ({
  tela: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: espacos.lg,
    padding: espacos.xl,
    backgroundColor: cores.papel,
  },
  figura: {
    width: 168,
    height: 168,
    borderRadius: raios.pilula,
    alignItems: 'center',
    justifyContent: 'center',
  },
  figuraPontos: { backgroundColor: cores.amberClaro },
  figuraTroca: { backgroundColor: cores.principalClaro },
  frase: { ...textos.titulo, color: cores.tinta, textAlign: 'center' },
  detalhe: { ...textos.corpo, color: cores.cinza, textAlign: 'center' },
  botao: { alignSelf: 'stretch' },
}))
