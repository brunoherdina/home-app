import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  MINIMO_DA_SENHA,
  redefinicaoComConfirmacaoSchema,
  type RedefinicaoComConfirmacao,
} from '@casa/contracts'
import { router, useLocalSearchParams } from 'expo-router'
import { useForm } from 'react-hook-form'
import { CampoDeTexto } from '../componentes/CampoDeTexto'
import { Aviso } from '../design-system/componentes/Aviso'
import { Botao } from '../design-system/componentes/Botao'
import { Tela } from '../design-system/componentes/Tela'
import { chaveDaSessao, pedeCodigoDeRecuperacao, redefineSenha } from '../lib/api/auth'
import { ErroDaApi } from '../lib/api/cliente'
import { mensagemDoErro } from '../lib/erros'

type Formulario = { email: string; codigo: string; novaSenha: string; confirmacao: string }

/**
 * Esqueci a senha, parte 2: o código que chegou por e-mail e a senha nova.
 *
 * Deu certo → a pessoa já sai logada (o servidor devolve um par novo e derruba
 * as outras sessões da conta) e volta ao boot, que decide a rota como no login.
 */
export default function RedefinirSenha() {
  const cache = useQueryClient()
  const { email } = useLocalSearchParams<{ email?: string }>()
  const emailDaConta = typeof email === 'string' ? email : ''

  const { control, handleSubmit, setError, setFocus, formState } = useForm<
    Formulario,
    unknown,
    RedefinicaoComConfirmacao
  >({
    resolver: zodResolver(redefinicaoComConfirmacaoSchema),
    defaultValues: { email: emailDaConta, codigo: '', novaSenha: '', confirmacao: '' },
    mode: 'onBlur',
  })

  const redefinicao = useMutation({
    mutationFn: redefineSenha,
    onSuccess: () => {
      cache.setQueryData(chaveDaSessao, true)
      router.replace('/')
    },
    onError: (erro) => {
      // Código errado, vencido ou já usado é erro DO CAMPO do código.
      if (erro instanceof ErroDaApi && erro.codigo === 'CODIGO_INVALIDO') {
        setError('codigo', { message: erro.message })
      }
    },
  })

  const reenvio = useMutation({ mutationFn: pedeCodigoDeRecuperacao })

  const enviar = handleSubmit(({ confirmacao: _confirmacao, ...dados }) =>
    redefinicao.mutate(dados),
  )

  const erroGeral =
    redefinicao.error instanceof ErroDaApi && redefinicao.error.codigo === 'CODIGO_INVALIDO'
      ? null
      : redefinicao.error

  return (
    <Tela
      titulo="Crie uma senha nova"
      legenda={
        emailDaConta
          ? `Se ${emailDaConta} tem conta no Nosso Canto, o código chegou lá. Confira também o spam.`
          : 'Digite o código que chegou no seu e-mail.'
      }
      rodape={
        <>
          <Botao
            titulo="Salvar senha nova"
            aoTocar={() => void enviar()}
            ocupado={redefinicao.isPending}
          />
          <Botao
            titulo={reenvio.isSuccess ? 'Código reenviado' : 'Reenviar código'}
            variante="texto"
            aoTocar={() => reenvio.mutate({ email: emailDaConta })}
            ocupado={reenvio.isPending}
            desabilitado={!emailDaConta || redefinicao.isPending || reenvio.isSuccess}
          />
        </>
      }
    >
      {erroGeral ? <Aviso mensagem={mensagemDoErro(erroGeral)} /> : null}
      {reenvio.isError ? <Aviso mensagem={mensagemDoErro(reenvio.error)} /> : null}

      {emailDaConta ? null : (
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
        />
      )}

      <CampoDeTexto
        control={control}
        name="codigo"
        rotulo="Código"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={10}
        placeholder="123456"
        returnKeyType="next"
        onSubmitEditing={() => setFocus('novaSenha')}
      />

      <CampoDeTexto
        control={control}
        name="novaSenha"
        rotulo="Senha nova"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        onSubmitEditing={() => setFocus('confirmacao')}
        dica={`Pelo menos ${MINIMO_DA_SENHA} caracteres.`}
      />

      <CampoDeTexto
        control={control}
        name="confirmacao"
        rotulo="Confirmar senha nova"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={() => void enviar()}
      />

      {formState.isSubmitted && !formState.isValid ? (
        <Aviso tom="nota" mensagem="Confira os campos marcados acima." />
      ) : null}
    </Tela>
  )
}
