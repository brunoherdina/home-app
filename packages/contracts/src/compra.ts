import { z } from 'zod'
import { uuidSchema } from './comum'

/**
 * Lista de compras por lugar (ADR-0021). Item não dá ponto (ADR-0015): o ponto
 * vem da tarefa ligada à lista, se houver uma.
 *
 * Nenhum schema daqui tem morador: nem a lista nem o item dizem quem criou,
 * adicionou ou comprou. É de propósito (§2, regra 1), e o banco não tem a
 * coluna para começar.
 */

/** Atalhos da tela vazia. São só sugestão: o nome da lista é livre. */
export const LUGARES_SUGERIDOS = ['Mercado', 'Padaria', 'Farmácia'] as const

/** O nome é o lugar. 30 cabe com folga em "Feira de sábado da praça". */
export const nomeDeListaSchema = z.string().trim().min(1).max(30)

/** "Pão francês", "Detergente de coco". 60 cabe uma marca junto. */
export const nomeDeItemSchema = z.string().trim().min(1).max(60)

/**
 * Texto livre ("2 kg", "1 pacote"): ninguém faz conta com ela. Vazia vira
 * `null`, para o campo em branco do formulário não gravar quantidade "".
 */
export const quantidadeDeItemSchema = z
  .string()
  .trim()
  .max(30)
  .transform((texto) => (texto === '' ? null : texto))
  .nullable()

/**
 * `POST /api/compras` e `PATCH /api/compras/:id`: o formulário inteiro, como a
 * tarefa. A tarefa ligada de outra casa passa aqui e é a POLICY quem recusa.
 */
export const criarListaDeCompraSchema = z.object({
  nome: nomeDeListaSchema,
  tarefaId: uuidSchema.nullable().default(null),
})
export const editarListaDeCompraSchema = criarListaDeCompraSchema

/** `POST /api/compras/:id/itens`. */
export const novoItemDeCompraSchema = z.object({
  nome: nomeDeItemSchema,
  quantidade: quantidadeDeItemSchema.default(null),
})

/** A lista como `GET /api/compras` devolve: sem itens, com quantos faltam. */
export const listaDeCompraSchema = z.object({
  id: uuidSchema,
  nome: z.string(),
  tarefaId: uuidSchema.nullable(),
  faltam: z.number().int().nonnegative(),
})

export const listasDeCompraSchema = z.array(listaDeCompraSchema)

export const itemDeCompraSchema = z.object({
  id: uuidSchema,
  listaId: uuidSchema,
  nome: z.string(),
  quantidade: z.string().nullable(),
  /** Preenchido = já comprado. Tocar de novo devolve o item para a lista. */
  compradoEm: z.iso.datetime().nullable(),
})

/**
 * `GET /api/compras/:id`: a lista e os itens dela. Os que faltam vêm primeiro,
 * na ordem em que entraram; os comprados depois, o mais recente no topo.
 */
export const detalheDaListaDeCompraSchema = listaDeCompraSchema.extend({
  itens: z.array(itemDeCompraSchema),
})

export type ListaDeCompra = z.infer<typeof listaDeCompraSchema>
export type ItemDeCompra = z.infer<typeof itemDeCompraSchema>
export type DetalheDaListaDeCompra = z.infer<typeof detalheDaListaDeCompraSchema>
export type CriarListaDeCompra = z.input<typeof criarListaDeCompraSchema>
/** O que sai do schema depois dos defaults: o formulário sempre manda os dois campos. */
export type ListaDeCompraValidada = z.output<typeof criarListaDeCompraSchema>
export type NovoItemDeCompra = z.input<typeof novoItemDeCompraSchema>

/**
 * A lista terminou quando tem item e nenhum falta. Lista vazia não terminou:
 * ela só não começou, e oferecer concluir a tarefa ali seria dar ponto por
 * nada.
 */
export function listaTerminou(itens: ReadonlyArray<Pick<ItemDeCompra, 'compradoEm'>>): boolean {
  return itens.length > 0 && itens.every((item) => item.compradoEm !== null)
}
