import { and, eq, ne, sql } from 'drizzle-orm'
import type { Compartilhamento, MarcasDaCasa, Preferencia } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { exigeAdulto, moradorDaTransacao, papelDaTransacao } from '../db/identidade.js'
import { ajustesDaCrianca, moradores, preferencias, tarefas } from '../db/schema.js'
import { exigeCriancaDaCasa } from '../casa/crianca.js'
import { TarefaNaoEncontradaError } from './servico.js'

/**
 * Quem vê o "Curto" e o "Detesto" de cada um (ADR-0037). Duas chaves, as duas
 * nascem desligadas:
 *
 * - a do adulto (`moradores.mostra_preferencias`), que cada adulto liga para
 *   as PRÓPRIAS marcas;
 * - a da criança (`ajustes_da_crianca.adultos_veem_preferencias`), que um
 *   adulto da casa liga nos ajustes dela.
 *
 * ÚNICO lugar da API que projeta `preferencias.morador_id` (a guarda 11 isenta
 * este arquivo e só ele): mostrar a marca de alguém é dizer de quem é. Quem
 * decide o que volta é a policy de leitura de `preferencias` (0026); aqui não
 * há filtro de quem compartilha, de propósito, para a regra não morar em dois
 * lugares.
 */

/**
 * `GET /api/tarefas/:id/marcas` — as marcas de OUTRAS pessoas nesta tarefa
 * que a RLS deixa um adulto ver. Nunca contagem: pessoa e valor.
 */
export async function leMarcasDaCasa(db: CasaDb, tarefaId: string): Promise<MarcasDaCasa> {
  await exigeAdulto(db)
  const [tarefa] = await db.select({ id: tarefas.id }).from(tarefas).where(eq(tarefas.id, tarefaId))
  if (!tarefa) throw new TarefaNaoEncontradaError()
  const linhas = await db
    .select({ moradorId: preferencias.moradorId, valor: preferencias.valor })
    .from(preferencias)
    .where(and(eq(preferencias.tarefaId, tarefaId), ne(preferencias.moradorId, moradorDaTransacao())))
  return { marcas: linhas.map((linha) => ({ moradorId: linha.moradorId, valor: linha.valor as Preferencia })) }
}

/**
 * `GET /api/eu/compartilhamento` — se outras pessoas veem as MINHAS marcas.
 * Adulto: a chave dele. Criança: a que um adulto ligou nos ajustes dela (sem
 * linha de ajustes, desligada).
 */
export async function leMeuCompartilhamento(db: CasaDb): Promise<Compartilhamento> {
  if ((await papelDaTransacao(db)) === 'crianca') {
    const [ajustes] = await db
      .select({ veem: ajustesDaCrianca.adultosVeemPreferencias })
      .from(ajustesDaCrianca)
      .where(eq(ajustesDaCrianca.criancaId, moradorDaTransacao()))
    return { outrosVeem: ajustes?.veem ?? false }
  }
  const [eu] = await db
    .select({ mostra: moradores.mostraPreferencias })
    .from(moradores)
    .where(eq(moradores.id, moradorDaTransacao()))
  return { outrosVeem: eu?.mostra ?? false }
}

/** `PUT /api/eu/compartilhamento` — o adulto liga ou desliga a própria chave. */
export async function gravaMeuCompartilhamento(db: CasaDb, dados: Compartilhamento): Promise<Compartilhamento> {
  await exigeAdulto(db)
  const [eu] = await db
    .update(moradores)
    .set({ mostraPreferencias: dados.outrosVeem })
    .where(eq(moradores.id, moradorDaTransacao()))
    .returning({ mostra: moradores.mostraPreferencias })
  if (!eu) throw new Error('UPDATE em moradores não devolveu a própria linha')
  return { outrosVeem: eu.mostra }
}

/** `GET /api/casa/criancas/:id/compartilhamento` — a chave de UMA criança. */
export async function leCompartilhamentoDaCrianca(db: CasaDb, criancaId: string): Promise<Compartilhamento> {
  await exigeAdulto(db)
  await exigeCriancaDaCasa(db, criancaId)
  const [ajustes] = await db
    .select({ veem: ajustesDaCrianca.adultosVeemPreferencias })
    .from(ajustesDaCrianca)
    .where(eq(ajustesDaCrianca.criancaId, criancaId))
  return { outrosVeem: ajustes?.veem ?? false }
}

/**
 * `PUT /api/casa/criancas/:id/compartilhamento` — um adulto liga ou desliga.
 * Upsert na linha de ajustes da criança (ADR-0031): mexe só nesta chave, e
 * os outros ajustes ficam como estão (ou no padrão, se a linha nasce aqui).
 */
export async function gravaCompartilhamentoDaCrianca(
  db: CasaDb,
  criancaId: string,
  dados: Compartilhamento,
): Promise<Compartilhamento> {
  await exigeAdulto(db)
  await exigeCriancaDaCasa(db, criancaId)
  const [linha] = await db
    .insert(ajustesDaCrianca)
    .values({ criancaId, casaId: sql`casa_atual()`, adultosVeemPreferencias: dados.outrosVeem })
    .onConflictDoUpdate({
      target: ajustesDaCrianca.criancaId,
      set: { adultosVeemPreferencias: dados.outrosVeem, atualizadoEm: sql`now()` },
    })
    .returning({ veem: ajustesDaCrianca.adultosVeemPreferencias })
  if (!linha) throw new Error('upsert em ajustes_da_crianca não devolveu a linha')
  return { outrosVeem: linha.veem }
}
