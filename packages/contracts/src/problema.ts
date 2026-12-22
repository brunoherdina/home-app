import { z } from 'zod'

/**
 * `POST /api/problemas` — quem usa o app conta um problema: um conteúdo
 * impróprio na casa, um erro, uma dúvida sobre os dados.
 *
 * A política de conteúdo gerado pelo usuário do Google Play pede um jeito de
 * denunciar dentro do app; este é o canal. O texto vai por e-mail para o
 * contato do Nosso Canto, com o id de quem mandou, e não fica no banco.
 */
export const MAXIMO_DO_RELATO = 2000

export const relatoDeProblemaSchema = z.object({
  texto: z
    .string()
    .trim()
    .min(10, 'Conte um pouco mais, para a gente entender o que aconteceu.')
    .max(MAXIMO_DO_RELATO, `Use até ${MAXIMO_DO_RELATO} caracteres.`),
})

export type RelatoDeProblema = z.infer<typeof relatoDeProblemaSchema>
