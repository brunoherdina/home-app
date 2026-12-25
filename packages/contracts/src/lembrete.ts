import { z } from 'zod'

/**
 * Lembretes no celular (ADR-0043). O que se liga é ESTE aparelho: cada celular
 * diz se quer o lembrete do dia, a que horas, e (adulto) se quer saber dos
 * pedidos das crianças.
 */

/** Horário de silêncio: nada sai antes das 8h nem das 21h em diante. */
export const PRIMEIRA_HORA = 8
export const ULTIMA_HORA = 20

/** O endereço de entrega que o Expo dá a cada instalação do app. */
export const tokenDePushSchema = z.string().regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,200}\]$/)

/** O que um aparelho quer receber. `hora: null` = sem lembrete do dia. */
export const avisosDoAparelhoSchema = z.object({
  hora: z.number().int().min(PRIMEIRA_HORA).max(ULTIMA_HORA).nullable(),
  /** Só vale para adulto; o servidor ignora na conta de criança. */
  pedidos: z.boolean(),
})

/** `PUT /api/eu/aparelho`: liga ou ajusta. Repetir igual não muda nada. */
export const guardarAparelhoSchema = avisosDoAparelhoSchema.extend({ token: tokenDePushSchema })

/** `DELETE /api/eu/aparelho`: este celular não recebe mais nada. */
export const esquecerAparelhoSchema = z.object({ token: tokenDePushSchema })

export type AvisosDoAparelho = z.infer<typeof avisosDoAparelhoSchema>
export type GuardarAparelho = z.infer<typeof guardarAparelhoSchema>
export type EsquecerAparelho = z.infer<typeof esquecerAparelhoSchema>
