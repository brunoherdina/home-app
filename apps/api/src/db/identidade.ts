import { sql } from 'drizzle-orm'
import type { Papel } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { SoAdultoError } from '../erros.js'

/**
 * O morador da transação, lido do lugar onde o `withUser` o injetou
 * (`app.current_user_id`, ADR-0002) — a mesma expressão que as policies e
 * `cria_casa()`/`entra_na_casa()` usam.
 *
 * Existe para o serviço nunca receber "quem sou eu" como parâmetro: o "quem" é
 * a identidade da transação, e um `moradorId` passado à mão é exatamente o
 * argumento que um dia chega trocado. Função e não constante porque cada query
 * monta o próprio SQL.
 */
export function moradorDaTransacao() {
  return sql<string>`nullif(current_setting('app.current_user_id', true), '')::uuid`
}

/**
 * O papel de quem está na transação (ADR-0019), lido por `papel_atual()` — a
 * mesma função que as policies usam. `null` sem identidade ou sem morador.
 */
export async function papelDaTransacao(db: CasaDb): Promise<Papel | null> {
  const { rows } = await db.execute<{ papel: Papel | null }>(sql`select papel_atual() as papel`)
  return rows[0]?.papel ?? null
}

/**
 * Recusa clara para criança nas escritas que são de adulto.
 *
 * Não é a regra — a regra é a policy, e ela recusa de qualquer jeito. É a
 * mensagem: sem isto a criança tentando criar tarefa receberia o 422 de
 * "responsável inválido" (42501 traduzido) ou um 404, e nenhum dos dois diz o
 * que aconteceu.
 */
export async function exigeAdulto(db: CasaDb): Promise<void> {
  if ((await papelDaTransacao(db)) === 'crianca') throw new SoAdultoError()
}
