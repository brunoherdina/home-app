import { Text, View } from 'react-native'
import { Botao } from '../design-system/componentes/Botao'
import { espacos, textos } from '../design-system/tokens'
import { criaEstilos } from '../design-system/tema'

type Props = {
  aoTentarDeNovo: () => void
  ocupado?: boolean
}

/**
 * O terceiro destino do boot, e o motivo de `restauraSessao` distinguir
 * "negado" de "não deu para tentar agora" (ADR-0008).
 *
 * Sem esta tela, a queda de rede cairia no login — e quem tem sessão válida
 * seria mandado digitar a senha por causa de um túnel de metrô. A credencial
 * continua no cofre; o que falta é o servidor.
 */
export function SemConexao({ aoTentarDeNovo, ocupado }: Props) {
  const estilos = useEstilos()
  return (
    <View style={estilos.tela}>
      <Text style={estilos.titulo}>Sem conexão</Text>
      <Text style={estilos.corpo}>
        Parece que a internet caiu. Você continua na sua conta; quando ela voltar, toque em Tentar de novo.
      </Text>
      <Botao titulo="Tentar de novo" aoTocar={aoTentarDeNovo} ocupado={ocupado} />
    </View>
  )
}

const useEstilos = criaEstilos((cores) => ({
  tela: {
    flex: 1,
    justifyContent: 'center',
    gap: espacos.md,
    padding: espacos.lg,
    backgroundColor: cores.papel,
  },
  titulo: { ...textos.titulo, color: cores.principal },
  corpo: { ...textos.corpo, color: cores.cinza },
}))
