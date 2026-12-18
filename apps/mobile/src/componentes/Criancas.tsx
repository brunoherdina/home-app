import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { criarCriancaSchema, type CriarCrianca, type MoradorPublico } from '@casa/contracts'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Controller, useForm, type Resolver } from 'react-hook-form'
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'
import { Aviso } from '../design-system/componentes/Aviso'
import { Botao } from '../design-system/componentes/Botao'
import { Icone } from '../design-system/componentes/Icone'
import { cores, coresDeMorador, espacos, pesos, raios, textos, sombras } from '../design-system/tokens'
import { chaveDaCasa } from '../lib/api/casa'
import { criaCrianca, desligaAparelhos, geraPareamento, removeCrianca } from '../lib/api/crianca'
import { mensagemDoErro } from '../lib/erros'
import { CampoDeTexto } from './CampoDeTexto'
import { EscolhaDeChips } from './EscolhaDeChips'
import { horaDoPareamento } from './horaDoPareamento'
import { OPCOES_DE_COR } from './opcoesDeCor'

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
 * O que o ADULTO faz pelas crianças da casa, na aba Casa (ADR-0019):
 * cadastrar uma criança (sem e-mail e sem senha), ligar o aparelho dela com um
 * código de 15 minutos e, se o aparelho se perder, desligar todos de uma vez.
 * Pela LGPD (ADR-0023), o cadastro pede a confirmação de quem é responsável
 * pela criança, e o adulto pode remover a criança e os dados dela.
 *
 * A tela só aparece para adulto, mas quem garante é o servidor: a criança que
 * chamasse estas rotas levaria 403.
 */
export function Criancas({ criancas }: { criancas: readonly MoradorPublico[] }) {
  const [adicionando, setAdicionando] = useState(false)

  return (
    <View style={estilos.grupo}>
      {criancas.length === 0 && !adicionando ? (
        <Text style={estilos.nota}>
          Criança mora na casa, tem tarefas e ganha pontos. O que ela marca como feito espera um
          adulto confirmar.
        </Text>
      ) : null}

      {criancas.map((crianca) => (
        <AparelhoDaCrianca key={crianca.id} crianca={crianca} />
      ))}

      {adicionando ? (
        <NovaCrianca aoTerminar={() => setAdicionando(false)} />
      ) : (
        <Botao titulo="Adicionar criança" variante="texto" aoTocar={() => setAdicionando(true)} />
      )}
    </View>
  )
}

function NovaCrianca({ aoTerminar }: { aoTerminar: () => void }) {
  const cache = useQueryClient()
  const { control, handleSubmit } = useForm<Formulario, unknown, CriarCrianca>({
    resolver: resolverDaCrianca,
    defaultValues: { apelido: '', cor: coresDeMorador[1], souResponsavel: false },
    mode: 'onSubmit',
  })

  const cadastro = useMutation({
    mutationFn: criaCrianca,
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: chaveDaCasa })
      aoTerminar()
    },
  })

  const enviar = handleSubmit((dados) => cadastro.mutate(dados))

  return (
    <View style={estilos.cartao}>
      {cadastro.isError ? <Aviso mensagem={mensagemDoErro(cadastro.error)} /> : null}
      <CampoDeTexto
        control={control}
        name="apelido"
        rotulo="Como a criança é chamada"
        autoCapitalize="words"
        maxLength={32}
        placeholder="Lia"
      />
      <EscolhaDeChips control={control} name="cor" rotulo="Cor" opcoes={OPCOES_DE_COR} />
      <Text style={estilos.nota}>
        O Casa guarda só o apelido, a cor, as tarefas e os pontos da criança. Você pode remover a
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
      <Botao titulo="Adicionar" aoTocar={() => void enviar()} ocupado={cadastro.isPending} />
      <Botao titulo="Cancelar" variante="texto" aoTocar={aoTerminar} desabilitado={cadastro.isPending} />
    </View>
  )
}

