import { Text, View } from 'react-native'
import { espacos, raios, textos } from '../tokens'
import { criaEstilos } from '../tema'

type Props = {
  mensagem: string
  /** `erro` é falha da request; `nota` é informação neutra. */
  tom?: 'erro' | 'nota'
}

/**
 * Falha que NÃO pertence a um campo: e-mail já em uso, credencial recusada,
 * servidor fora do ar. Erro de campo mora no `Campo`; misturar os dois faria a
 * mensagem de rede aparecer pendurada num input que está correto.
 *
 * `accessibilityLiveRegion` para o leitor de tela anunciar sem que a pessoa
 * precise navegar até aqui — a mensagem surge depois do toque no botão, longe
 * do foco.
 */
export function Aviso({ mensagem, tom = 'erro' }: Props) {
  const estilos = useEstilos()
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[estilos.caixa, tom === 'erro' ? estilos.erro : estilos.nota]}
    >
      <Text style={[estilos.texto, tom === 'erro' ? estilos.textoErro : estilos.textoNota]}>
        {mensagem}
      </Text>
    </View>
  )
}

const useEstilos = criaEstilos((cores) => ({
  caixa: { padding: espacos.md, borderRadius: raios.sm },
  erro: { backgroundColor: cores.coralClaro },
  nota: { backgroundColor: cores.principalClaro },
  texto: { ...textos.corpo },
  textoErro: { color: cores.tinta },
  textoNota: { color: cores.tinta },
}))
