import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { criarCriancaSchema, type CriarCrianca } from '@casa/contracts'
import { router } from 'expo-router'
import { Controller, useForm, type Resolver } from 'react-hook-form'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { CampoDeTexto } from '../../componentes/CampoDeTexto'
import { EscolhaDeChips } from '../../componentes/EscolhaDeChips'
import { OPCOES_DE_COR } from '../../componentes/opcoesDeCor'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Icone } from '../../design-system/componentes/Icone'
import { Tela } from '../../design-system/componentes/Tela'
import { cores, coresDeMorador, espacos, textos } from '../../design-system/tokens'
import { chaveDaCasa } from '../../lib/api/casa'
import { criaCrianca } from '../../lib/api/crianca'
import { mensagemDoErro } from '../../lib/erros'

type Formulario = { apelido: string; cor: string; souResponsavel: boolean }

/**
 * A caixa começa desmarcada (`false`), mas o contrato só aceita `true`: a
 * entrada do formulário é mais larga que a do schema de propósito. O cast
 * alinha os tipos, como em `FormularioDeTarefa`; quem barra o `false` é o
 * próprio zod, com a mensagem embaixo da caixa.
 */
const resolverDaCrianca = zodResolver(criarCriancaSchema) as unknown as Resolver<
  Formulario,
  unknown,
  CriarCrianca
>

/**
 * Cadastrar uma criança na casa (ADR-0019): sem e-mail e sem senha. Pela LGPD
 * (ADR-0023), pede a confirmação de quem é responsável pela criança — o
 * servidor também recusa o cadastro sem ela.
 *
 * Tela própria, e não formulário aberto no meio da aba Casa: lá o teclado
 * cobria o campo. A `Tela` resolve o teclado num lugar só.
 *
 * Ao terminar, segue direto para ligar o aparelho dela — é o próximo passo de
 * quase todo cadastro, e quem não quer agora toca em Pronto.
 */
export default function NovaCrianca() {
  const cache = useQueryClient()
  const { control, handleSubmit } = useForm<Formulario, unknown, CriarCrianca>({
    resolver: resolverDaCrianca,
    defaultValues: { apelido: '', cor: coresDeMorador[1], souResponsavel: false },
    mode: 'onSubmit',
  })

  const cadastro = useMutation({
    mutationFn: criaCrianca,
    onSuccess: async (crianca) => {
      await cache.invalidateQueries({ queryKey: chaveDaCasa })
      router.replace(`/casa/aparelho/${crianca.id}`)
    },
  })

  const enviar = handleSubmit((dados) => cadastro.mutate(dados))

  return (
    <Tela
      titulo="Quem é a criança?"
      legenda="Ela entra com um código que você gera, sem e-mail e sem senha."
      rodape={
        <View style={estilos.rodape}>
          <Botao titulo="Adicionar criança" aoTocar={() => void enviar()} ocupado={cadastro.isPending} />
          <Botao
            titulo="Cancelar"
            variante="texto"
            aoTocar={() => router.back()}
            desabilitado={cadastro.isPending}
          />
        </View>
      }
    >
      {cadastro.isError ? <Aviso mensagem={mensagemDoErro(cadastro.error)} /> : null}
      <CampoDeTexto
        control={control}
        name="apelido"
        rotulo="Como a criança é chamada"
        autoCapitalize="words"
        maxLength={32}
        placeholder="Lia"
        returnKeyType="done"
      />
      <EscolhaDeChips control={control} name="cor" rotulo="Cor" opcoes={OPCOES_DE_COR} />
      <Text style={estilos.nota}>
        O Nosso Canto guarda só o apelido, a cor, as tarefas e os pontos da criança. Você pode remover a
        criança e esses dados quando quiser.
      </Text>
      <Controller
        control={control}
        name="souResponsavel"
        render={({ field, fieldState }) => (
          <View style={estilos.autorizacao}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: field.value }}
              onPress={() => field.onChange(!field.value)}
              style={estilos.linhaDaCaixa}
            >
              <Icone
                nome={field.value ? 'checkbox' : 'square-outline'}
                tamanho={24}
                cor={field.value ? 'moss' : 'cinza'}
              />
              <Text style={estilos.textoDaCaixa}>
                Sou pai, mãe ou responsável legal e autorizo o cadastro
              </Text>
            </Pressable>
            {fieldState.error?.message ? (
              <Text style={estilos.erro}>{fieldState.error.message}</Text>
            ) : null}
          </View>
        )}
      />
    </Tela>
  )
}

const estilos = StyleSheet.create({
  rodape: { gap: espacos.xs },
  nota: { ...textos.legenda, color: cores.cinza },
  autorizacao: { gap: espacos.xs },
  linhaDaCaixa: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm, minHeight: 44 },
  textoDaCaixa: { ...textos.corpo, color: cores.tinta, flex: 1 },
  erro: { ...textos.legenda, color: cores.coral },
})
