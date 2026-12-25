import { eq, sql } from 'drizzle-orm'
import type { EsquecerAparelho, GuardarAparelho } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { aparelhos } from '../db/schema.js'

/**
 * Os celulares que recebem lembrete (ADR-0043), do lado de quem os liga.
 *
 * Gravar passa por `guarda_aparelho()` porque o mesmo celular pode estar hoje
 * na conta de outra pessoa, e essa linha a RLS não mostra. Nenhuma rota
 * devolve o endereço de entrega: o app já tem o dele.
 */
export async function guardaAparelho(db: CasaDb, dados: GuardarAparelho): Promise<void> {
  await db.execute(sql`select guarda_aparelho(${dados.token}, ${dados.hora}::smallint, ${dados.pedidos})`)
}

/** Desligar o que já está desligado dá no mesmo. */
export async function esqueceAparelho(db: CasaDb, dados: EsquecerAparelho): Promise<void> {
  await db.delete(aparelhos).where(eq(aparelhos.token, dados.token))
}
