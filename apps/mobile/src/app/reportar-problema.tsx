import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { MAXIMO_DO_RELATO, relatoDeProblemaSchema, type RelatoDeProblema } from '@casa/contracts'
import { router } from 'expo-router'
import { useForm } from 'react-hook-form'
import { CampoDeTexto } from '../componentes/CampoDeTexto'
import { Aviso } from '../design-system/componentes/Aviso'
import { Botao } from '../design-system/componentes/Botao'
import { Tela } from '../design-system/componentes/Tela'
import { relataProblema } from '../lib/api/problemas'
import { mensagemDoErro } from '../lib/erros'

type Formulario = { texto: string }

/**
 * "Reportar um problema", aberto pelas Configurações. É o canal de denúncia
 * que o Google Play pede dentro do app: conteúdo impróprio na casa, um erro,
 * uma dúvida sobre os dados. O relato vai para o contato do Nosso Canto, com
 * a identificação de quem mandou, e a tela só diz "enviado" quando saiu.
 */
export default function ReportarProblema() {
  const { control, handleSubmit } = useForm<Formulario, unknown, RelatoDeProblema>({
    resolver: zodResolver(relatoDeProblemaSchema),
    defaultValues: { texto: '' },
    mode: 'onBlur',
  })

  const relato = useMutation({ mutationFn: relataProblema })
  const enviar = handleSubmit((dados) => relato.mutate(dados))

  if (relato.isSuccess) {
    return (
      <Tela
        titulo="Relato enviado"
        legenda="Obrigado por avisar. A gente lê cada relato."
        rodape={<Botao titulo="Voltar" aoTocar={() => router.back()} />}
      >
        {null}
      </Tela>
    )
  }

  return (
    <Tela
      titulo="Reportar um problema"
      legenda="Conte o que aconteceu: um conteúdo impróprio na casa, algo que não funciona ou uma dúvida sobre os seus dados."
      rodape={<Botao titulo="Enviar" aoTocar={() => void enviar()} ocupado={relato.isPending} />}
    >
      {relato.isError ? <Aviso mensagem={mensagemDoErro(relato.error)} /> : null}

      <CampoDeTexto
        control={control}
        name="texto"
        rotulo="O que aconteceu"
        multiline
        maxLength={MAXIMO_DO_RELATO}
        placeholder="Por exemplo: uma tarefa com uma palavra ofensiva"
        dica="Não precisa colocar senha nem dados de outras pessoas."
      />
    </Tela>
  )
}
