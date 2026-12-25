import { asc, eq, sql, sum, type SQL } from 'drizzle-orm'
import { pontosDaTarefa, type Conclusao, type PontosDaCasa, type SituacaoDeHoje } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { moradorDaTransacao } from '../db/identidade.js'
import { conclusoes, moradores, tarefas } from '../db/schema.js'
import { ErroHttp } from '../erros.js'
import { proximoDaVez } from './rodizio.js'
import { TarefaNaoEncontradaError } from './servico.js'
import { bonusAutomatico, situacaoDeHoje, valorDoBonus } from '../casa/servico.js'

/**
 * `POST /api/tarefas/:id/conclusoes` — alguém da casa fez a tarefa.
 *
 * Três passos na transação do `withUser`, que commita inteira ou não aconteceu:
 *
 *   1. trava a tarefa (`FOR UPDATE`) — duas pessoas concluindo o mesmo rodízio
 *      ao mesmo tempo passam a vez DUAS vezes, uma depois da outra, em vez de
 *      as duas lerem o mesmo responsável e a fila andar uma casa só;
 *   2. registra a conclusão com os pontos calculados AQUI (`pontosDaTarefa`),
 *      em nome da identidade da transação — o payload não tem campo de pontos
 *      nem de autor, e a policy de 0007 recusaria outro autor de qualquer jeito;
 *   3. em Rodízio, passa a vez (`proximoDaVez`). Fixo e Aberta não mexem no
 *      responsável: Fixo tem dono, Aberta não tem ninguém.
 *
 * Qualquer pessoa da casa conclui qualquer tarefa — inclusive a que é da vez
 * de outra. Cobrir o par é o comportamento que o produto quer, e os pontos vão
 * para quem fez. O bônus da tarefa detestada também: é atributo da tarefa
 * (ADR-0010), e quem encarou o banheiro foi quem concluiu.
 *
 * Tarefa de outra casa não aparece no SELECT (policy), e por isso é 404 — a
 * mesma resposta de tarefa inexistente.
 */
export class TarefaUnicaJaFeitaError extends ErroHttp {
  constructor() {
    super(409, 'TAREFA_UNICA_JA_FEITA', 'Essa tarefa era de uma vez só, e alguém já fez.')
  }
}

/**
 * Tarefa única só se conclui uma vez (ADR-0026). Basta existir uma linha em
 * `conclusoes` da tarefa — quem fez não entra na pergunta. Chamada com a
 * tarefa já travada (`FOR UPDATE`), duas conclusões juntas da mesma única
 * esperam uma pela outra e a segunda cai aqui.
 */
export async function recusaUnicaJaFeita(db: CasaDb, tarefaId: string): Promise<void> {
  const { rows } = await db.execute<{ feita: boolean }>(
    sql`select exists (select 1 from ${conclusoes} where ${conclusoes.tarefaId} = ${tarefaId}) as feita`,
  )
  if (rows[0]?.feita) throw new TarefaUnicaJaFeitaError()
}

export class TarefaJaFeitaHojeError extends ErroHttp {
  constructor() {
    super(409, 'TAREFA_JA_FEITA_HOJE', 'Alguém já fez essa tarefa hoje. No próximo dia dela, ela volta.')
  }
}

export class TarefaEsperandoConfirmarError extends ErroHttp {
  constructor() {
    super(
      409,
      'TAREFA_ESPERANDO_CONFIRMAR',
      'Já avisaram que fizeram essa tarefa. Falta um adulto confirmar em "Para confirmar".',
    )
  }
}

/**
 * Serializa tudo o que conclui ou pede conclusão da MESMA tarefa (ADR-0028).
 * O adulto já trava a linha com `FOR UPDATE`, mas a criança não tem UPDATE em
 * `tarefas` e não consegue; o advisory lock é a trava que os dois pegam. Some
 * no fim da transação.
 */
export async function travaATarefaDoDia(db: CasaDb, tarefaId: string): Promise<void> {
  await db.execute(sql`select pg_advisory_xact_lock(hashtextextended('tarefa:' || ${tarefaId}::text, 0))`)
}

/** Como a tarefa está hoje, lida sob a RLS de quem pergunta. */
export async function leSituacaoDeHoje(db: CasaDb, tarefaId: string): Promise<SituacaoDeHoje> {
  const { rows } = await db.execute<{ hoje: SituacaoDeHoje }>(
    sql`select ${situacaoDeHoje(tarefaId)} as hoje`,
  )
  return rows[0]?.hoje ?? 'livre'
}

export async function concluiTarefa(db: CasaDb, tarefaId: string): Promise<Conclusao> {
  return registraConclusao(db, tarefaId, { moradorId: moradorDaTransacao(), pedidoId: null })
}

