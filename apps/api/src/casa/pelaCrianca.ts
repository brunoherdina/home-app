import { sql } from 'drizzle-orm'
import type { Pedido, PedidoDeTroca } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { papelDaTransacao } from '../db/identidade.js'
import { SoAdultoError } from '../erros.js'
import { pedeTroca } from '../recompensas/servico.js'
import { pedeConclusao } from '../tarefas/pedido.js'
import { exigeCriancaDaCasa } from './crianca.js'

/**
 * Um adulto faz, no próprio celular, o que a criança faria no dela (ADR-0033):
 * avisar que fez uma tarefa e pedir uma troca. Serve para a casa usar o Casa
 * antes de a criança ter o app, e para o adulto testar o fluxo de ponta a ponta.
 *
 * O pedido nasce IGUAL ao da criança — pendente, em nome dela — e um adulto
 * confirma depois em "Para confirmar", como sempre. Nada de pular a
 * confirmação: o caminho é o mesmo, então o teste vale.
 *
 * Como: confere que quem chama é adulto e que a criança é da casa dele, e só
 * então troca a identidade DESTA transação para a da criança. Daí em diante
 * rodam os mesmos serviços, policies e triggers do aparelho dela (quais
 * tarefas ela pode pedir, uma vez por dia, saldo, limite do dia, obrigatórias
 * antes da troca). Nenhuma regra nova no banco, nenhuma regra copiada.
 *
 * A troca é local à transação (`set_config(..., true)`), como a injeção do
 * `withUser`: some no COMMIT/ROLLBACK e não vaza para a próxima request do
 * pool. Por isso esta função é sempre a ÚLTIMA coisa que muda de identidade
 * na transação — depois dela, quem está ali é a criança.
 */
async function passaAIdentidadeParaACrianca(db: CasaDb, criancaId: string): Promise<void> {
  // Só adulto. A casa vem a seguir: sem casa, ou de outra casa, a criança não
  // aparece (policy de `moradores`) e a resposta é 404.
  if ((await papelDaTransacao(db)) !== 'adulto') throw new SoAdultoError()
  await exigeCriancaDaCasa(db, criancaId)
  await db.execute(sql`select set_config('app.current_user_id', ${criancaId}, true)`)
}

/** `POST /api/casa/criancas/:id/tarefas/:tarefaId/conclusoes` — o "Fiz" dela. */
export async function pedeConclusaoPelaCrianca(db: CasaDb, criancaId: string, tarefaId: string): Promise<Pedido> {
  await passaAIdentidadeParaACrianca(db, criancaId)
  return pedeConclusao(db, tarefaId)
}

/** `POST /api/casa/criancas/:id/recompensas/:recompensaId/trocas` — o "Trocar" dela. */
export async function pedeTrocaPelaCrianca(
  db: CasaDb,
  criancaId: string,
  recompensaId: string,
): Promise<PedidoDeTroca> {
  await passaAIdentidadeParaACrianca(db, criancaId)
  return pedeTroca(db, recompensaId)
}
