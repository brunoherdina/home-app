import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BONUS_MAXIMO, BONUS_MINIMO, type MoradorPublico, type MudancasDoBonus } from '@casa/contracts'
import { useState } from 'react'
import { StyleSheet, Switch, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { Segmentos } from '../../design-system/componentes/Segmentos'
import { cores, espacos, fontes, textos } from '../../design-system/tokens'
import { useCores } from '../../design-system/tema'
import {
  aprovaMudancaDoBonus,
  buscaMudancasDoBonus,
  chaveDasMudancasDoBonus,
  chaveDoBonus,
  propoeMudancaDoBonus,
  recusaMudancaDoBonus,
} from '../../lib/api/casa'
import { depoisDeMudarTarefas } from '../../lib/api/chaves'
import { mensagemDoErro } from '../../lib/erros'
import { dataCurta } from './prazo'
import {
  descreveBonus,
  descreveMudanca,
  linhaDoRegistro,
  listaDeNomes,
  nomeDe,
  quemFaltaAprovar,
} from './mudancaDoBonus'

const OPCOES = Array.from({ length: BONUS_MAXIMO - BONUS_MINIMO + 1 }, (_, i) => {
  const pontos = String(BONUS_MINIMO + i)
  return { valor: pontos, rotulo: `+${pontos}` }
})

type Props = {
  moradores: readonly MoradorPublico[]
  euId: string
}

/**
 * O bônus da tarefa detestada como ajuste da casa (ADR-0038), na tela de
 * Configurações. Mudar precisa do sim de todos os adultos: aqui um adulto
 * propõe, os outros aprovam ou recusam, e o registro mostra a todos quando e
 * como mudou. As regras são do banco; esta tela só mostra e pede.
 *
 * Quando uma proposta vale, as tarefas são lidas de novo: cada uma traz o
 * valor do bônus da casa.
 */
export function BonusDaCasa({ moradores, euId }: Props) {
  const cache = useQueryClient()
  const consulta = useQuery({ queryKey: chaveDasMudancasDoBonus, queryFn: buscaMudancasDoBonus })

  async function guarda(dados: MudancasDoBonus) {
    const antes = cache.getQueryData<MudancasDoBonus>(chaveDasMudancasDoBonus)
    cache.setQueryData(chaveDasMudancasDoBonus, dados)
    cache.setQueryData(chaveDoBonus, dados.atual)
    const mudou = antes && (antes.atual.ativo !== dados.atual.ativo || antes.atual.pontos !== dados.atual.pontos)
    if (mudou) await depoisDeMudarTarefas(cache)
  }

  const proposta = useMutation({ mutationFn: propoeMudancaDoBonus, onSuccess: guarda })
  const aprovacao = useMutation({ mutationFn: aprovaMudancaDoBonus, onSuccess: guarda })
  const recusa = useMutation({ mutationFn: recusaMudancaDoBonus, onSuccess: guarda })
  const falha = proposta.error ?? aprovacao.error ?? recusa.error

  if (consulta.isError) return <Aviso mensagem={mensagemDoErro(consulta.error)} />
  if (!consulta.data) return null
  const { atual, pendente, historico } = consulta.data
  const adultos = moradores.filter((morador) => morador.papel !== 'crianca').length

  return (
    <View style={estilos.grupo}>
      <Text style={estilos.texto}>
        Em rodízio, quem estiver da vez numa tarefa que todos detestam ganha um bônus. Agora:{' '}
        <Text style={estilos.destaque}>{descreveBonus(atual)}</Text>.
      </Text>

      {pendente ? (
        <Cartao destaque="principal" style={estilos.cartao}>
          <Text style={estilos.texto}>
            {nomeDe(pendente.propostaPor, moradores)} propôs {descreveMudanca(pendente)}.
          </Text>
          <Text style={estilos.explicacao}>
            Aprovaram: {listaDeNomes(pendente.aprovadaPor.map((id) => nomeDe(id, moradores)))}.
            {quemFaltaAprovar(pendente, moradores).length > 0
              ? ` Falta: ${listaDeNomes(quemFaltaAprovar(pendente, moradores).map((m) => m.apelido))}.`
              : ''}{' '}
            Se ninguém decidir, expira {dataCurta(new Date(pendente.expiraEm))}.
          </Text>
          <View style={estilos.botoes}>
            {pendente.aprovadaPor.includes(euId) ? null : (
              <Botao
                titulo="Aprovar"
                compacto
                aoTocar={() => aprovacao.mutate(pendente.id)}
                ocupado={aprovacao.isPending}
              />
            )}
            <Botao
              titulo={pendente.propostaPor === euId ? 'Cancelar proposta' : 'Recusar'}
              variante="texto"
              compacto
              aoTocar={() => recusa.mutate(pendente.id)}
              ocupado={recusa.isPending}
            />
          </View>
        </Cartao>
      ) : (
        <Proposta
          key={`${atual.ativo}-${atual.pontos}`}
          atual={atual}
          adultos={adultos}
          enviando={proposta.isPending}
          aoPropor={(dados) => proposta.mutate(dados)}
        />
      )}

      {falha ? <Aviso mensagem={mensagemDoErro(falha)} /> : null}

      {historico.length > 0 ? (
        <View style={estilos.registro}>
          <Text style={estilos.subtitulo}>Quando mudou</Text>
          {historico.map((mudanca) => (
            <Text key={mudanca.id} style={estilos.explicacao}>
              {linhaDoRegistro(mudanca, moradores)}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  )
}

type PropsDaProposta = {
  atual: { ativo: boolean; pontos: number }
  adultos: number
  enviando: boolean
  aoPropor: (dados: { ativo: boolean; pontos: number }) => void
}

/** Escolher o novo bônus e propor. Nada muda antes de todos os adultos aprovarem. */
function Proposta({ atual, adultos, enviando, aoPropor }: PropsDaProposta) {
  const paleta = useCores()
  const [ativo, setAtivo] = useState(atual.ativo)
  const [pontos, setPontos] = useState(Math.min(Math.max(atual.pontos, BONUS_MINIMO), BONUS_MAXIMO))
  const igual = ativo === atual.ativo && (!ativo || pontos === atual.pontos)

  return (
    <View style={estilos.grupo}>
      <View style={estilos.linha}>
        <Text style={estilos.rotulo}>Bônus ligado</Text>
        <Switch
          accessibilityLabel="Bônus ligado"
          value={ativo}
          onValueChange={setAtivo}
          trackColor={{ true: paleta.principal, false: cores.cinza }}
          thumbColor={cores.papel}
        />
      </View>
      {ativo ? (
        <Segmentos
          rotulo="Quanto vale o bônus"
          opcoes={OPCOES}
          valor={String(pontos)}
          aoEscolher={(valor) => setPontos(Number(valor))}
        />
      ) : null}
      <Text style={estilos.explicacao}>
        {adultos > 1
          ? 'Muda quando todos os adultos concordarem. Fica anotado, para ninguém precisar lembrar.'
          : 'Você é o único adulto da casa, então muda na hora. Fica no registro.'}
      </Text>
      <Botao
        titulo={adultos > 1 ? 'Propor mudança' : 'Mudar o bônus'}
        variante="suave"
        compacto
        desabilitado={igual}
        ocupado={enviando}
        aoTocar={() => aoPropor({ ativo, pontos: ativo ? pontos : atual.pontos })}
      />
    </View>
  )
}

const estilos = StyleSheet.create({
  grupo: { gap: espacos.sm },
  cartao: { gap: espacos.xs },
  botoes: { flexDirection: 'row', gap: espacos.sm, alignItems: 'center' },
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espacos.sm },
  rotulo: { ...textos.corpo, color: cores.tinta, flexShrink: 1 },
  texto: { ...textos.corpo, color: cores.tinta },
  destaque: { ...textos.corpo, fontFamily: fontes.uiForte, color: cores.tinta },
  subtitulo: { ...textos.legenda, fontFamily: fontes.uiForte, color: cores.tinta },
  explicacao: { ...textos.legenda, color: cores.cinza },
  registro: { gap: espacos.xs },
})
