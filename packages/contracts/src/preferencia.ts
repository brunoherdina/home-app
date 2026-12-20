import { z } from 'zod'
import { uuidSchema } from './comum'

/**
 * O que uma pessoa acha de uma tarefa (ADR-0035): "curto" ou "detesto".
 * "Tanto faz" é a ausência de marca — `null` na resposta, linha nenhuma no
 * banco. Espelha o CHECK `valor_curto_ou_detesto`.
 */
export const preferenciaSchema = z.enum(['curto', 'detesto'])

/**
 * A MINHA marca numa tarefa — `GET` e `PUT /api/tarefas/:id/preferencia`.
 * `strictObject`: a resposta é de uma pessoa sobre uma tarefa, e um campo a
 * mais (quem marcou, quantos detestam) derruba o parse em vez de sair para o
 * app. A preferência de alguém nunca aparece para os outros (manifesto §2.2).
 */
export const minhaPreferenciaSchema = z.strictObject({
  valor: preferenciaSchema.nullable(),
})

/**
 * `GET /api/eu/preferencias` — TODAS as minhas marcas, para a aba Tarefas pôr
 * as Livres que eu curto em cima (fatia 3 do ADR-0035). Só as de quem pede:
 * cada item é uma tarefa e um valor, sem `moradorId`, e `strictObject` derruba
 * o parse se um dia vier mais que isso.
 */
export const minhasPreferenciasSchema = z.strictObject({
  preferencias: z.array(z.strictObject({ tarefaId: uuidSchema, valor: preferenciaSchema })),
})

/**
 * Se outras pessoas veem as MINHAS marcas (ADR-0037). Adulto: a chave dele
 * (`PUT /api/eu/compartilhamento`). Criança: a que um adulto ligou nos ajustes
 * dela (só leitura para ela). Serve para a tela dizer a verdade sobre quem vê.
 */
export const compartilhamentoSchema = z.strictObject({ outrosVeem: z.boolean() })

/**
 * As marcas de OUTRAS pessoas numa tarefa que eu posso ver (ADR-0037): de
 * adulto que ligou "mostrar", e de criança cujo adulto ligou nos ajustes dela.
 * Quem recorta é a RLS. Só adulto recebe.
 */
export const marcasDaCasaSchema = z.strictObject({
  marcas: z.array(z.strictObject({ moradorId: uuidSchema, valor: preferenciaSchema })),
})

export type Preferencia = z.infer<typeof preferenciaSchema>
export type MinhaPreferencia = z.infer<typeof minhaPreferenciaSchema>
export type MinhasPreferencias = z.infer<typeof minhasPreferenciasSchema>
export type Compartilhamento = z.infer<typeof compartilhamentoSchema>
export type MarcasDaCasa = z.infer<typeof marcasDaCasaSchema>
