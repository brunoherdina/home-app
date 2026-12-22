import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { confirmacaoDeEmailSchema, type ConfirmacaoDeEmail } from '@casa/contracts'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useForm } from 'react-hook-form'
import { CampoDeTexto } from '../componentes/CampoDeTexto'
import { Aviso } from '../design-system/componentes/Aviso'
import { Botao } from '../design-system/componentes/Botao'
import { Tela } from '../design-system/componentes/Tela'
import { ErroDaApi } from '../lib/api/cliente'
import { chaveDoEmail, confirmaEmail, pedeCodigoDeConfirmacao } from '../lib/api/conta'
import { mensagemDoErro } from '../lib/erros'
import { conviteRecebido } from '../lib/conviteRecebido'

type Formulario = { codigo: string }

/**
 * Confirmar o e-mail com o código de 6 números (ADR-0025).
 *
 * Abre de dois lugares:
 * - logo depois do cadastro (`depois=cadastro`): o código acabou de sair, e
 *   daqui a pessoa segue para a casa, confirmando ou não. Sem voltar, pelo
 *   motivo de `nova-casa`: atrás está um cadastro que só daria 409;
 * - pelo aviso da aba Casa, para quem deixou para depois ou tem conta de
 *   antes: volta para a aba.
 *
 * "Agora não" existe porque nada no app depende de confirmar. Trancar alguém
 * fora por um e-mail que demorou a chegar seria pior que não confirmar.
 */
export default function ConfirmarEmail() {
  const cache = useQueryClient()
  const { depois, email } = useLocalSearchParams<{ depois?: string; email?: string }>()
  const doCadastro = depois === 'cadastro'
  const emailDaConta = typeof email === 'string' ? email : ''

  const { control, handleSubmit, setError, formState } = useForm<
    Formulario,
    unknown,
    ConfirmacaoDeEmail
  >({
    resolver: zodResolver(confirmacaoDeEmailSchema),
    defaultValues: { codigo: '' },
    mode: 'onBlur',
  })

  function segue() {
    if (!doCadastro) {
      router.back()
      return
    }
    // O mesmo destino que o cadastro teria sem esta tela.
    const codigo = conviteRecebido.le()
    if (codigo) router.replace({ pathname: '/entrar-na-casa', params: { codigo } })
    else router.replace('/nova-casa')
  }

  const confirmacao = useMutation({
    mutationFn: confirmaEmail,
    onSuccess: (estado) => {
      cache.setQueryData(chaveDoEmail, estado)
      segue()
    },
    onError: (erro) => {
      if (erro instanceof ErroDaApi && erro.codigo === 'CODIGO_INVALIDO') {
        setError('codigo', { message: erro.message })
      }
    },
  })

  const reenvio = useMutation({ mutationFn: pedeCodigoDeConfirmacao })

  const enviar = handleSubmit((dados) => confirmacao.mutate(dados))

  const erroGeral =
    confirmacao.error instanceof ErroDaApi && confirmacao.error.codigo === 'CODIGO_INVALIDO'
      ? null
      : confirmacao.error

  const legenda = emailDaConta
    ? `Mandamos um código de 6 números para ${emailDaConta}. Confira também o spam.`
    : 'Digite o código de 6 números que chegou no seu e-mail. Confira também o spam.'

  return (
    <Tela
      titulo="Confirme seu e-mail"
      legenda={legenda}
      rodape={
        <>
          <Botao
            titulo="Confirmar e-mail"
            aoTocar={() => void enviar()}
            ocupado={confirmacao.isPending}
          />
          <Botao
            titulo={reenvio.isSuccess ? 'Código reenviado' : 'Reenviar código'}
            variante="suave"
            aoTocar={() => reenvio.mutate()}
            ocupado={reenvio.isPending}
            desabilitado={confirmacao.isPending || reenvio.isSuccess}
          />
          <Botao titulo="Agora não" variante="texto" aoTocar={segue} />
        </>
      }
    >
      <Stack.Screen options={{ headerBackVisible: !doCadastro, gestureEnabled: !doCadastro }} />
      {erroGeral ? <Aviso mensagem={mensagemDoErro(erroGeral)} /> : null}
      {reenvio.isError ? <Aviso mensagem={mensagemDoErro(reenvio.error)} /> : null}

      <CampoDeTexto
        control={control}
        name="codigo"
        rotulo="Código"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={10}
        placeholder="123456"
        returnKeyType="go"
        onSubmitEditing={() => void enviar()}
      />

      {formState.isSubmitted && !formState.isValid ? (
        <Aviso tom="nota" mensagem="Confira o código acima." />
      ) : null}

      <Aviso
        tom="nota"
        mensagem="Assim a gente sabe que o e-mail é seu e consegue te ajudar se você esquecer a senha. Dá para fazer depois, pela aba Casa."
      />
    </Tela>
  )
}
