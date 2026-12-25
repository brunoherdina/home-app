import { Linking, StyleSheet, Switch, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Chips } from '../../design-system/componentes/Chips'
import { useCores } from '../../design-system/tema'
import { cores, espacos, textos } from '../../design-system/tokens'
import { SemPermissaoError, temLembretes } from '../../lib/lembretes'
import { mensagemDoErro } from '../../lib/erros'
import { leHora, NENHUM_AVISO, OPCOES_DE_HORA, valorDaHora } from './lembretes'
import { useAvisos } from './useAvisos'

const ROTULO_DOS_PEDIDOS = 'Avisar quando uma criança pedir para confirmar'

/**
 * Os lembretes em Configurações (ADR-0043): a hora do lembrete do dia e, para
 * o adulto de casa com criança, o aviso de pedido. Vale só para este celular.
 * Build que não sabe receber avisos não mostra a seção.
 */
export function LembretesDesteAparelho({ euId, confirmaPedidos }: { euId: string; confirmaPedidos: boolean }) {
  const paleta = useCores()
  const { avisos, mudanca } = useAvisos(euId)
  if (!temLembretes || avisos === undefined) return null
  // Mostra já o que a pessoa tocou, e volta ao de antes se der erro.
  const agora = (mudanca.isPending ? mudanca.variables : avisos) ?? NENHUM_AVISO
  const semPermissao = mudanca.error instanceof SemPermissaoError

  return (
    <View style={estilos.secao}>
      <Text style={estilos.titulo}>Lembretes neste celular</Text>
      <Chips
        rotulo="Lembrete do dia"
        opcoes={OPCOES_DE_HORA}
        valor={valorDaHora(agora.hora)}
        aoEscolher={(valor) => {
          if (!mudanca.isPending) mudanca.mutate({ ...agora, hora: leHora(valor) })
        }}
      />
      {confirmaPedidos ? (
        <View style={estilos.linha}>
          <Text style={estilos.rotulo}>{ROTULO_DOS_PEDIDOS}</Text>
          <Switch
            accessibilityLabel={ROTULO_DOS_PEDIDOS}
            value={agora.pedidos}
            onValueChange={(pedidos) => mudanca.mutate({ ...agora, pedidos })}
            disabled={mudanca.isPending}
            trackColor={{ true: paleta.principal, false: cores.cinza }}
            thumbColor={cores.papel}
          />
        </View>
      ) : null}
      <Text style={estilos.nota}>O aviso diz quantas são, e não quais. À noite, das 21h às 8h, não sai nenhum.</Text>
      {mudanca.isError ? (
        <Aviso mensagem={semPermissao ? mudanca.error.message : mensagemDoErro(mudanca.error)} />
      ) : null}
      {semPermissao ? (
        <Botao
          titulo="Abrir os ajustes do celular"
          variante="suave"
          compacto
          icone="settings-outline"
          aoTocar={() => void Linking.openSettings()}
        />
      ) : null}
    </View>
  )
}

const estilos = StyleSheet.create({
  secao: { gap: espacos.sm },
  titulo: { ...textos.rotulo, color: cores.cinza },
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espacos.sm },
  rotulo: { ...textos.corpo, color: cores.tinta, flexShrink: 1 },
  nota: { ...textos.legenda, color: cores.cinza },
})
