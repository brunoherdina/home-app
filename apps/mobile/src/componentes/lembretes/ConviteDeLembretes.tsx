import { useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { saidaSuave } from '../../design-system/movimento'
import { cores, espacos, pesos, textos } from '../../design-system/tokens'
import { renovaAvisos, SemPermissaoError, temLembretes } from '../../lib/lembretes'
import { mensagemDoErro } from '../../lib/erros'
import { avisosSugeridos, NENHUM_AVISO, textoDoConvite } from './lembretes'
import { useAvisos } from './useAvisos'

type Props = {
  euId: string
  souCrianca: boolean
  /** Adulto de casa com criança: também recebe os pedidos para confirmar. */
  confirmaPedidos: boolean
  /** Só depois do primeiro ponto: no primeiro dia já tem convite demais. */
  jaFezAlgo: boolean
}

/**
 * O convite dos lembretes, no topo de Tarefas (ADR-0043). Aparece uma vez: a
 * resposta, qualquer que seja, faz ele sumir, e depois a escolha mora em
 * Configurações. A janela de permissão do celular só abre no "Quero".
 */
export function ConviteDeLembretes({ euId, souCrianca, confirmaPedidos, jaFezAlgo }: Props) {
  const { avisos, mudanca } = useAvisos(euId)

  useEffect(() => {
    if (temLembretes) void renovaAvisos(euId)
  }, [euId])

  if (!temLembretes || avisos !== null || !jaFezAlgo) return null

  return (
    <Animated.View exiting={saidaSuave()}>
      <Cartao>
        <Text style={estilos.titulo}>Quer um lembrete no celular?</Text>
        <Text style={estilos.texto}>{textoDoConvite(souCrianca, confirmaPedidos)}</Text>
        {mudanca.isError ? (
          <Aviso
            mensagem={mudanca.error instanceof SemPermissaoError ? mudanca.error.message : mensagemDoErro(mudanca.error)}
          />
        ) : null}
        <View style={estilos.acoes}>
          <View style={estilos.metade}>
            <Botao
              titulo="Agora não"
              variante="texto"
              compacto
              aoTocar={() => mudanca.mutate(NENHUM_AVISO)}
              desabilitado={mudanca.isPending}
            />
          </View>
          <View style={estilos.metade}>
            <Botao
              titulo="Quero"
              compacto
              aoTocar={() => mudanca.mutate(avisosSugeridos(confirmaPedidos))}
              ocupado={mudanca.isPending}
            />
          </View>
        </View>
      </Cartao>
    </Animated.View>
  )
}

const estilos = StyleSheet.create({
  titulo: { ...textos.corpo, ...pesos.forte, color: cores.tinta },
  texto: { ...textos.legenda, color: cores.cinza },
  acoes: { flexDirection: 'row', gap: espacos.sm, paddingTop: espacos.xs },
  metade: { flex: 1 },
})
