import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'
import { Aviso } from '../design-system/componentes/Aviso'
import { Botao } from '../design-system/componentes/Botao'
import { Cartao } from '../design-system/componentes/Cartao'
import { cores, espacos, textos } from '../design-system/tokens'
import { ErroDaApi } from '../lib/api/cliente'
import { buscaEstadoDoEmail, chaveDoEmail, pedeCodigoDeConfirmacao } from '../lib/api/conta'
import { mensagemDoErro } from '../lib/erros'

/**
 * "Confirme seu e-mail" na aba Casa (ADR-0025), para o adulto cujo e-mail
 * ainda não foi confirmado — inclusive quem tem conta de antes desta versão.
 *
 * Some sozinho quando o e-mail está confirmado, e "Agora não" esconde até a
 * próxima vez que o app abrir: é lembrete, não cobrança. Conta de criança não
 * tem e-mail e nunca vê isto. Se a consulta falhar, não mostra nada: um aviso
 * de erro aqui pesaria mais que o próprio lembrete.
 */
let escondidoNestaAbertura = false

export function AvisoDeEmail() {
  const router = useRouter()
  const [escondido, setEscondido] = useState(escondidoNestaAbertura)
  const estado = useQuery({ queryKey: chaveDoEmail, queryFn: buscaEstadoDoEmail })

  function abreConfirmacao() {
    router.push({ pathname: '/confirmar-email', params: { email: estado.data?.email ?? '' } })
  }

  // Pede um código novo e abre a tela. Se um código saiu agora há pouco
  // (ESPERE_UM_MINUTO), ele ainda vale: abre do mesmo jeito.
  const pedido = useMutation({
    mutationFn: pedeCodigoDeConfirmacao,
    onSuccess: abreConfirmacao,
    onError: (erro) => {
      if (erro instanceof ErroDaApi && erro.codigo === 'ESPERE_UM_MINUTO') abreConfirmacao()
      else if (erro instanceof ErroDaApi && erro.codigo === 'EMAIL_JA_CONFIRMADO') {
        void estado.refetch()
      }
    },
  })

  if (escondido || !estado.data?.email || estado.data.verificado) return null

  const erro =
    pedido.error instanceof ErroDaApi &&
    (pedido.error.codigo === 'ESPERE_UM_MINUTO' || pedido.error.codigo === 'EMAIL_JA_CONFIRMADO')
      ? null
      : pedido.error

  return (
    <Cartao destaque="amber">
      <View style={estilos.grupo}>
        <Text style={estilos.titulo}>Confirme seu e-mail</Text>
        <Text style={estilos.nota}>
          Toque em Confirmar e mandamos um código de 6 números para {estado.data.email}. Assim
          você sabe que os e-mails do Nosso Canto chegam nele.
        </Text>
        {erro ? <Aviso mensagem={mensagemDoErro(erro)} /> : null}
        <Botao
          titulo="Confirmar e-mail"
          variante="suave"
          aoTocar={() => pedido.mutate()}
          ocupado={pedido.isPending}
        />
        <Botao
          titulo="Agora não"
          variante="texto"
          aoTocar={() => {
            escondidoNestaAbertura = true
            setEscondido(true)
          }}
        />
      </View>
    </Cartao>
  )
}

const estilos = StyleSheet.create({
  grupo: { gap: espacos.sm },
  titulo: { ...textos.subtitulo, color: cores.tinta },
  nota: { ...textos.legenda, color: cores.cinza },
})
