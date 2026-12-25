import { z } from 'zod'

/**
 * A meta da casa (ADR-0042): quantos pontos a casa quer juntar na semana e a
 * recompensa que é de todo mundo ("pizza no sábado"). Uma por casa.
 */

/** Teto de folga: uma casa cheia junta perto de 200 pontos numa semana. */
export const META_MAXIMA = 2000

/** "Pizza no sábado". Um pouco mais que o título de uma recompensa de criança. */
export const recompensaDaMetaSchema = z.string().trim().min(1).max(60)

/** `PUT /api/casa/meta` (só adulto): combina a meta ou troca a que existe. */
export const combinarMetaSchema = z.object({
  pontos: z.number().int().min(1).max(META_MAXIMA),
  recompensa: recompensaDaMetaSchema,
})

/**
 * `GET /api/casa/meta`: a meta (ou `null`) e quanto a CASA juntou nesta semana,
 * de segunda a domingo. `semanaPassada` ajuda o adulto a escolher o número.
 *
 * `strictObject` pela mesma razão de `pontosDaCasa`: a barra enche com os
 * pontos de todo mundo e nunca diz quem pôs quanto. Um campo por morador aqui
 * reprova a resposta inteira.
 */
export const metaDaCasaSchema = z.strictObject({
  meta: z.strictObject({ pontos: z.number().int().positive(), recompensa: z.string() }).nullable(),
  juntos: z.number().int().min(0),
  semanaPassada: z.number().int().min(0),
})

export type CombinarMeta = z.infer<typeof combinarMetaSchema>
export type MetaDaCasa = z.infer<typeof metaDaCasaSchema>
