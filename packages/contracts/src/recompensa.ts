import { z } from 'zod'
import { uuidSchema } from './comum'

/**
 * Recompensas e trocas da criança (ADR-0022). A criança troca pontos por tempo
 * numa atividade; um adulto libera. Não há saldo guardado: ele é sempre os
 * pontos das conclusões dela menos o custo das trocas liberadas.
 *
 * Nenhum schema daqui tem morador além da criança do próprio pedido: a
 * recompensa é da casa, e o saldo é de UMA criança por vez.
 */

/** "30 min de videogame". 40 cabe "1 hora de bicicleta na praça". */
export const tituloDeRecompensaSchema = z.string().trim().min(1).max(40)

/**
 * Tempo que a troca libera. 5 minutos a 4 horas. Nem toda recompensa tem tempo:
 * "andar de bicicleta" é só a permissão — aí o campo vai `null`.
 */
export const minutosDeRecompensaSchema = z.number().int().min(5).max(240)

/** Pontos que a troca custa. Uma tarefa vale 1 a 5; 500 é teto de folga. */
export const custoDeRecompensaSchema = z.number().int().min(1).max(500)

/** `POST /api/recompensas` (só adulto). Sem `minutos`, a recompensa não tem tempo. */
export const criarRecompensaSchema = z.object({
  titulo: tituloDeRecompensaSchema,
  minutos: minutosDeRecompensaSchema.nullable().default(null),
  custo: custoDeRecompensaSchema,
})

/**
 * `PATCH /api/recompensas/:id` (só adulto): qualquer campo, inclusive desativar
 * e tirar o tempo (`minutos: null`). Remover é `DELETE`, não um campo daqui.
 */
export const editarRecompensaSchema = z
  .object({
    titulo: tituloDeRecompensaSchema,
    minutos: minutosDeRecompensaSchema.nullable(),
    custo: custoDeRecompensaSchema,
    ativa: z.boolean(),
  })
  .partial()
  .refine((campos) => Object.keys(campos).length > 0, { message: 'Nada para mudar.' })

export const recompensaSchema = z.object({
  id: uuidSchema,
  titulo: z.string(),
  minutos: z.number().int().positive().nullable(),
  custo: z.number().int().positive(),
  ativa: z.boolean(),
})

/** `GET /api/recompensas`: a criança recebe só as ativas; o adulto, todas menos as removidas. */
export const listaDeRecompensasSchema = z.array(recompensaSchema)

/**
 * `GET /api/eu/saldo` (criança) e `GET /api/casa/criancas/:id/saldo` (adulto,
 * uma criança por vez). `strictObject` pela mesma razão de `pontosDaCasa`:
 * resposta com um campo a mais (de outra criança, uma lista) é reprovada inteira.
 */
export const saldoSchema = z.strictObject({
  saldo: z.number().int().nonnegative(),
})

/** Payload de `POST /api/recompensas/:id/trocas`: vazio, como concluir tarefa. */
export const pedirTrocaSchema = z.object({})

export type CriarRecompensa = z.infer<typeof criarRecompensaSchema>
export type EditarRecompensa = z.infer<typeof editarRecompensaSchema>
export type Recompensa = z.infer<typeof recompensaSchema>
export type Saldo = z.infer<typeof saldoSchema>
