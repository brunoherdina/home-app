import { pontosDaTarefa, temBonus, valorDoBonusDe, type MoradorPublico, type Tarefa } from '@casa/contracts'
import { Pressable, Text, View } from 'react-native'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Icone } from '../../design-system/componentes/Icone'
import { PilulaDePontos } from '../../design-system/componentes/PilulaDePontos'
import { type Cor, cores, espacos, pesos, raios, textos } from '../../design-system/tokens'
import { feitaPorExtenso, linhaDosDias } from './frequencia'
import { NOMES_DE_MODO, estrelasPorExtenso } from './rotulos'
import { resumoDaObrigatoria } from './obrigatoria'
import { situacaoDoPrazo } from './prazo'
import { criaEstilos } from '../../design-system/tema'

type Props = {
  tarefa: Tarefa
  /** Os moradores da casa por id — vem de `GET /api/casa`, já em cache. */
  moradores: ReadonlyMap<string, MoradorPublico>
  euId: string
  /** Sem `aoAbrir` o cartão não abre a edição: é o caso da criança (ADR-0019). */
  aoAbrir?: () => void
  /** Sem `aoConcluir` não há botão: tarefa que a criança não pode pedir. */
  aoConcluir?: () => void
  concluindo: boolean
  /** "Concluir" para adulto, "Fiz" para criança. */
  rotuloDoConcluir?: string
  /** A criança já pediu e o pedido espera um adulto (além do que `tarefa.hoje` diz). */
  esperandoAdulto?: boolean
}

/**
 * Uma tarefa na lista: o que é, quanto vale, de quem é a vez.
 *
 * O que o cartão NÃO mostra é deliberado: quantas vezes foi feita, quem fez
 * por último, pontos de alguém. O contrato não traz nada disso (ADR-0010), e
 * a tela não tem como inventar.
 *
 * O valor em pontos é calculado aqui com `pontosDaTarefa` — a mesma função
 * que o servidor usa ao gravar. Mostrar é permitido; o que vale é o que o
 * servidor devolve na conclusão.
 */
export function CartaoDeTarefa({
  tarefa,
  moradores,
  euId,
  aoAbrir,
  aoConcluir,
  concluindo,
  rotuloDoConcluir = 'Concluir',
  esperandoAdulto = false,
}: Props) {
  const estilos = useEstilos()
  // Marca manual ou todos os adultos detestam (ADR-0036): o mesmo bônus, no
  // valor que a casa ajustou (ADR-0038). Casa com o bônus desligado: nenhum.
  const comBonus = temBonus(tarefa)
  // Feita hoje, ninguém marca de novo até amanhã (ADR-0028): sem botão, mais
  // apagada, e o servidor recusaria de qualquer jeito.
  const feitaHoje = tarefa.hoje === 'feita'
  const esperando = !feitaHoje && (esperandoAdulto || tarefa.hoje === 'esperando')
  // Fora do dia dela, a tarefa fica apagada e sem a faixa: dá para adiantar, não cobra.
  const ehComigo =
    !feitaHoje && tarefa.valeHoje && tarefa.modo !== 'aberta' && tarefa.responsavelId === euId
  const dias = linhaDosDias(tarefa)

  return (
    // A faixa musgo marca o que é seu, para "é com você" aparecer de longe na
    // lista. Não é ranking: diz de quem é a tarefa, não quanto alguém fez.
    <Cartao
      destaque={ehComigo ? 'principal' : undefined}
      style={[estilos.cartao, (feitaHoje || !tarefa.valeHoje) && estilos.apagada]}
    >
      <Pressable
        accessibilityRole={aoAbrir ? 'button' : undefined}
        accessibilityLabel={aoAbrir ? `Editar ${tarefa.titulo}` : tarefa.titulo}
        onPress={aoAbrir}
        disabled={!aoAbrir}
        style={({ pressed }) => [estilos.corpo, pressed && aoAbrir && estilos.pressionado]}
      >
        <View style={estilos.topo}>
          <View style={estilos.textos}>
            <Text style={estilos.titulo}>{tarefa.titulo}</Text>
            <Text style={estilos.detalhe}>
              {NOMES_DE_MODO[tarefa.modo]} · {estrelasPorExtenso(tarefa.peso)}
              {tarefa.recorrencia === 'unica' ? ' · Uma vez só' : ''}
            </Text>
          </View>
          <PilulaDePontos pontos={pontosDaTarefa(tarefa)} />
        </View>
        {tarefa.prazo ? <LinhaDoPrazo prazo={tarefa.prazo} /> : null}
        {tarefa.obrigatoria ? <LinhaDaObrigatoria tarefa={tarefa} /> : null}
        {dias ? (
          <View style={estilos.linha}>
            <Icone nome="calendar-outline" tamanho={14} cor="cinza" />
            <Text style={estilos.dias}>{dias}</Text>
          </View>
        ) : null}
        {comBonus ? (
          <View style={estilos.linha}>
            <Icone nome="flame" tamanho={14} cor="coral" />
            <Text style={estilos.bonus}>
              Todo mundo detesta: +{valorDoBonusDe(tarefa)} de bônus para quem fizer
            </Text>
          </View>
        ) : null}
      </Pressable>
      <View style={estilos.rodape}>
        <View style={estilos.quemCaixa}>
          <DeQuemE tarefa={tarefa} moradores={moradores} euId={euId} />
        </View>
        {feitaHoje ? (
          <View style={estilos.esperando} accessible accessibilityLabel={feitaPorExtenso(tarefa)}>
            <Icone nome="checkmark-circle" tamanho={16} cor="principal" />
            <Text style={estilos.feitaTexto}>Feita hoje</Text>
          </View>
        ) : esperando ? (
          <View style={estilos.esperando}>
            <Icone nome="time-outline" tamanho={14} cor="cinza" />
            <Text style={estilos.esperandoTexto}>Esperando alguém confirmar</Text>
          </View>
        ) : aoConcluir ? (
          <Botao
            titulo={rotuloDoConcluir}
            variante="suave"
            compacto
            icone="checkmark"
            aoTocar={aoConcluir}
            ocupado={concluindo}
          />
        ) : null}
      </View>
    </Cartao>
  )
}

