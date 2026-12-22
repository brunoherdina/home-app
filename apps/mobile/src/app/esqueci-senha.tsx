import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import {
  MINUTOS_DE_VALIDADE_DA_RECUPERACAO,
  pedidoDeRecuperacaoSchema,
  type PedidoDeRecuperacao,
} from '@casa/contracts'
import { router, useLocalSearchParams } from 'expo-router'
import { useForm } from 'react-hook-form'
import { CampoDeTexto } from '../componentes/CampoDeTexto'
import { Aviso } from '../design-system/componentes/Aviso'
import { Botao } from '../design-system/componentes/Botao'
import { Tela } from '../design-system/componentes/Tela'
import { pedeCodigoDeRecuperacao } from '../lib/api/auth'
import { mensagemDoErro } from '../lib/erros'

type Formulario = { email: string }

/**
 * Esqueci a senha, parte 1: o e-mail da conta.
 *
 * Código digitado, e não link no e-mail, porque o app ainda não abre links
 * (deep link é a história 13b). O servidor responde igual para qualquer
 * e-mail, então a tela segue para o passo do código sem dizer se a conta
 * existe.
 */
export default function EsqueciSenha() {
  const { email } = useLocalSearchParams<{ email?: string }>()

  const { control, handleSubmit } = useForm<Formulario, unknown, PedidoDeRecuperacao>({
    resolver: zodResolver(pedidoDeRecuperacaoSchema),
    defaultValues: { email: typeof email === 'string' ? email : '' },
    mode: 'onBlur',
  })

  const pedido = useMutation({
    mutationFn: pedeCodigoDeRecuperacao,
    onSuccess: (_resposta, dados) => {
      router.push({ pathname: '/redefinir-senha', params: { email: dados.email } })
    },
  })

  const enviar = handleSubmit((dados) => pedido.mutate(dados))

  return (
    <Tela
      titulo="Esqueceu a senha? Acontece."
      legenda={`A gente manda um código de 6 números para o seu e-mail. Ele vale por ${MINUTOS_DE_VALIDADE_DA_RECUPERACAO} minutos.`}
      rodape={
        <Botao titulo="Enviar código" aoTocar={() => void enviar()} ocupado={pedido.isPending} />
      }
    >
      {pedido.isError ? <Aviso mensagem={mensagemDoErro(pedido.error)} /> : null}

      <CampoDeTexto
        control={control}
        name="email"
        rotulo="E-mail da conta"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        placeholder="voce@exemplo.com"
        returnKeyType="go"
        onSubmitEditing={() => void enviar()}
      />
    </Tela>
  )
}
