import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { criarRecompensaSchema, PONTOS_POR_PESO, type Recompensa } from '@casa/contracts'
import { useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Campo } from '../../design-system/componentes/Campo'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Chips } from '../../design-system/componentes/Chips'
import { PilulaDePontos } from '../../design-system/componentes/PilulaDePontos'
import { cores, espacos, pesos, textos } from '../../design-system/tokens'
import {
  buscaRecompensas,
  chaveDasRecompensas,
  criaRecompensa,
  depoisDeMudarRecompensas,
  editaRecompensa,
} from '../../lib/api/recompensas'
import { mensagemDoErro } from '../../lib/erros'
import { pontosPorExtenso } from '../tarefa/rotulos'
import { leCusto, minutosPorExtenso, OPCOES_DE_MINUTOS } from './rotulos'

const OPCOES = OPCOES_DE_MINUTOS.map((minutos) => ({ valor: String(minutos), rotulo: minutosPorExtenso(minutos) }))

/**
 * O que o ADULTO combina com as crianças, na aba Casa (ADR-0022): cada
 * recompensa é um tempo numa atividade com um preço em pontos. A criança pede
 * a troca, e o pedido aparece em "Para confirmar" na aba Tarefas.
 *
 * Não há apagar: recompensa já trocada fica no histórico da criança. Desativar
 * tira da lista dela.
 */
export function Recompensas() {
  const consulta = useQuery({ queryKey: chaveDasRecompensas, queryFn: buscaRecompensas })
  const [adicionando, setAdicionando] = useState(false)

  if (consulta.isPending) return <ActivityIndicator color={cores.moss} />
  if (consulta.isError) return <Aviso mensagem={mensagemDoErro(consulta.error)} />

  return (
    <View style={estilos.grupo}>
      {consulta.data.length === 0 && !adicionando ? (
        <Text style={estilos.nota}>
          Combine com as crianças o que os pontos compram: tempo de videogame, de tablet, de
          bicicleta. Elas pedem a troca e um adulto libera.
        </Text>
      ) : null}
      {consulta.data.map((recompensa) => (
        <LinhaDaRecompensa key={recompensa.id} recompensa={recompensa} />
      ))}
      {adicionando ? (
        <NovaRecompensa aoTerminar={() => setAdicionando(false)} />
      ) : (
        <Botao titulo="Adicionar recompensa" variante="texto" icone="add" aoTocar={() => setAdicionando(true)} />
      )}
    </View>
  )
}

function LinhaDaRecompensa({ recompensa }: { recompensa: Recompensa }) {
  const cache = useQueryClient()
  const mudanca = useMutation({
    mutationFn: () => editaRecompensa(recompensa.id, { ativa: !recompensa.ativa }),
    onSettled: () => depoisDeMudarRecompensas(cache),
  })
  return (
    <Cartao style={[estilos.linha, !recompensa.ativa && estilos.inativa]}>
      <View style={estilos.textoDaLinha}>
        <Text style={estilos.titulo}>
          {minutosPorExtenso(recompensa.minutos)} de {recompensa.titulo}
        </Text>
        <View style={estilos.detalhes}>
          <PilulaDePontos pontos={recompensa.custo} sinal={false} />
          {recompensa.ativa ? null : <Text style={estilos.nota}>Desativada</Text>}
        </View>
        {mudanca.isError ? <Aviso mensagem={mensagemDoErro(mudanca.error)} /> : null}
      </View>
      <Botao
        titulo={recompensa.ativa ? 'Desativar' : 'Reativar'}
        variante="texto"
        compacto
        aoTocar={() => mudanca.mutate()}
        ocupado={mudanca.isPending}
      />
    </Cartao>
  )
}

type Erros = { titulo?: string; custo?: string }

function NovaRecompensa({ aoTerminar }: { aoTerminar: () => void }) {
  const cache = useQueryClient()
  const [titulo, setTitulo] = useState('')
  const [minutos, setMinutos] = useState('30')
  const [custo, setCusto] = useState('')
  const [erros, setErros] = useState<Erros>({})

  const cadastro = useMutation({
    mutationFn: criaRecompensa,
    onSuccess: async () => {
      await depoisDeMudarRecompensas(cache)
      aoTerminar()
    },
  })

  function enviar() {
    const valorDoCusto = leCusto(custo)
    const dados = criarRecompensaSchema.safeParse({ titulo, minutos: Number(minutos), custo: valorDoCusto })
    if (!dados.success) {
      // Mensagens daqui, e não as do zod: os limites são do contrato, o texto
      // é o que a pessoa entende.
      setErros({
        titulo: titulo.trim().length === 0 ? 'Diga o que é, como "videogame".' : undefined,
        custo: valorDoCusto === null || valorDoCusto < 1 || valorDoCusto > 500 ? 'Um número de 1 a 500.' : undefined,
      })
      return
    }
    setErros({})
    cadastro.mutate(dados.data)
  }

  return (
    <Cartao style={estilos.formulario}>
      {cadastro.isError ? <Aviso mensagem={mensagemDoErro(cadastro.error)} /> : null}
      <Campo
        rotulo="Atividade"
        value={titulo}
        onChangeText={setTitulo}
        placeholder="videogame"
        maxLength={40}
        erro={erros.titulo}
      />
      <Chips rotulo="Tempo" opcoes={OPCOES} valor={minutos} aoEscolher={setMinutos} />
      <Campo
        rotulo="Custa quantos pontos"
        value={custo}
        onChangeText={setCusto}
        keyboardType="number-pad"
        maxLength={3}
        placeholder="10"
        erro={erros.custo}
        dica={`Uma tarefa leve vale ${pontosPorExtenso(PONTOS_POR_PESO.leve)}; uma pesada, ${PONTOS_POR_PESO.pesado}.`}
      />
      <Botao titulo="Adicionar" aoTocar={enviar} ocupado={cadastro.isPending} />
      <Botao titulo="Cancelar" variante="texto" aoTocar={aoTerminar} desabilitado={cadastro.isPending} />
    </Cartao>
  )
}

const estilos = StyleSheet.create({
  grupo: { gap: espacos.sm },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  inativa: { opacity: 0.6 },
  textoDaLinha: { flex: 1, gap: espacos.xs },
  titulo: { ...textos.corpo, ...pesos.medio, color: cores.tinta },
  detalhes: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  formulario: { gap: espacos.xs },
  nota: { ...textos.legenda, color: cores.cinza },
})
