import { zodResolver } from '@hookform/resolvers/zod'
import {
  BONUS_DA_TAREFA_DETESTADA,
  PESO_MAXIMO,
  criarTarefaSchema,
  type CriarTarefa,
  type ModoDeTarefa,
  type MoradorPublico,
  type PesoDeTarefa,
  type RecorrenciaDeTarefa,
} from '@casa/contracts'
import type { ReactNode } from 'react'
import { Controller, useForm, type Resolver } from 'react-hook-form'
import { StyleSheet, Switch, Text, View } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Chips, type Opcao } from '../../design-system/componentes/Chips'
import { Estrelas } from '../../design-system/componentes/Estrelas'
import { Tela } from '../../design-system/componentes/Tela'
import { cores, espacos, textos, type Cor } from '../../design-system/tokens'
import { CampoDeTexto } from '../CampoDeTexto'
import { CampoDaObrigatoria, type ValorDaObrigatoria } from './CampoDaObrigatoria'
import { CampoDePrazo } from './CampoDePrazo'
import { EscolhaDeDias } from './EscolhaDeDias'
import { camposDaFrequencia, diasSemObrigatoria, frequenciaDe, type Frequencia } from './frequencia'
import { EXPLICACAO_DO_MODO, NOMES_DE_MODO, estrelasPorExtenso, pontosPorExtenso } from './rotulos'

/** Todos os campos, sempre presentes — editar é mandar o formulário inteiro. */
export type FormularioDaTarefa = {
  titulo: string
  peso: PesoDeTarefa
  modo: ModoDeTarefa
  responsavelId: string | null
  bonusDetestada: boolean
  recorrencia: RecorrenciaDeTarefa
  /** ISO; só em tarefa única. */
  prazo: string | null
  /** Os dias em que a tarefa acontece; `null` é todo dia (ADR-0041). */
  diasDaSemana: number[] | null
  /** Obrigatória da criança, com período (ADR-0030). */
  obrigatoria: boolean
  inicio: string | null
  fim: string | null
}

/** Os defaults do contrato (e do template): aberta, 2 estrelas, sem dono, sem bônus. */
export const TAREFA_EM_BRANCO: FormularioDaTarefa = {
  titulo: '',
  peso: 2,
  modo: 'aberta',
  responsavelId: null,
  bonusDetestada: false,
  recorrencia: 'recorrente',
  prazo: null,
  obrigatoria: false,
  diasDaSemana: null,
  inicio: null,
  fim: null,
}

const FREQUENCIAS: readonly Opcao<Frequencia>[] = [
  { valor: 'todo_dia', rotulo: 'Todo dia' },
  { valor: 'dias', rotulo: 'Alguns dias' },
  { valor: 'unica', rotulo: 'Uma vez só' },
]

const EXPLICACAO_DA_FREQUENCIA: Record<Frequencia, string> = {
  todo_dia: 'Volta para a lista no dia seguinte, como a louça.',
  dias: 'Entra na lista só nos dias escolhidos, como o banheiro no sábado.',
  unica: 'Sai da lista quando alguém fizer, como buscar o celular no conserto.',
}

const MODOS: readonly ModoDeTarefa[] = ['aberta', 'rodizio', 'fixo']

/** "3 estrelas, vale 3 pontos": cada estrela é um ponto (ADR-0027). */
function descreveEsforco(estrelas: number): string {
  return `${estrelasPorExtenso(estrelas)}, vale ${pontosPorExtenso(estrelas)}`
}

const OPCOES_DE_MODO: readonly Opcao<ModoDeTarefa>[] = MODOS.map((modo) => ({
  valor: modo,
  rotulo: NOMES_DE_MODO[modo],
}))

/**
 * O schema tem defaults, então a ENTRADA dele tem os cinco campos opcionais —
 * e o formulário sempre manda os cinco. Um resolver que aceita a entrada mais
 * larga aceita a mais estreita; o cast só diz isso ao TypeScript, que compara
 * os dois tipos de `Resolver` como invariantes.
 */
