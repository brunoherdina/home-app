import { z } from 'zod'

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

export type Preferencia = z.infer<typeof preferenciaSchema>
export type MinhaPreferencia = z.infer<typeof minhaPreferenciaSchema>
