import { eq, sql } from 'drizzle-orm'
import type { BonusDaCasa } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { exigeAdulto } from '../db/identidade.js'
import { casas } from '../db/schema.js'
import { ErroHttp } from '../erros.js'

/**
 * O bônus da tarefa detestada como ajuste da casa (ADR-0038). Uma linha por
 * casa, nas colunas de `casas`: ligado ou não, e quantos pontos vale.
 *
 * Quem barra é a RLS (0027): o casa_app só tem UPDATE nestas duas colunas, e
 * só um adulto passa na policy. O serviço repete a pergunta do papel para
 * devolver 403 com o motivo certo, em vez de um UPDATE que não muda nada.
 */
const colunas = { ativo: casas.bonusAtivo, pontos: casas.bonusPontos }

/** `GET /api/casa/bonus` — qualquer morador lê: não é dado de ninguém. */
export async function leBonusDaCasa(db: CasaDb): Promise<BonusDaCasa> {
  const [linha] = await db.select(colunas).from(casas).where(eq(casas.id, sql`casa_atual()`))
  if (!linha) throw new ErroHttp(404, 'SEM_CASA', 'Você ainda não tem uma casa.')
  return linha
}

/** `PUT /api/casa/bonus` — um adulto grava o ajuste inteiro. */
export async function gravaBonusDaCasa(db: CasaDb, dados: BonusDaCasa): Promise<BonusDaCasa> {
  await exigeAdulto(db)
  const [linha] = await db
    .update(casas)
    .set({ bonusAtivo: dados.ativo, bonusPontos: dados.pontos })
    .where(eq(casas.id, sql`casa_atual()`))
    .returning(colunas)
  if (!linha) throw new ErroHttp(404, 'SEM_CASA', 'Você ainda não tem uma casa.')
  return linha
}