const resolverDaTarefa = zodResolver(criarTarefaSchema) as unknown as Resolver<
  FormularioDaTarefa,
  unknown,
  CriarTarefa
>

type Props = {
  titulo: string
  valoresIniciais: FormularioDaTarefa
  moradores: readonly MoradorPublico[]
  euId: string
  rotuloDoEnvio: string
  aoEnviar: (dados: CriarTarefa) => void
  enviando: boolean
  erro?: string
  /** Ações a mais no rodapé — apagar, na edição. */
  rodapeExtra?: ReactNode
  /**
   * Depois dos campos, fora do formulário: o que é só de quem está olhando,
   * como a marca de curto/detesto (ADR-0035), que grava sozinha e não vai no
   * "Salvar".
   */
  fimExtra?: ReactNode
  /**
   * Todos os adultos marcaram "Detesto" nesta tarefa (ADR-0036): o bônus já
   * vale sem a marca manual. Só na edição; o servidor calcula.
   */
  bonusAutomatico?: boolean
  /**
   * Quanto o bônus vale na casa agora (ADR-0038), ou 0 se a casa o desligou.
   * Sem o valor, o +2 padrão.
   */
  valorDoBonus?: number | undefined
}

/**
 * A tela de tarefa (story 11), igual para criar e editar.
 *
 * O resolver é `criarTarefaSchema` — o MESMO que a API roda (ADR-0009). As
 * duas regras cruzadas dele (aberta sem dono, bônus só em rodízio) aparecem
 * no campo certo se forem violadas; o formulário faz o possível para que não
 * sejam: trocar o modo arruma os campos que dependem dele, e o bônus só é
 * oferecido em Rodízio — marcar detestada fora dele não existe como opção.
 *
 * Quem é responsável é uma lista dos moradores da casa, e isso é conforto,
 * não autoridade: responsável de outra casa é recusado pela policy (0006).
 */