function AparelhoDaCrianca({ crianca }: { crianca: MoradorPublico }) {
  const cache = useQueryClient()
  const router = useRouter()
  const pareamento = useMutation({ mutationFn: () => geraPareamento(crianca.id) })
  const desligamento = useMutation({
    mutationFn: () => desligaAparelhos(crianca.id),
    onSuccess: () => pareamento.reset(),
  })
  const remocao = useMutation({
    mutationFn: () => removeCrianca(crianca.id),
    onSuccess: () => cache.invalidateQueries({ queryKey: chaveDaCasa }),
  })

  function confirmaRemocao() {
    Alert.alert(
      `Remover ${crianca.apelido} da casa?`,
      'Apaga a conta dela, os pedidos e as trocas. Os pontos das tarefas que ela fez continuam no total da casa, sem o nome dela. Não dá para desfazer.',
      [
        { text: 'Manter', style: 'cancel' },
        { text: 'Remover', style: 'destructive', onPress: () => remocao.mutate() },
      ],
    )
  }

  function confirmaDesligamento() {
    Alert.alert(
      `Desligar os aparelhos de ${crianca.apelido}?`,
      'Ela sai da conta em todos os aparelhos. Para voltar, gere um código novo.',
      [
        { text: 'Manter', style: 'cancel' },
        { text: 'Desligar', style: 'destructive', onPress: () => desligamento.mutate() },
      ],
    )
  }

  return (
    <View style={estilos.cartao}>
      <Text style={estilos.nome}>{crianca.apelido}</Text>
      {pareamento.data ? (
        <View style={estilos.codigoCaixa}>
          <Text
            style={estilos.codigo}
            accessibilityLabel={`Código ${pareamento.data.codigo.split('').join(' ')}`}
          >
            {pareamento.data.codigo}
          </Text>
          <Text style={estilos.nota}>
            No aparelho de {crianca.apelido}, toque em Sou criança da casa e digite este código.
            Vale até {horaDoPareamento(pareamento.data.expiraEm)}, uma vez só.
          </Text>
        </View>
      ) : null}
      {desligamento.isSuccess && !pareamento.data ? (
        <Aviso tom="nota" mensagem="Aparelhos desligados." />
      ) : null}
      {pareamento.isError ? <Aviso mensagem={mensagemDoErro(pareamento.error)} /> : null}
      {desligamento.isError ? <Aviso mensagem={mensagemDoErro(desligamento.error)} /> : null}
      {remocao.isError ? <Aviso mensagem={mensagemDoErro(remocao.error)} /> : null}
      <Botao
        titulo={`Ver como ${crianca.apelido}`}
        variante="texto"
        icone="eye-outline"
        aoTocar={() => router.push(`/ver-como/${crianca.id}`)}
      />
      <Botao
        titulo={pareamento.data ? 'Gerar outro código' : 'Ligar aparelho'}
        variante="texto"
        aoTocar={() => {
          desligamento.reset()
          pareamento.mutate()
        }}
        ocupado={pareamento.isPending}
      />
      <Botao
        titulo="Desligar aparelhos"
        variante="texto"
        aoTocar={confirmaDesligamento}
        ocupado={desligamento.isPending}
      />
      <Botao
        titulo={`Remover ${crianca.apelido}`}
        variante="texto"
        aoTocar={confirmaRemocao}
        ocupado={remocao.isPending}
      />
    </View>
  )
}

const estilos = StyleSheet.create({
  grupo: { gap: espacos.sm },
  cartao: {
    gap: espacos.xs,
    padding: espacos.md,
    borderRadius: raios.md,
    backgroundColor: cores.superficie,
    ...sombras.cartao,
  },
  nome: { ...textos.corpo, color: cores.tinta, ...pesos.medio },
  codigoCaixa: { alignItems: 'center', gap: espacos.xs, paddingVertical: espacos.sm },
  codigo: { ...textos.titulo, color: cores.moss, letterSpacing: 6 },
  nota: { ...textos.legenda, color: cores.cinza },
  autorizacao: { gap: espacos.xs },
  linhaDaCaixa: { flexDirection: 'row', alignItems: 'center', gap: espacos.sm },
  textoDaCaixa: { ...textos.corpo, color: cores.tinta, flex: 1 },
  erro: { ...textos.legenda, color: cores.coral },
})
