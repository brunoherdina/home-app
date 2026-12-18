import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { MoradorPublico } from '@casa/contracts'
import { useRouter } from 'expo-router'
import { Alert, Pressable, Text, View } from 'react-native'
import { Aviso } from '../design-system/componentes/Aviso'
import { Avatar } from '../design-system/componentes/Avatar'
import { Botao } from '../design-system/componentes/Botao'
import { Cartao } from '../design-system/componentes/Cartao'
import { Icone } from '../design-system/componentes/Icone'
import { espacos, raios, textos } from '../design-system/tokens'
import { chaveDaCasa } from '../lib/api/casa'
import { desligaAparelhos, removeCrianca } from '../lib/api/crianca'
import { mensagemDoErro } from '../lib/erros'
import { criaEstilos } from '../design-system/tema'

/**
 * Uma criança da casa, do jeito que o ADULTO a vê na aba Casa (ADR-0019):
 * quem é, ver a tela dela, os ajustes das trocas (ADR-0031) e ligar o
 * aparelho dela. O que é raro e não dá para
 * desfazer (desligar os aparelhos, remover pela LGPD, ADR-0023) fica atrás do
 * botão de mais opções, em vez de empilhado no cartão com o mesmo peso do
 * que se usa todo dia.
 *
 * Cadastrar e ligar o aparelho abrem telas próprias (`app/casa/`): formulário
 * crescendo no meio da rolagem era onde o teclado cobria o campo.
 *
 * O cartão só aparece para adulto, mas quem garante é o servidor: a criança
 * que chamasse estas rotas levaria 403.
 */
export function CriancaNaCasa({ crianca }: { crianca: MoradorPublico }) {
  const estilos = useEstilos()
  const cache = useQueryClient()
  const router = useRouter()
  const desligamento = useMutation({ mutationFn: () => desligaAparelhos(crianca.id) })
  const remocao = useMutation({
    mutationFn: () => removeCrianca(crianca.id),
    onSuccess: () => cache.invalidateQueries({ queryKey: chaveDaCasa }),
  })

  function confirmaRemocao() {
    Alert.alert(
      `Remover ${crianca.apelido} da casa?`,
      'Apaga a conta dela, os pedidos e as trocas. Os pontos das tarefas que ela fez continuam no total da casa, sem o nome dela. Não dá para desfazer.',
      [
        { text: 'Manter', style: 'cancel' },
        { text: 'Remover', style: 'destructive', onPress: () => remocao.mutate() },
      ],
    )
  }

  function confirmaDesligamento() {
    Alert.alert(
      `Desligar os aparelhos de ${crianca.apelido}?`,
      'Ela sai da conta em todos os aparelhos. Para voltar, gere um código novo.',
      [
        { text: 'Manter', style: 'cancel' },
        { text: 'Desligar', style: 'destructive', onPress: () => desligamento.mutate() },
      ],
    )
  }

  // Três botões é o máximo que o Alert do Android mostra — e é o que cabe.
  function abreMais() {
    Alert.alert(crianca.apelido, undefined, [
      { text: 'Fechar', style: 'cancel' },
      { text: 'Desligar aparelhos', onPress: confirmaDesligamento },
      { text: `Remover ${crianca.apelido}`, style: 'destructive', onPress: confirmaRemocao },
    ])
  }

  const erro = desligamento.error ?? remocao.error
  const trabalhando = desligamento.isPending || remocao.isPending

  return (
    <Cartao style={estilos.cartao}>
      <View style={estilos.topo}>
        <Avatar apelido={crianca.apelido} cor={crianca.cor} tamanho={48} />
        <View style={estilos.quem}>
          <Text style={estilos.nome} numberOfLines={1}>
            {crianca.apelido}
          </Text>
          <Text style={estilos.papel}>Criança</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Mais opções de ${crianca.apelido}`}
          accessibilityState={{ busy: trabalhando, disabled: trabalhando }}
          disabled={trabalhando}
          onPress={abreMais}
          hitSlop={espacos.xs}
          style={({ pressed }) => [estilos.mais, pressed && estilos.pressionado]}
        >
          <Icone nome="ellipsis-horizontal" tamanho={22} cor="cinza" />
        </Pressable>
      </View>

      {desligamento.isSuccess ? (
        <Aviso tom="nota" mensagem={`Aparelhos de ${crianca.apelido} desligados.`} />
      ) : null}
      {erro ? <Aviso mensagem={mensagemDoErro(erro)} /> : null}

      <View style={estilos.acoes}>
        <View style={estilos.acao}>
          <Botao
            titulo="Ver a tela"
            variante="suave"
            compacto
            icone="eye-outline"
            aoTocar={() => router.push(`/ver-como/${crianca.id}`)}
          />
        </View>
        <View style={estilos.acao}>
          <Botao
            titulo="Ajustes"
            variante="suave"
            compacto
            icone="options-outline"
            aoTocar={() => router.push(`/casa/ajustes/${crianca.id}`)}
          />
        </View>
        <View style={estilos.acao}>
          <Botao
            titulo="Ligar aparelho"
            variante="suave"
            compacto
            icone="phone-portrait-outline"
            aoTocar={() => {
              desligamento.reset()
              router.push(`/casa/aparelho/${crianca.id}`)
            }}
          />
        </View>
      </View>
    </Cartao>
  )
}

const useEstilos = criaEstilos((cores) => ({
  cartao: { gap: espacos.md },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espacos.md },
  quem: { flex: 1 },
  nome: { ...textos.subtitulo, color: cores.tinta },
  papel: { ...textos.legenda, color: cores.cinza },
  mais: {
    width: 44,
    height: 44,
    borderRadius: raios.pilula,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressionado: { backgroundColor: cores.principalClaro },
  acoes: { flexDirection: 'row', gap: espacos.sm },
  acao: { flex: 1 },
}))
