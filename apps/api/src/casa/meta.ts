import { sql, type SQL } from 'drizzle-orm'
import type { CombinarMeta, MetaDaCasa } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { exigeAdulto } from '../db/identidade.js'
import { conclusoes, metasDaCasa } from '../db/schema.js'
import { ErroHttp } from '../erros.js'
import { HOJE_NA_CASA } from './servico.js'

/**
 * A meta da casa (ADR-0042): uma por casa, em pontos por semana, com uma
 * recompensa de todo mundo.
 *
 * O quanto já foi é a soma da CASA em `conclusoes` na semana de hoje, de
 * segunda a domingo no relógio da casa. Não há soma por morador aqui, nem a
 * própria: a barra enche sem dizer quem pôs quanto (ADR-0010). O bônus da
 * tarefa detestada entra, porque já está em `conclusoes.pontos`.
 *
 * Nada fecha a semana: na segunda a soma recomeça porque a janela andou. Sem
 * job, sem linha de "semana perdida" para alguém mostrar depois.
 */

/** Meia-noite da segunda-feira desta semana, como instante. `semanasAntes` volta no tempo. */
function comecoDaSemana(semanasAntes = 0): SQL {
  return sql`((date_trunc('week', ${HOJE_NA_CASA}::timestamp) - make_interval(weeks => ${semanasAntes}::int)) at time zone 'America/Sao_Paulo')`
}

/** `GET /api/casa/meta` — qualquer morador lê. Sem casa, 404. */
export async function leMetaDaCasa(db: CasaDb): Promise<MetaDaCasa> {
  await exigeCasa(db)
  const [meta] = await db
    .select({ pontos: metasDaCasa.pontos, recompensa: metasDaCasa.recompensa })
    .from(metasDaCasa)

  // `conclusoes` já vem recortada pela casa (policy de SELECT).
  const { rows } = await db.execute<{ juntos: number; semana_passada: number }>(sql`
    select
      coalesce(sum(${conclusoes.pontos}) filter (where ${conclusoes.concluidaEm} >= ${comecoDaSemana()}), 0)::int as juntos,
      coalesce(sum(${conclusoes.pontos}) filter (where ${conclusoes.concluidaEm} < ${comecoDaSemana()}), 0)::int as semana_passada
    from ${conclusoes}
    where ${conclusoes.concluidaEm} >= ${comecoDaSemana(1)}
  `)
  return { meta: meta ?? null, juntos: rows[0]?.juntos ?? 0, semanaPassada: rows[0]?.semana_passada ?? 0 }
}

/** `PUT /api/casa/meta` — qualquer adulto combina, ou troca a que existe. */
export async function combinaMeta(db: CasaDb, dados: CombinarMeta): Promise<MetaDaCasa> {
  await exigeCasa(db)
  await exigeAdulto(db)
  await db
    .insert(metasDaCasa)
    .values({ casaId: sql`casa_atual()`, ...dados })
    .onConflictDoUpdate({ target: metasDaCasa.casaId, set: { ...dados, atualizadaEm: sql`now()` } })
  return leMetaDaCasa(db)
}

/** `DELETE /api/casa/meta` — tirar a que já saiu dá no mesmo. */
export async function tiraMeta(db: CasaDb): Promise<void> {
  await exigeAdulto(db)
  await db.delete(metasDaCasa)
}

async function exigeCasa(db: CasaDb): Promise<void> {
  const { rows } = await db.execute<{ casa: string | null }>(sql`select casa_atual() as casa`)
  if (!rows[0]?.casa) throw new ErroHttp(404, 'SEM_CASA', 'Você ainda não tem uma casa.')
}
