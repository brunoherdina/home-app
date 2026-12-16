import { z } from 'zod'
import { uuidSchema } from './comum'

/**
 * Pedido da criança (ADR-0019): o que ela fez e espera um adulto confirmar.
 * Nesta fatia só existe pedido de concluir tarefa; troca de recompensa chega
 * com as recompensas.
 */
export const estadoDePedidoSchema = z.enum(['pendente', 'aprovado', 'recusado'])

export const tipoDePedidoSchema = z.enum(['concluir_tarefa'])

export const pedidoSchema = z.object({
  id: uuidSchema,
  tipo: tipoDePedidoSchema,
  tarefaId: uuidSchema,
  criancaId: uuidSchema,
  estado: estadoDePedidoSchema,
  criadoEm: z.iso.datetime(),
  decididoEm: z.iso.datetime().nullable(),
})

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
export type FiltroDePedidos = z.infer<typeof filtroDePedidosSchema>
