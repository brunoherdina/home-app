import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  MINIMO_DA_SENHA,
  registroComConfirmacaoSchema,
  type RegistroComConfirmacao,
} from '@casa/contracts'
import { router } from 'expo-router'
import { useForm, type Resolver } from 'react-hook-form'
import { AceiteDosTermos } from '../componentes/AceiteDosTermos'
import { CampoDeTexto } from '../componentes/CampoDeTexto'
import { EscolhaDeChips } from '../componentes/EscolhaDeChips'
import { OPCOES_DE_COR } from '../componentes/opcoesDeCor'
import { Aviso } from '../design-system/componentes/Aviso'
import { Botao } from '../design-system/componentes/Botao'
import { Tela } from '../design-system/componentes/Tela'
import { coresDeMorador } from '../design-system/tokens'
import { chaveDaSessao, registra } from '../lib/api/auth'
import { chaveDaCasa } from '../lib/api/casa'
import { ErroDaApi } from '../lib/api/cliente'
import { mensagemDoErro } from '../lib/erros'

type Formulario = {
  apelido: string
  cor: string
  email: string
  senha: string
  confirmacao: string
  aceitaTermos: boolean
}

/**
 * A caixa do aceite começa desmarcada (`false`), mas o contrato só aceita
 * `true`: a entrada do formulário é mais larga que a do schema de propósito.
 * O cast alinha os tipos, como em `casa/nova-crianca.tsx`; quem barra o
 * `false` é o próprio zod, com a mensagem embaixo da caixa.
 */
const resolverDoCadastro = zodResolver(registroComConfirmacaoSchema) as unknown as Resolver<
  Formulario,
  unknown,
  RegistroComConfirmacao
>

/**
 * Cadastro do criador da Fase 0: apelido, cor, e-mail e senha numa tela só.
 *
 * Um passo por campo daria uma sensação de progresso e custaria quatro toques
 * de navegação dentro de um fluxo cujo critério de aceite é um minuto no total.
 * A cor entra aqui, e não depois, porque `moradores.cor` é `NOT NULL` — adiar a
 * escolha obrigaria o backend a inventar um default (ver contracts/auth.ts).
 *
 * Login com Google fica de fora: não há client id configurado, e um botão que
 * não funciona é pior que um botão ausente.
 */
export default function CriarConta() {
  const cache = useQueryClient()

  const { control, handleSubmit, setError, setFocus, formState } = useForm<
    Formulario,
    unknown,
    RegistroComConfirmacao
  >({
    resolver: resolverDoCadastro,
    defaultValues: {
      apelido: '',
      cor: coresDeMorador[0],
      email: '',
      senha: '',
      confirmacao: '',
      aceitaTermos: false,
    },
    mode: 'onBlur',
  })

  const cadastro = useMutation({
    mutationFn: registra,
    onSuccess: (_resposta, registro) => {
      cache.setQueryData(chaveDaSessao, true)
      // Conta recém-criada nasce sem casa (ADR-0012) — o boot não precisa
      // perguntar ao servidor algo que este fluxo acabou de determinar.
      cache.setQueryData(chaveDaCasa, null)
      // O cadastro já mandou o código de confirmar o e-mail (ADR-0025). A tela
      // de confirmar segue para a casa depois — e quem chegou por um link de
      // convite (story 13b) ainda vai direto entrar na casa de quem convidou.
      router.replace({
        pathname: '/confirmar-email',
        params: { depois: 'cadastro', email: registro.email },
      })
    },
    onError: (erro) => {
      // Conflito de unicidade é erro DAQUELE campo: como faixa no topo, a
      // pessoa relê os quatro campos procurando qual deles ofendeu.
      if (erro instanceof ErroDaApi && erro.codigo === 'EMAIL_EM_USO') {
        setError('email', { message: erro.message })
      }
    },
  })

  // A confirmação e o aceite só existem na tela: a API recebe o registro sem eles.
  const enviar = handleSubmit(
    ({ confirmacao: _confirmacao, aceitaTermos: _aceitaTermos, ...registro }) =>
      cadastro.mutate(registro),
  )

  // O erro de e-mail em uso já está no campo; repeti-lo na faixa seria dizer a
  // mesma coisa duas vezes.
  const erroGeral =
    cadastro.error instanceof ErroDaApi && cadastro.error.codigo === 'EMAIL_EM_USO'
      ? null
      : cadastro.error

  return (
    <Tela
      titulo="Quem é você na casa?"
      legenda="Seu apelido e sua cor são como os outros moradores vão te reconhecer."
      rodape={
        <Botao titulo="Criar conta" aoTocar={() => void enviar()} ocupado={cadastro.isPending} />
      }
    >
      {erroGeral ? <Aviso mensagem={mensagemDoErro(erroGeral)} /> : null}

      <CampoDeTexto
        control={control}
        name="apelido"
        rotulo="Apelido"
        autoCapitalize="words"
        autoComplete="nickname"
        maxLength={32}
        placeholder="Como te chamam em casa"
      />

      <EscolhaDeChips control={control} name="cor" rotulo="Sua cor" opcoes={OPCOES_DE_COR} />

      <CampoDeTexto
        control={control}
        name="email"
        rotulo="E-mail"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        placeholder="voce@exemplo.com"
      />

      <CampoDeTexto
        control={control}
        name="senha"
        rotulo="Senha"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        onSubmitEditing={() => setFocus('confirmacao')}
        // A regra vem do schema compartilhado; a dica só a antecipa, para a
        // pessoa não descobrir o mínimo errando.
        dica={`Pelo menos ${MINIMO_DA_SENHA} caracteres. Uma frase que você lembre serve.`}
      />

      <CampoDeTexto
        control={control}
        name="confirmacao"
        rotulo="Confirmar senha"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={() => void enviar()}
      />

      <AceiteDosTermos control={control} name="aceitaTermos" />

      {formState.isSubmitted && !formState.isValid ? (
        <Aviso mensagem="Confira os campos marcados acima." />
      ) : null}
    </Tela>
  )
}
