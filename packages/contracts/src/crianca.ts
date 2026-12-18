import { z } from 'zod'
import { apelidoSchema, corSchema, moradorPublicoSchema } from './morador'
import { codigoDeConviteSchema } from './convite'

/**
 * Criança moradora (ADR-0019): cadastro por um adulto e pareamento do aparelho
 * dela por código. O código usa o MESMO alfabeto e a mesma normalização do
 * convite (Crockford, 6 caracteres): é o mesmo gesto de digitar, e a criança
 * erra O por 0 tanto quanto um adulto.
 */

/** Validade do código de pareamento. Quem decide é o default do banco (0010); o número aqui é para a tela. */
export const MINUTOS_DE_VALIDADE_DO_PAREAMENTO = 15

/**
 * `POST /api/casa/criancas` — um adulto cadastra uma criança na própria casa.
 *
 * `souResponsavel` é a declaração de quem cadastra: é pai, mãe ou responsável
 * legal e autoriza o cadastro (LGPD art. 14, ADR-0023). Só `true` passa, e o
 * banco recusa de novo sem ela (`cria_crianca()`, 0015).
 */
export const criarCriancaSchema = z.object({
  apelido: apelidoSchema,
  cor: corSchema,
  souResponsavel: z.literal(true, {
    error: 'Confirme que você é responsável pela criança para cadastrar.',
  }),
})

export const criancaSchema = moradorPublicoSchema

/** Resposta de `POST /api/casa/criancas/:id/pareamentos` — o código só aparece aqui, uma vez. */
export const pareamentoSchema = z.object({
  codigo: z.string(),
  expiraEm: z.iso.datetime(),
})

/** `POST /api/auth/pareamento` — o aparelho da criança troca o código por uma sessão. */
export const parearAparelhoSchema = z.object({
  codigo: codigoDeConviteSchema,
})

export type CriarCrianca = z.infer<typeof criarCriancaSchema>
export type Crianca = z.infer<typeof criancaSchema>
export type Pareamento = z.infer<typeof pareamentoSchema>
export type ParearAparelho = z.infer<typeof parearAparelhoSchema>

/** O maior limite de pontos por dia que um adulto escolhe. Espelha o CHECK `limite_diario_de_1_a_500` (0021). */
export const LIMITE_DIARIO_MAXIMO = 500

/**
 * Os ajustes de UMA criança (ADR-0031), que um adulto da casa configura:
 * `GET`/`PUT /api/casa/criancas/:id/ajustes` (o adulto) e `GET /api/eu/ajustes`
 * (a criança, os dela).
 *
 * `limiteDiario`: quantos pontos ela pode gastar em trocas num dia, contando
 * as liberadas e as que esperam um adulto. `null` é sem limite, o padrão.
 *
 * `strictObject`: é a regra de uma criança, nunca uma lista.
 */
export const ajustesDaCriancaSchema = z.strictObject({
  limiteDiario: z.number().int().min(1).max(LIMITE_DIARIO_MAXIMO).nullable(),
})

/** `PUT` manda os ajustes inteiros, como o formulário de tarefa. */
export const editarAjustesDaCriancaSchema = ajustesDaCriancaSchema

export type AjustesDaCrianca = z.infer<typeof ajustesDaCriancaSchema>