export function FormularioDeTarefa({
  titulo,
  valoresIniciais,
  moradores,
  euId,
  rotuloDoEnvio,
  aoEnviar,
  enviando,
  erro,
  rodapeExtra,
  fimExtra,
  bonusAutomatico = false,
  valorDoBonus = BONUS_DA_TAREFA_DETESTADA,
}: Props) {
  const { handleSubmit, setValue, getValues, watch, formState, control } = useForm<
    FormularioDaTarefa,
    unknown,
    CriarTarefa
  >({
    resolver: resolverDaTarefa,
    defaultValues: valoresIniciais,
    mode: 'onBlur',
  })

  const modo = watch('modo')
  const recorrencia = watch('recorrencia')
  const responsavelId = watch('responsavelId')
  const obrigatoria: ValorDaObrigatoria = {
    obrigatoria: watch('obrigatoria'),
    diasDaSemana: watch('diasDaSemana'),
    inicio: watch('inicio'),
    fim: watch('fim'),
  }
  const frequencia = frequenciaDe({ recorrencia, ...obrigatoria })
  const enviar = handleSubmit(aoEnviar)

  // Criança fica com tarefa Fixa e pega Aberta, mas não entra na fila do
  // rodízio (ADR-0019): no Rodízio a escolha é só entre adultos.
  const criancas = new Set(
    moradores.filter((morador) => morador.papel === 'crianca').map((morador) => morador.id),
  )
  // Obrigatória é a tarefa Fixa que repete e fica com uma criança (ADR-0030).
  const crianca =
    modo === 'fixo' && recorrencia === 'recorrente' && responsavelId !== null && criancas.has(responsavelId)
      ? moradores.find((morador) => morador.id === responsavelId)
      : undefined

  /** Desliga a obrigatória quando a tarefa deixa de poder ser uma; os dias dela ficam. */
  function soltaObrigatoria(validar: { shouldValidate: boolean }) {
    if (!getValues('obrigatoria')) return
    setValue('obrigatoria', false, validar)
    setValue('diasDaSemana', diasSemObrigatoria(getValues('diasDaSemana')), validar)
    setValue('inicio', null, validar)
    setValue('fim', null, validar)
  }

  function mudaObrigatoria(novo: ValorDaObrigatoria) {
    const validar = { shouldValidate: formState.isSubmitted }
    setValue('obrigatoria', novo.obrigatoria, validar)
    setValue('diasDaSemana', novo.diasDaSemana, validar)
    setValue('inicio', novo.inicio, validar)
    setValue('fim', novo.fim, validar)
  }

  /** Trocar de responsável para um adulto solta a obrigatória: ela é de criança. */
  function trocaResponsavel(novo: string) {
    const validar = { shouldValidate: formState.isSubmitted }
    setValue('responsavelId', novo, validar)
    if (!criancas.has(novo)) soltaObrigatoria(validar)
  }

  const opcoesDeResponsavel: readonly Opcao<string>[] = moradores
    .filter((morador) => modo !== 'rodizio' || !criancas.has(morador.id))
    .map((morador) => ({
      valor: morador.id,
      rotulo: morador.id === euId ? `${morador.apelido} (você)` : morador.apelido,
      amostra: cores[morador.cor as Cor] ?? cores.cinza,
      // Só o Fixo lista crianças; o selo diz quem é quem sem depender do nome.
      selo: criancas.has(morador.id) ? 'criança' : undefined,
    }))

  /**
   * Trocar o modo leva junto o que só faz sentido nele: Aberta solta o dono,
   * sair de Rodízio desliga o bônus, e entrar em Rodízio/Fixo sem ninguém
   * começa por quem está criando — a escolha mais provável, e um toque para
   * mudar.
   */
  function trocaModo(novo: ModoDeTarefa) {
    const validar = { shouldValidate: formState.isSubmitted }
    setValue('modo', novo, validar)
    if (novo === 'aberta') setValue('responsavelId', null, validar)
    else {
      const atual = getValues('responsavelId')
      if (atual === null || (novo === 'rodizio' && criancas.has(atual))) {
        setValue('responsavelId', euId, validar)
      }
    }
    if (novo !== 'rodizio') setValue('bonusDetestada', false, validar)
    if (novo !== 'fixo') soltaObrigatoria(validar)
  }

  /**
   * Voltar a repetir solta o prazo, que só existe em tarefa única; e a única
   * não tem dias nem é obrigatória.
   */
  function trocaFrequencia(nova: Frequencia) {
    if (nova === frequencia) return
    const validar = { shouldValidate: formState.isSubmitted }
    if (nova === 'unica') soltaObrigatoria(validar)
    else setValue('prazo', null, validar)
    const campos = camposDaFrequencia(nova, getValues('obrigatoria'))
    setValue('recorrencia', campos.recorrencia, validar)
    setValue('diasDaSemana', campos.diasDaSemana, validar)
  }

  return (
    <Tela
      titulo={titulo}
      rodape={
        <>
          <Botao titulo={rotuloDoEnvio} aoTocar={() => void enviar()} ocupado={enviando} />
          {rodapeExtra}
        </>
      }
    >
      {erro ? <Aviso mensagem={erro} /> : null}

      <CampoDeTexto
        control={control}
        name="titulo"
        rotulo="Tarefa"
        autoCapitalize="sentences"
        maxLength={64}
        placeholder="Lavar a louça"
      />

      <View style={estilos.grupo}>
        <Chips rotulo="Quando" opcoes={FREQUENCIAS} valor={frequencia} aoEscolher={trocaFrequencia} />
        <Text style={estilos.explicacao}>{EXPLICACAO_DA_FREQUENCIA[frequencia]}</Text>
        {/* Na obrigatória os dias se escolhem junto do combinado, mais abaixo. */}
        {frequencia === 'dias' && !obrigatoria.obrigatoria ? (
          <>
            <EscolhaDeDias
              dias={obrigatoria.diasDaSemana ?? []}
              aoMudar={(dias) => setValue('diasDaSemana', dias, { shouldValidate: formState.isSubmitted })}
            />
            {formState.errors.diasDaSemana ? (
              <Text style={estilos.erro}>{formState.errors.diasDaSemana.message}</Text>
            ) : null}
          </>
        ) : null}
      </View>

      {recorrencia === 'unica' ? (
        <Controller
          control={control}
          name="prazo"
          render={({ field, fieldState }) => (
            <CampoDePrazo valor={field.value} aoMudar={field.onChange} erro={fieldState.error?.message} />
          )}
        />
      ) : null}

      <Controller
        control={control}
        name="peso"
        render={({ field, fieldState }) => (
          <Estrelas
            rotulo="Esforço"
            maximo={PESO_MAXIMO}
            descreve={descreveEsforco}
            valor={field.value}
            aoEscolher={field.onChange}
            erro={fieldState.error?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="modo"
        render={({ field, fieldState }) => (
          <View style={estilos.grupo}>
            <Chips
              rotulo="Como dividir"
              opcoes={OPCOES_DE_MODO}
              valor={field.value}
              aoEscolher={trocaModo}
              erro={fieldState.error?.message}
            />
            <Text style={estilos.explicacao}>{EXPLICACAO_DO_MODO[field.value]}</Text>
          </View>
        )}
      />

      {modo !== 'aberta' ? (
        <Controller
          control={control}
          name="responsavelId"
          render={({ field, fieldState }) => (
            <Chips
              rotulo={modo === 'rodizio' ? 'De quem é a vez agora' : 'Com quem fica'}
              opcoes={opcoesDeResponsavel}
              valor={field.value ?? undefined}
              aoEscolher={trocaResponsavel}
              erro={fieldState.error?.message}
            />
          )}
        />
      ) : null}

      {crianca ? (
        <CampoDaObrigatoria
          valor={obrigatoria}
          aoMudar={mudaObrigatoria}
          apelido={crianca.apelido}
          erro={
            formState.errors.obrigatoria?.message ??
            formState.errors.diasDaSemana?.message ??
            formState.errors.fim?.message
          }
        />
      ) : null}

      {modo === 'rodizio' ? (
        <Controller
          control={control}
          name="bonusDetestada"
          render={({ field, fieldState }) => (
            <View style={estilos.grupo}>
              <View style={estilos.linhaDoBonus}>
                <Text style={estilos.rotuloDoBonus}>Todo mundo detesta esta tarefa</Text>
                <Switch
                  accessibilityLabel="Todo mundo detesta esta tarefa"
                  value={field.value}
                  onValueChange={field.onChange}
                  trackColor={{ true: cores.amber, false: cores.cinza }}
                  thumbColor={cores.papel}
                />
              </View>
              {valorDoBonus > 0 ? (
                <Text style={estilos.explicacao}>
                  Quem fizer ganha +{pontosPorExtenso(valorDoBonus)} de bônus. Só existe no rodízio, para a
                  tarefa ruim girar entre todos.
                </Text>
              ) : (
                <Text style={estilos.explicacao}>
                  O bônus está desligado nos ajustes da casa, então esta marca não dá pontos agora. Ela fica
                  guardada para quando ligarem de novo.
                </Text>
              )}
              {bonusAutomatico && valorDoBonus > 0 ? (
                <Text style={estilos.explicacao}>
                  Todos os adultos da casa deixam ver o que marcam e marcaram que detestam esta tarefa, então o
                  bônus já vale mesmo com isto desligado.
                </Text>
              ) : null}
              {fieldState.error ? <Text style={estilos.erro}>{fieldState.error.message}</Text> : null}
            </View>
          )}
        />
      ) : null}

      {fimExtra}
    </Tela>
  )
}

const estilos = StyleSheet.create({
  grupo: { gap: espacos.xs },
  explicacao: { ...textos.legenda, color: cores.cinza },
  linhaDoBonus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rotuloDoBonus: { ...textos.corpo, color: cores.tinta, flexShrink: 1 },
  erro: { ...textos.legenda, color: cores.coral },
})
