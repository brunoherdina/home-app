import { zodResolver } from '@hookform/resolvers/zod'
import {
  criarListaDeCompraSchema,
  type ListaDeCompraValidada,
  type Tarefa,
} from '@casa/contracts'
import type { ReactNode } from 'react'
import { Controller, useForm, type Resolver } from 'react-hook-form'
import { StyleSheet, Text } from 'react-native'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Chips, type Opcao } from '../../design-system/componentes/Chips'
import { Tela } from '../../design-system/componentes/Tela'
import { cores, textos } from '../../design-system/tokens'
import { CampoDeTexto } from '../CampoDeTexto'

/** Os dois campos, sempre presentes: editar é mandar o formulário inteiro. */
export type FormularioDaLista = { nome: string; tarefaId: string | null }

export const LISTA_EM_BRANCO: FormularioDaLista = { nome: '', tarefaId: null }

/** "Nenhuma" é a opção sem tarefa; Chips só trabalha com texto. */
const SEM_TAREFA = ''

// Mesmo motivo do cast do FormularioDeTarefa: a entrada do schema tem
// `tarefaId` opcional, o formulário manda sempre os dois.
const resolverDaLista = zodResolver(criarListaDeCompraSchema) as unknown as Resolver<
  FormularioDaLista,
  unknown,
  ListaDeCompraValidada
>

type Props = {
  titulo: string
  valoresIniciais: FormularioDaLista
  tarefas: readonly Tarefa[]
  rotuloDoEnvio: string
  aoEnviar: (dados: ListaDeCompraValidada) => void
  enviando: boolean
  erro?: string
  rodapeExtra?: ReactNode
}

/**
 * Criar e editar uma lista de compras (ADR-0021): o lugar e, se quiser, a
 * tarefa que ela atende ("Fazer o mercado"). O resolver é o mesmo schema que
 * a API valida.
 */
export function FormularioDeLista({
  titulo,
  valoresIniciais,
  tarefas,
  rotuloDoEnvio,
  aoEnviar,
  enviando,
  erro,
  rodapeExtra,
}: Props) {
  const { control, handleSubmit } = useForm<FormularioDaLista, unknown, ListaDeCompraValidada>({
    resolver: resolverDaLista,
    defaultValues: valoresIniciais,
    mode: 'onBlur',
  })
  const enviar = handleSubmit(aoEnviar)

  const opcoesDeTarefa: readonly Opcao<string>[] = [
    { valor: SEM_TAREFA, rotulo: 'Nenhuma' },
    ...tarefas.map((tarefa) => ({ valor: tarefa.id, rotulo: tarefa.titulo })),
  ]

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
        name="nome"
        rotulo="Onde comprar"
        autoCapitalize="sentences"
        maxLength={30}
        placeholder="Mercado"
      />

      {tarefas.length > 0 ? (
        <Controller
          control={control}
          name="tarefaId"
          render={({ field, fieldState }) => (
            <Chips
              rotulo="Faz parte de uma tarefa?"
              opcoes={opcoesDeTarefa}
              valor={field.value ?? SEM_TAREFA}
              aoEscolher={(valor) => field.onChange(valor === SEM_TAREFA ? null : valor)}
              erro={fieldState.error?.message}
            />
          )}
        />
      ) : null}
      <Text style={estilos.explicacao}>
        Com uma tarefa ligada, quando tudo da lista for comprado o app oferece concluir a tarefa.
      </Text>
    </Tela>
  )
}

const estilos = StyleSheet.create({
  explicacao: { ...textos.legenda, color: cores.cinza },
})