/**
 * "De quem é" dito do jeito de cada modo: rodízio tem VEZ, fixo tem DONO,
 * aberta não tem ninguém. Responsável nulo em rodízio/fixo é estado legítimo
 * (conta apagada, rodízio que ainda não começou) e não erro.
 */
function DeQuemE({ tarefa, moradores, euId }: Pick<Props, 'tarefa' | 'moradores' | 'euId'>) {
  const estilos = useEstilos()
  if (tarefa.modo === 'aberta') return <Text style={estilos.quem}>Livre: quem puder, pega</Text>

  const morador = tarefa.responsavelId ? moradores.get(tarefa.responsavelId) : undefined
  if (!morador) {
    return (
      <Text style={estilos.quem}>
        {tarefa.modo === 'rodizio' ? 'O rodízio começa na próxima vez' : 'Sem ninguém ainda'}
      </Text>
    )
  }

  const souEu = morador.id === euId
  const texto =
    tarefa.modo === 'rodizio'
      ? souEu
        ? 'Sua vez'
        : `Vez de ${morador.apelido}`
      : souEu
        ? 'Com você'
        : `Com ${morador.apelido}`

  return (
    <View style={estilos.linhaQuem}>
      <View style={[estilos.bolinha, { backgroundColor: cores[morador.cor as Cor] ?? cores.cinza }]} />
      <Text style={[estilos.quem, souEu && estilos.quemEu]}>{texto}</Text>
    </View>
  )
}

/**
 * "Combinado · seg a sex", e "hoje não é dia" fora dos dias ou do período
 * (ADR-0030). Nesse caso a criança nem vê a tarefa; o adulto vê, para editar.
 */
function LinhaDaObrigatoria({ tarefa }: { tarefa: Tarefa }) {
  const estilos = useEstilos()
  return (
    <View style={estilos.linha}>
      <Icone nome="alert-circle-outline" tamanho={14} cor={tarefa.valeHoje ? 'principal' : 'cinza'} />
      <Text style={[estilos.obrigatoria, !tarefa.valeHoje && estilos.obrigatoriaHojeNao]}>
        {resumoDaObrigatoria(tarefa)}
        {tarefa.valeHoje ? '' : ' · hoje não é dia'}
      </Text>
    </View>
  )
}

/** "Até amanhã às 16h", ou em coral quando passou. Passar não muda nada além disso (ADR-0026). */
function LinhaDoPrazo({ prazo }: { prazo: string }) {
  const estilos = useEstilos()
  const situacao = situacaoDoPrazo(prazo, new Date())
  return (
    <View style={estilos.linha}>
      <Icone nome="time-outline" tamanho={14} cor={situacao.passou ? 'coral' : 'cinza'} />
      <Text style={[estilos.prazo, situacao.passou && estilos.prazoPassou]}>{situacao.texto}</Text>
    </View>
  )
}

const useEstilos = criaEstilos((cores) => ({
  prazo: { ...textos.legenda, color: cores.tinta, flexShrink: 1 },
  dias: { ...textos.legenda, color: cores.cinza, flexShrink: 1 },
  obrigatoria: { ...textos.legenda, ...pesos.medio, color: cores.principal, flexShrink: 1 },
  obrigatoriaHojeNao: { color: cores.cinza },
  prazoPassou: { ...pesos.medio, color: cores.coral },
  cartao: { padding: 0, gap: 0 },
  corpo: { padding: espacos.md, paddingBottom: espacos.sm, gap: espacos.sm },
  pressionado: { opacity: 0.7 },
  topo: { flexDirection: 'row', alignItems: 'flex-start', gap: espacos.md },
  textos: { flex: 1, gap: 2 },
  titulo: { ...textos.corpo, ...pesos.forte, color: cores.tinta },
  detalhe: { ...textos.legenda, color: cores.cinza },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espacos.xs },
  bonus: { ...textos.legenda, ...pesos.medio, color: cores.coral, flexShrink: 1 },
  rodape: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espacos.sm,
    paddingHorizontal: espacos.md,
    paddingBottom: espacos.sm,
    minHeight: 44,
  },
  quemCaixa: { flex: 1 },
  linhaQuem: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  bolinha: { width: 10, height: 10, borderRadius: raios.pilula },
  quem: { ...textos.legenda, color: cores.tinta },
  quemEu: { color: cores.principal, ...pesos.forte },
  esperando: { flexDirection: 'row', alignItems: 'center', gap: espacos.xs },
  esperandoTexto: { ...textos.legenda, color: cores.cinza },
  apagada: { opacity: 0.7 },
  feitaTexto: { ...textos.legenda, ...pesos.forte, color: cores.principal },
}))
