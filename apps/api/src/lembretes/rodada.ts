import { and, eq, sql } from 'drizzle-orm'
import type pg from 'pg'
import type { CasaDb } from '../plugins/withUser.js'
import { situacaoDeHoje, tarefaAindaAparece, valeHoje } from '../casa/servico.js'
import { comIdentidade } from '../db/comIdentidade.js'
import { moradorDaTransacao } from '../db/identidade.js'
import { tarefas } from '../db/schema.js'
import type { Carteiro, LogDoCarteiro, Mensagem } from './carteiro.js'
import { avisoDePedido, lembreteDoDia } from './textos.js'

/**
 * Uma rodada do worker (ADR-0043), de minuto em minuto. Quem decide se é hora
 * são as funções `reserva_*` do banco (0031): silêncio à noite, um lembrete por
 * dia, pedidos juntos. Aqui só se conta e se manda.
 */
export type OpcoesDaRodada = {
  /** O pool do `casa_auth`: o único role que lê os aparelhos de todas as casas. */
  poolAuth: pg.Pool
  carteiro: Carteiro
  log: LogDoCarteiro
  agora?: Date
}

/**
 * As tarefas que hoje são com quem está na transação e ainda não foram feitas:
 * a vez no rodízio, a que tem dono, a da criança. Tarefa livre não conta, não
 * é de ninguém. Lida sob a RLS da própria pessoa.
 */
export async function contaMinhasDeHoje(db: CasaDb): Promise<number> {
  const [linha] = await db
    .select({ quantas: sql<number>`count(*)::int` })
    .from(tarefas)
    .where(
      and(
        eq(tarefas.responsavelId, moradorDaTransacao()),
        tarefaAindaAparece,
        valeHoje(),
        sql`${situacaoDeHoje(sql`${tarefas.id}`)} = 'livre'`,
      ),
    )
  return linha?.quantas ?? 0
}

export async function rodaLembretes({ poolAuth, carteiro, log, agora = new Date() }: OpcoesDaRodada): Promise<void> {
  const mensagens: Mensagem[] = []

  const { rows: doDia } = await poolAuth.query<{ token: string; morador_id: string }>(
    'select token, morador_id from reserva_lembretes_do_dia($1)',
    [agora],
  )
  // Dois celulares da mesma pessoa: conta uma vez só.
  const contas = new Map<string, number>()
  for (const moradorId of new Set(doDia.map((linha) => linha.morador_id))) {
    try {
      contas.set(moradorId, await comIdentidade(moradorId, contaMinhasDeHoje))
    } catch (erro) {
      log.error(`lembrete do dia: não deu para contar (${erro instanceof Error ? erro.message : 'erro'})`)
    }
  }
  for (const { token, morador_id } of doDia) {
    const quantas = contas.get(morador_id) ?? 0
    // Nada com a pessoa hoje: o melhor aviso é nenhum.
    if (quantas > 0) mensagens.push({ token, aviso: lembreteDoDia(quantas) })
  }

  const { rows: dosPedidos } = await poolAuth.query<{ token: string; quantos: number }>(
    'select token, quantos from reserva_avisos_de_pedido($1)',
    [agora],
  )
  for (const { token, quantos } of dosPedidos) mensagens.push({ token, aviso: avisoDePedido(quantos) })

  const sumiram = mensagens.length > 0 ? await carteiro.entrega(mensagens) : []
  sumiram.push(...(await carteiro.confere().catch((erro: unknown) => {
    log.error(`conferência dos avisos: ${erro instanceof Error ? erro.message : 'erro'}`)
    return []
  })))
  if (sumiram.length > 0) await poolAuth.query('select esquece_aparelhos($1)', [sumiram])
  if (mensagens.length > 0) log.info(`avisos: ${mensagens.length} mandados`)
}
