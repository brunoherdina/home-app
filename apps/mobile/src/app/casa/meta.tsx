import { combinarMetaSchema, META_MAXIMA, type MetaDaCasa } from '@casa/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native'
import { dicaDosPontos, lePontosDaMeta } from '../../componentes/meta/meta'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Campo } from '../../design-system/componentes/Campo'
import { Tela } from '../../design-system/componentes/Tela'
import { useCores } from '../../design-system/tema'
import { cores, espacos } from '../../design-system/tokens'
import { buscaMeta, chaveDaMeta, combinaMeta, tiraMeta } from '../../lib/api/casa'
import { mensagemDoErro } from '../../lib/erros'

/**
 * Combinar a meta da semana (ADR-0042): a recompensa da casa e quantos pontos
 * juntar. Qualquer adulto combina, troca ou tira. Espera a leitura chegar para
 * o formulário nascer com o que já está combinado.
 */
export default function Meta() {
  const paleta = useCores()
  const consulta = useQuery({ queryKey: chaveDaMeta, queryFn: buscaMeta })

  if (consulta.data) return <Formulario dados={consulta.data} />
  if (consulta.isError) {
    return (
      <View style={estilos.centro}>
        <Aviso mensagem={mensagemDoErro(consulta.error)} />
        <Botao titulo="Voltar" aoTocar={() => router.back()} />
      </View>
    )
  }
  return (
    <View style={estilos.centro}>
      <ActivityIndicator color={paleta.principal} />
    </View>
  )
}

function Formulario({ dados }: { dados: MetaDaCasa }) {
  const cache = useQueryClient()
  // O que já estava combinado quando a tela abriu: a leitura de fundo não troca
  // o que a pessoa está digitando.
  const [inicial] = useState(dados.meta)
  const [recompensa, setRecompensa] = useState(inicial?.recompensa ?? '')
  const [pontos, setPontos] = useState(inicial ? String(inicial.pontos) : '')
  const [erros, setErros] = useState<{ recompensa?: string; pontos?: string }>({})

  const combinado = useMutation({
    mutationFn: combinaMeta,
    onSuccess: (meta) => {
      cache.setQueryData(chaveDaMeta, meta)
      router.back()
    },
  })
  const retirada = useMutation({
    mutationFn: tiraMeta,
    onSuccess: () => {
      cache.setQueryData<MetaDaCasa>(chaveDaMeta, (atual) => (atual ? { ...atual, meta: null } : atual))
      router.back()
    },
  })
  const ocupado = combinado.isPending || retirada.isPending
  const falha = combinado.error ?? retirada.error

  function envia() {
    const numero = lePontosDaMeta(pontos)
    const meta = combinarMetaSchema.safeParse({ recompensa, pontos: numero })
    if (!meta.success) {
      setErros({
        recompensa: recompensa.trim().length === 0 ? 'Diga o que a casa ganha, como "pizza no sábado".' : undefined,
        pontos: numero === null || numero < 1 || numero > META_MAXIMA ? `Um número de 1 a ${META_MAXIMA}.` : undefined,
      })
      return
    }
    setErros({})
    combinado.mutate(meta.data)
  }

  function confirmaRetirada() {
    Alert.alert('Tirar a meta?', 'A barra some para todo mundo. Os pontos de cada um continuam.', [
      { text: 'Manter', style: 'cancel' },
      { text: 'Tirar', style: 'destructive', onPress: () => retirada.mutate() },
    ])
  }

  return (
    <Tela
      titulo="O que a casa quer ganhar junta?"
      legenda="De segunda a domingo, os pontos de todo mundo enchem a mesma barra. Na segunda ela começa de novo."
      rodape={
        <>
          <Botao titulo={inicial ? 'Salvar' : 'Combinar a meta'} aoTocar={envia} ocupado={combinado.isPending} desabilitado={ocupado} />
          {inicial ? (
            <Botao
              titulo="Tirar a meta"
              variante="texto"
              aoTocar={confirmaRetirada}
              ocupado={retirada.isPending}
              desabilitado={ocupado}
            />
          ) : null}
          <Botao titulo="Cancelar" variante="texto" aoTocar={() => router.back()} desabilitado={ocupado} />
        </>
      }
    >
      {falha ? <Aviso mensagem={mensagemDoErro(falha)} /> : null}
      <Campo
        rotulo="Recompensa da casa"
        value={recompensa}
        onChangeText={setRecompensa}
        placeholder="pizza no sábado"
        maxLength={60}
        erro={erros.recompensa}
      />
      <Campo
        rotulo="Quantos pontos na semana"
        value={pontos}
        onChangeText={setPontos}
        keyboardType="number-pad"
        maxLength={4}
        placeholder="60"
        erro={erros.pontos}
        dica={dicaDosPontos(dados.semanaPassada)}
      />
    </Tela>
  )
}

const estilos = StyleSheet.create({
  centro: { flex: 1, justifyContent: 'center', gap: espacos.md, padding: espacos.lg, backgroundColor: cores.papel },
})