/**
 * Quem leva os pontos de uma conclusão: a identidade (adulto concluindo) ou a
 * criança cujo pedido um adulto acabou de aprovar (ADR-0019). Nos dois casos a
 * policy de INSERT de 0011 confere — o segundo só passa com `pedidoId` de um
 * pedido aprovado por quem está gravando, da mesma tarefa e da mesma criança.
 */
export interface AutorDaConclusao {
  moradorId: SQL<string> | string
  pedidoId: string | null
}

/** Os três passos de `concluiTarefa`, com o autor como parâmetro. */
export async function registraConclusao(
  db: CasaDb,
  tarefaId: string,
  autor: AutorDaConclusao,
): Promise<Conclusao> {
  const [tarefa] = await db
    .select({
      casaId: tarefas.casaId,
      peso: tarefas.peso,
      modo: tarefas.modo,
      responsavelId: tarefas.responsavelId,
      bonusDetestada: tarefas.bonusDetestada,
      bonusAutomatico: bonusAutomatico(),
      valorDoBonus: valorDoBonus(),
      recorrencia: tarefas.recorrencia,
    })
    .from(tarefas)
    .where(eq(tarefas.id, tarefaId))
    .for('update')

  if (!tarefa) throw new TarefaNaoEncontradaError()
  await travaATarefaDoDia(db, tarefaId)
  if (tarefa.recorrencia === 'unica') await recusaUnicaJaFeita(db, tarefaId)

  // Uma vez por dia (ADR-0028). O adulto concluindo direto também não passa
  // por cima de um pedido de criança esperando: ele confirma o pedido, e os
  // pontos vão para quem fez. A aprovação de um pedido só cai se já foi feita.
  const hoje = await leSituacaoDeHoje(db, tarefaId)
  if (hoje === 'feita') throw new TarefaJaFeitaHojeError()
  if (hoje === 'esperando' && autor.pedidoId === null) throw new TarefaEsperandoConfirmarError()

  const [conclusao] = await db
    .insert(conclusoes)
    .values({
      tarefaId,
      casaId: tarefa.casaId,
      moradorId: autor.moradorId,
      pedidoId: autor.pedidoId,
      pontos: pontosDaTarefa(tarefa),
    })
    .returning({
      id: conclusoes.id,
      tarefaId: conclusoes.tarefaId,
      pontos: conclusoes.pontos,
      concluidaEm: conclusoes.concluidaEm,
    })

  if (!conclusao) throw new Error('INSERT em conclusoes não devolveu a linha')

  if (tarefa.modo === 'rodizio') {
    // A ordem da fila é a de entrada na casa; `id` desempata quem entrou no
    // mesmo instante, para a fila não mudar de uma leitura para a outra.
    // Só adultos: criança não entra no rodízio (ADR-0019, decisão 3) — a vez
    // dela seria uma vez que ela não pode cumprir sem um adulto confirmar.
    const fila = await db
      .select({ id: moradores.id })
      .from(moradores)
      .where(eq(moradores.papel, 'adulto'))
      .orderBy(asc(moradores.criadoEm), asc(moradores.id))

    const proximo = proximoDaVez(
      fila.map((morador) => morador.id),
      tarefa.responsavelId,
    )
    await db.update(tarefas).set({ responsavelId: proximo }).where(eq(tarefas.id, tarefaId))
  }

  return { ...conclusao, concluidaEm: conclusao.concluidaEm.toISOString() }
}

/**
 * `GET /api/casa/pontos` — as DUAS leituras que `conclusoes` serve, e só elas:
 * a soma das linhas de quem pergunta ("sua parte") e a soma da casa.
 *
 * Nenhuma soma por morador além da própria, nenhum agrupamento, nenhuma
 * ordenação: "quanto o Caio fez" não tem caminho de leitura, nem para o
 * próprio app (ADR-0010). A soma da casa não precisa de `where` — a policy de
 * SELECT já escopa por `casa_atual()`. Sem casa, as duas são zero.
 *
 * `sum` chega do driver como texto (numeric) ou `null` sem linhas.
 */
export async function lePontosDaCasa(db: CasaDb): Promise<PontosDaCasa> {
  const [[minha], [casa]] = await Promise.all([
    db
      .select({ pontos: sum(conclusoes.pontos) })
      .from(conclusoes)
      .where(eq(conclusoes.moradorId, moradorDaTransacao())),
    db.select({ pontos: sum(conclusoes.pontos) }).from(conclusoes),
  ])

  return { suaParte: Number(minha?.pontos ?? 0), total: Number(casa?.pontos ?? 0) }
}
