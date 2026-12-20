import { z } from 'zod'
import { uuidSchema } from './comum'

/**
 * Pedido da criança (ADR-0019): o que ela fez ou quer, e espera um adulto
 * confirmar. Concluir tarefa ou trocar pontos por uma recompensa (ADR-0022).
 */
export const estadoDePedidoSchema = z.enum(['pendente', 'aprovado', 'recusado'])

export const tipoDePedidoSchema = z.enum(['concluir_tarefa', 'trocar_recompensa'])

const baseDoPedido = {
  id: uuidSchema,
  criancaId: uuidSchema,
  estado: estadoDePedidoSchema,
  criadoEm: z.iso.datetime(),
  decididoEm: z.iso.datetime().nullable(),
}

export const pedidoDeConclusaoSchema = z.object({
  ...baseDoPedido,
  tipo: z.literal('concluir_tarefa'),
  tarefaId: uuidSchema,
})

/**
 * O tempo de uma troca liberada (ADR-0034). Calculado pelo servidor no momento
 * da resposta, com o relógio do banco.
 *
 * - `segundosRestantes`: o que falta usar. Nulo na troca sem tempo.
 * - `rodandoAte`: quando o pedaço em curso acaba sozinho; nulo se está parada.
 *   O app conta para trás a partir de `segundosRestantes` e do momento em que
 *   recebeu a resposta, não do relógio do aparelho contra esta data.
 * - `usada`: não sobrou tempo (ou a troca sem tempo já foi usada).
 */
export const usoDaTrocaSchema = z.object({
  segundosRestantes: z.number().int().nonnegative().nullable(),
  rodandoAte: z.iso.datetime().nullable(),
  usada: z.boolean(),
})

/**
 * Troca: custo, minutos e título são a foto da recompensa no pedido — mudar o
 * preço depois não muda o que a criança pediu.
 */
export const pedidoDeTrocaSchema = z.object({
  ...baseDoPedido,
  tipo: z.literal('trocar_recompensa'),
  recompensaId: uuidSchema,
  titulo: z.string(),
  custo: z.number().int().positive(),
  /** Nulo quando a recompensa não tinha tempo, só a permissão. */
  minutos: z.number().int().positive().nullable(),
  /** Só na troca liberada (ADR-0034). Pendente e recusada não têm tempo para usar. */
  uso: usoDaTrocaSchema.nullable().optional(),
})

export const pedidoSchema = z.discriminatedUnion('tipo', [pedidoDeConclusaoSchema, pedidoDeTrocaSchema])

/** `GET /api/pedidos?estado=pendente` — sem filtro, devolve todos que a pessoa enxerga. */
export const filtroDePedidosSchema = z.object({
  estado: estadoDePedidoSchema.optional(),
})

export const listaDePedidosSchema = z.array(pedidoSchema)

/**
 * Resposta de `POST /api/tarefas/:id/conclusoes`: adulto recebe a conclusão
 * (201); criança recebe o pedido (202), porque nada foi concluído ainda.
 */
export type EstadoDePedido = z.infer<typeof estadoDePedidoSchema>
export type Pedido = z.infer<typeof pedidoSchema>
export type PedidoDeConclusao = z.infer<typeof pedidoDeConclusaoSchema>
export type PedidoDeTroca = z.infer<typeof pedidoDeTrocaSchema>
export type UsoDaTroca = z.infer<typeof usoDaTrocaSchema>
export type FiltroDePedidos = z.infer<typeof filtroDePedidosSchema>
