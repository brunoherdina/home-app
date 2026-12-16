import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { TAMANHO_DO_CODIGO, parearAparelhoSchema, type ParearAparelho } from '@casa/contracts'
import { router } from 'expo-router'
import { useForm } from 'react-hook-form'
import { CampoDeTexto } from '../componentes/CampoDeTexto'
import { Aviso } from '../design-system/componentes/Aviso'
import { Botao } from '../design-system/componentes/Botao'
import { Tela } from '../design-system/componentes/Tela'
import { chaveDaSessao, pareia } from '../lib/api/auth'
import { mensagemDoErro } from '../lib/erros'

type Formulario = { codigo: string }

/**
 * A entrada da criança: sem e-mail e sem senha. Um adulto da casa toca em
 * "Ligar aparelho" na aba Casa, e o código que aparece lá liga ESTE aparelho à
 * conta da criança (ADR-0019). O código vale uma vez e por pouco tempo.
 */
export default function EntrarCrianca() {
  const cache = useQueryClient()

  const { control, handleSubmit } = useForm<Formulario, unknown, ParearAparelho>({
    resolver: zodResolver(parearAparelhoSchema),
    defaultValues: { codigo: '' },
    mode: 'onSubmit',
  })

  const pareamento = useMutation({
    mutationFn: pareia,
    onSuccess: () => {
      cache.setQueryData(chaveDaSessao, true)
      // Volta ao boot, como o login: a decisão de rota fica num lugar só.
      router.replace('/')
    },
  })

  const enviar = handleSubmit((dados) => pareamento.mutate(dados))

  return (
    <Tela
      titulo="Oi!"
      legenda="Peça para um adulto da casa abrir a aba Casa e tocar em Ligar aparelho. Depois é só digitar o código que aparecer."
      rodape={<Botao titulo="Entrar" aoTocar={() => void enviar()} ocupado={pareamento.isPending} />}
    >
      {pareamento.isError ? <Aviso mensagem={mensagemDoErro(pareamento.error)} /> : null}

      <CampoDeTexto
        control={control}
        name="codigo"
        rotulo="Código do adulto"
        placeholder="A1B2C3"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={TAMANHO_DO_CODIGO + 4}
        returnKeyType="go"
        onSubmitEditing={() => void enviar()}
      />

      <Aviso tom="nota" mensagem="O código vale por 15 minutos. Se não funcionar, peça outro." />
    </Tela>
  )
}
