import { and, eq, sql } from 'drizzle-orm'
import type { MinhaPreferencia, MinhasPreferencias, Preferencia } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { exigeAdulto, moradorDaTransacao } from '../db/identidade.js'
import { preferencias, tarefas } from '../db/schema.js'
import { TarefaNaoEncontradaError } from './servico.js'

/**
 * "Curto" e "Detesto" na tarefa (ADR-0035, fatia 1 do plano "curte e
 * detesta"). Cada um lê e grava SÓ a própria marca: quem garante é a policy
 * de `preferencias` (0024), e o serviço não tem nenhuma leitura que devolva a
 * marca de outra pessoa — nem para a fatia do bônus, que vai perguntar ao
 * banco só um sim ou não por tarefa.
 *
 * Por enquanto é coisa de adulto: a criança recebe 403 (`SO_ADULTO`), e a
 * policy de INSERT recusa de qualquer jeito.
 */

/**
 * A tarefa tem de existir para quem pergunta. A leitura passa pela RLS de
 * `tarefas`: tarefa de outra casa é o mesmo 404 de tarefa apagada, como em
 * `editaTarefa`.
 */
async function exigeTarefaDaCasa(db: CasaDb, tarefaId: string): Promise<void> {
  const [tarefa] = await db.select({ id: tarefas.id }).from(tarefas).where(eq(tarefas.id, tarefaId))
  if (!tarefa) throw new TarefaNaoEncontradaError()
}

/** `valor` é `text` com CHECK (0024): o banco só guarda um dos dois. */
function comoPreferencia(valor: string | undefined): MinhaPreferencia {
  return { valor: (valor as Preferencia | undefined) ?? null }
}

/** `GET /api/tarefas/:id/preferencia` — a minha marca, ou `null` (tanto faz). */
export async function leMinhaPreferencia(db: CasaDb, tarefaId: string): Promise<MinhaPreferencia> {
  await exigeAdulto(db)
  await exigeTarefaDaCasa(db, tarefaId)
  const [linha] = await db
    .select({ valor: preferencias.valor })
    .from(preferencias)
    .where(and(eq(preferencias.tarefaId, tarefaId), eq(preferencias.moradorId, moradorDaTransacao())))
  return comoPreferencia(linha?.valor)
}

/**
 * `PUT /api/tarefas/:id/preferencia` — marca, troca ou tira a minha marca.
 * `null` apaga a linha: "tanto faz" não é guardado. Upsert pelo índice único
 * (pessoa, tarefa); quem e de que casa saem da identidade, nunca do corpo.
 */
export async function gravaMinhaPreferencia(
  db: CasaDb,
  tarefaId: string,
  dados: MinhaPreferencia,
): Promise<MinhaPreferencia> {
  await exigeAdulto(db)
  await exigeTarefaDaCasa(db, tarefaId)

  if (dados.valor === null) {
    await db
      .delete(preferencias)
      .where(and(eq(preferencias.tarefaId, tarefaId), eq(preferencias.moradorId, moradorDaTransacao())))
    return { valor: null }
  }

  const [linha] = await db
    .insert(preferencias)
    .values({
      casaId: sql`casa_atual()`,
      moradorId: moradorDaTransacao(),
      tarefaId,
      valor: dados.valor,
    })
    .onConflictDoUpdate({
      target: [preferencias.moradorId, preferencias.tarefaId],
      set: { valor: dados.valor, atualizadoEm: sql`now()` },
    })
    .returning({ valor: preferencias.valor })
  if (!linha) throw new Error('upsert em preferencias não devolveu a linha')
  return comoPreferencia(linha.valor)
}

/**
 * `GET /api/eu/preferencias` — todas as MINHAS marcas, para a aba Tarefas
 * ordenar as Livres (fatia 3). A policy já só devolve as minhas; o `where`
 * repete para a leitura dizer o que faz. A projeção não tem `morador_id`.
 */
export async function leMinhasPreferencias(db: CasaDb): Promise<MinhasPreferencias> {
  await exigeAdulto(db)
  const linhas = await db
    .select({ tarefaId: preferencias.tarefaId, valor: preferencias.valor })
    .from(preferencias)
    .where(eq(preferencias.moradorId, moradorDaTransacao()))
  return { preferencias: linhas.map((linha) => ({ tarefaId: linha.tarefaId, valor: linha.valor as Preferencia })) }
}
