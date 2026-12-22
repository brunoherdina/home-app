import { z } from 'zod'

/**
 * `POST /api/conta/exclusao` — o adulto exclui a própria conta (ADR-0040).
 *
 * A senha é pedida de novo de propósito: com o celular desbloqueado na mão de
 * outra pessoa, um toque não pode apagar a conta e, às vezes, a casa inteira.
 */
export const exclusaoDeContaSchema = z.object({
  senha: z.string().min(1, 'Digite a sua senha.'),
})

/**
 * O que saiu: só a conta (a casa tem outro adulto) ou a casa inteira (era o
 * último adulto, e as crianças saem junto).
 */
export const resultadoDaExclusaoSchema = z.object({
  saiu: z.enum(['conta', 'casa']),
})

export type ExclusaoDeConta = z.infer<typeof exclusaoDeContaSchema>
export type ResultadoDaExclusao = z.infer<typeof resultadoDaExclusaoSchema>
