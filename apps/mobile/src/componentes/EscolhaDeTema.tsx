import { Pressable, Text, View } from 'react-native'
import { Cartao } from '../design-system/componentes/Cartao'
import { Icone } from '../design-system/componentes/Icone'
import { criaEstilos, useTema } from '../design-system/tema'
import { idsDeTema, temas } from '../design-system/temas'
import { espacos, pesos, raios, textos } from '../design-system/tokens'

/**
 * A cor do app, na aba Casa (adulto e criança). Seis bolinhas com o nome
 * embaixo, em duas linhas de três: cabe na largura de qualquer celular sem
 * rolagem de lado, e o nome deixa a escolha clara para quem não distingue bem
 * as cores.
 *
 * A troca vale na hora, em todas as telas abertas (`criaEstilos`), e fica
 * guardada só neste aparelho (`lib/temaGuardado.ts`): a criança pode ter a cor
 * dela sem mudar a do adulto.
 *
 * As outras cores do app não mudam com a escolha: âmbar é ponto, coral pede
 * atenção e limão é sucesso em qualquer tema (`design-system/temas.ts`).
 */
export function EscolhaDeTema() {
  const estilos = useEstilos()
  const { tema: atual, escolheTema } = useTema()

  return (
    <Cartao style={estilos.cartao}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Cor do app" style={estilos.grade}>
        {idsDeTema.map((id) => {
          const tema = temas[id]
          const escolhido = id === atual.id
          return (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ selected: escolhido, checked: escolhido }}
              accessibilityLabel={tema.nome}
              onPress={() => escolheTema(id)}
              style={({ pressed }) => [estilos.opcao, pressed && estilos.pressionada]}
            >
              <View
                style={[
                  estilos.anel,
                  escolhido && { borderColor: tema.principal },
                ]}
              >
                <View style={[estilos.bolinha, { backgroundColor: tema.principal }]}>
                  {escolhido ? <Icone nome="checkmark" tamanho={22} cor="sobrePrincipal" /> : null}
                </View>
              </View>
              <Text style={[estilos.nome, escolhido && estilos.nomeEscolhido]} numberOfLines={1}>
                {tema.nome}
              </Text>
            </Pressable>
          )
        })}
      </View>
      <Text style={estilos.nota}>Muda só neste celular.</Text>
    </Cartao>
  )
}

const TAMANHO = 44

const useEstilos = criaEstilos((cores) => ({
  cartao: { gap: espacos.md, paddingVertical: espacos.lg },
  grade: { flexDirection: 'row', flexWrap: 'wrap', rowGap: espacos.md },
  opcao: { width: '33.33%', alignItems: 'center', gap: espacos.xs },
  pressionada: { opacity: 0.7 },
  // O anel fica transparente e só ganha cor na escolhida: a bolinha não muda
  // de lugar ao trocar, e a marca não depende só do check.
  anel: {
    padding: 3,
    borderRadius: raios.pilula,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  bolinha: {
    width: TAMANHO,
    height: TAMANHO,
    borderRadius: raios.pilula,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nome: { ...textos.legenda, color: cores.cinza },
  nomeEscolhido: { ...pesos.forte, color: cores.principal },
  nota: { ...textos.legenda, color: cores.cinza, textAlign: 'center' },
}))
