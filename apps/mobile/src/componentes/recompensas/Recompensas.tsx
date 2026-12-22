import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Recompensa } from '@casa/contracts'
import { useRouter } from 'expo-router'
import { ActivityIndicator, Pressable, Switch, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Icone } from '../../design-system/componentes/Icone'
import { PilulaDePontos } from '../../design-system/componentes/PilulaDePontos'
import { cores, espacos, pesos, raios, textos } from '../../design-system/tokens'
import {
  buscaRecompensas,
  chaveDasRecompensas,
  depoisDeMudarRecompensas,
  editaRecompensa,
} from '../../lib/api/recompensas'
import { mensagemDoErro } from '../../lib/erros'
import { iconeDaRecompensa } from '../crianca/icones'
import { nomeDaRecompensa } from './rotulos'
import { criaEstilos, useCores } from '../../design-system/tema'

/**
 * O que o ADULTO combina com as crianças, na aba Casa (ADR-0022): cada
 * recompensa é uma atividade com um preço em pontos e, se for o caso, um tempo
 * (ADR-0029). A criança pede a troca, e o pedido aparece em "Para confirmar" na
 * aba Tarefas.
 *
 * O interruptor tira da lista da criança e põe de volta. Tocar na linha abre a
 * edição (`app/casa/recompensa/[id].tsx`), onde também se remove — a
 * recompensa sai das listas, e troca já feita fica no histórico.
 *
 * Criar abre tela própria (`app/casa/nova-recompensa.tsx`), pelo teclado.
 * Enquanto carrega, um cartão do tamanho de uma linha guarda o lugar, em vez
 * de um giro solto que fazia a aba pular quando a lista chegava.
 */
export function Recompensas() {
  const cores = useCores()
  const estilos = useEstilos()
  const consulta = useQuery({ queryKey: chaveDasRecompensas, queryFn: buscaRecompensas })
  const router = useRouter()

  return (
    <View style={estilos.grupo}>
      {consulta.isPending ? (
        <Cartao style={estilos.guardaLugar}>
          <ActivityIndicator color={cores.principal} />
        </Cartao>
      ) : consulta.isError ? (
        <Aviso mensagem={mensagemDoErro(consulta.error)} />
      ) : consulta.data.length === 0 ? (
        <Text style={estilos.nota}>
          Combinem juntos o que os pontos valem: uma volta de bicicleta, escolher a janta, uma história a
          mais antes de dormir. A criança pede e um adulto libera.
        </Text>
      ) : (
        consulta.data.map((recompensa) => (
          <LinhaDaRecompensa key={recompensa.id} recompensa={recompensa} />
        ))
      )}
      <Botao
        titulo="Adicionar recompensa"
        variante="suave"
        compacto
        icone="add"
        aoTocar={() => router.push('/casa/nova-recompensa')}
      />
    </View>
  )
}

function LinhaDaRecompensa({ recompensa }: { recompensa: Recompensa }) {
  const estilos = useEstilos()
  const cache = useQueryClient()
  const router = useRouter()
  const mudanca = useMutation({
    mutationFn: (ativa: boolean) => editaRecompensa(recompensa.id, { ativa }),
    onSettled: () => depoisDeMudarRecompensas(cache),
  })
  // Mostra já o valor pedido: o interruptor que volta antes de a resposta
  // chegar parece quebrado.
  const ativa = mudanca.isPending && mudanca.variables !== undefined ? mudanca.variables : recompensa.ativa
  const nome = nomeDaRecompensa(recompensa.titulo, recompensa.minutos)

  return (
    <Cartao style={estilos.linha}>
      <Pressable
        style={estilos.areaDeToque}
        accessibilityRole="button"
        accessibilityLabel={`${nome}, ${recompensa.custo} pontos`}
        accessibilityHint="Abre para editar ou remover"
        onPress={() => router.push(`/casa/recompensa/${recompensa.id}`)}
      >
        <View style={[estilos.figura, !ativa && estilos.apagada]}>
          <Icone nome={iconeDaRecompensa(recompensa.titulo)} tamanho={24} cor={ativa ? 'moss' : 'cinza'} />
        </View>
        <View style={estilos.textoDaLinha}>
          <Text style={[estilos.titulo, !ativa && estilos.tituloApagado]}>{nome}</Text>
          <View style={estilos.detalhes}>
            <PilulaDePontos pontos={recompensa.custo} sinal={false} />
            {ativa ? null : <Text style={estilos.nota}>Fora da lista das crianças</Text>}
          </View>
          {mudanca.isError ? <Aviso mensagem={mensagemDoErro(mudanca.error)} /> : null}
        </View>
      </Pressable>
      <Switch
        accessibilityLabel={`${nome} na lista das crianças`}
        value={ativa}
        onValueChange={(valor) => mudanca.mutate(valor)}
        disabled={mudanca.isPending}
        trackColor={{ false: cores.linha, true: cores.lime }}
        thumbColor={cores.superficie}
        ios_backgroundColor={cores.linha}
      />
    </Cartao>
  )
}

const useEstilos = criaEstilos((cores) => ({
  grupo: { gap: espacos.sm },
  guardaLugar: { minHeight: 76, alignItems: 'center', justifyContent: 'center' },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espacos.md },
  areaDeToque: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: espacos.md },
  figura: {
    width: 44,
    height: 44,
    borderRadius: raios.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.principalClaro,
  },
  apagada: { backgroundColor: cores.linha },
  textoDaLinha: { flex: 1, gap: espacos.xs },
  titulo: { ...textos.corpo, ...pesos.medio, color: cores.tinta },
  tituloApagado: { color: cores.cinza },
  detalhes: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm, flexWrap: 'wrap' },
  nota: { ...textos.legenda, color: cores.cinza },
}))
