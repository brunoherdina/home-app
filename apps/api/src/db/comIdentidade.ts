import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { pool } from './pool.js'
import * as schema from './schema.js'

/**
 * Uma transação como `casa_app` em nome de um morador (ADR-0002). É o corpo do
 * `request.withUser`, e também o do worker: job que lê a casa de alguém injeta
 * a identidade dessa pessoa como qualquer request, em vez de escapar da RLS por
 * ser processo interno.
 */
export async function comIdentidade<T>(
  moradorId: string,
  fn: (db: NodePgDatabase<typeof schema>) => Promise<T>,
): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    // O pool já conecta como casa_app. O SET LOCAL ROLE é redundante hoje e
    // deliberado: se algum dia a credencial do pool mudar, a transação
    // continua rodando com o role sem BYPASSRLS.
    await client.query('SET LOCAL ROLE casa_app')

    // set_config e não `SET LOCAL app.current_user_id = $1`: SET não aceita
    // bind parameter. Com o terceiro argumento `true`, o efeito é local à
    // transação — a identidade não vaza para a próxima request do pool.
    await client.query("select set_config('app.current_user_id', $1, true)", [moradorId])

    const db = drizzle(client, { schema })
    const resultado = await fn(db)

    await client.query('COMMIT')
    return resultado
  } catch (erro) {
    await client.query('ROLLBACK').catch(() => {
      // conexão já morta: o release abaixo a descarta
    })
    throw erro
  } finally {
    client.release()
  }
}
