import { asc, eq } from 'drizzle-orm'
import type { CriarTarefa, EditarTarefa, Tarefa } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { colunasDaTarefa, leCasaDaIdentidade, tarefaAindaAparece } from '../casa/servico.js'
import { codigoPg } from '../db/erros.js'
import { exigeAdulto } from '../db/identidade.js'
import { moradores, tarefas } from '../db/schema.js'
import { ErroHttp } from '../erros.js'

/**
 * `42501` (insufficient_privilege) é como o Postgres reporta linha que a
 * policy recusou no `WITH CHECK` — aqui, um `responsavel_id` que não é morador
 * da casa (migration 0006). `23503` (foreign_key_violation) é o uuid que não
 * é morador de casa nenhuma. Os dois viram a MESMA resposta: distinguir
 * "existe, mas é de outra casa" de "não existe" diria a quem chuta uuids
 * quais são contas de verdade.
 */
const RECUSADO_PELA_POLICY = '42501'
const MORADOR_INEXISTENTE = '23503'

class ResponsavelInvalidoError extends ErroHttp {
  constructor() {
    super(422, 'RESPONSAVEL_INVALIDO', 'Esse morador não é da sua casa.')
  }
}

/**
 * Uma resposta para "não existe" e para "existe, mas é de outra casa": a
 * policy de `tarefas` esconde a segunda, então o serviço nem fica sabendo da
 * diferença — que é o ponto do ADR-0002. Um 403 aqui exigiria consultar por
 * fora da RLS para descobrir que a tarefa existe, e seria o oráculo que a
 * policy existe para não ser.
 */
export class TarefaNaoEncontradaError extends ErroHttp {
  constructor() {
    super(404, 'TAREFA_NAO_ENCONTRADA', 'Essa tarefa não existe mais.')
  }
}

class CriancaNoRodizioError extends ErroHttp {
  constructor() {
    super(
      422,
      'CRIANCA_FORA_DO_RODIZIO',
      'Criança não entra no rodízio. Dê a ela uma tarefa Fixa ou deixe a tarefa Aberta.',
    )
  }
}

/**
 * Criança fica com tarefa Fixa e pega Aberta, mas não entra na fila do rodízio
 * (ADR-0019, decisão 3). A policy de `tarefas` já recusa; a pergunta aqui é só
 * para a resposta dizer o motivo certo, e não "esse morador não é da casa".
 * O SELECT passa pela RLS: morador de outra casa volta vazio e segue para a
 * policy, que o recusa como antes.
 */
async function recusaCriancaNoRodizio(
  db: CasaDb,
  dados: Pick<CriarTarefa, 'modo' | 'responsavelId'>,
): Promise<void> {
  if (dados.modo !== 'rodizio' || !dados.responsavelId) return
  const [morador] = await db
    .select({ papel: moradores.papel })
    .from(moradores)
    .where(eq(moradores.id, dados.responsavelId))
  if (morador?.papel === 'crianca') throw new CriancaNoRodizioError()
}

class ObrigatoriaDeAdultoError extends ErroHttp {
  constructor() {
    super(
      422,
      'OBRIGATORIA_SO_DE_CRIANCA',
      'Tarefa obrigatória é de criança. Escolha uma criança ou desligue "Obrigatória".',
    )
  }
}

/**
 * Obrigatória é de criança (ADR-0030). A policy de `tarefas` (0020) já recusa;
 * a pergunta aqui é só para a resposta dizer o motivo certo, como em
 * `recusaCriancaNoRodizio`.
 */
async function recusaObrigatoriaDeAdulto(
  db: CasaDb,
  dados: Pick<CriarTarefa, 'obrigatoria' | 'responsavelId'>,
): Promise<void> {
  if (!dados.obrigatoria || !dados.responsavelId) return
  const [morador] = await db
    .select({ papel: moradores.papel })
    .from(moradores)
    .where(eq(moradores.id, dados.responsavelId))
  if (morador?.papel === 'adulto') throw new ObrigatoriaDeAdultoError()
}

/**
 * Traduz o que o banco recusou em resposta HTTP. Só os dois SQLSTATEs de
 * responsável; o resto sobe. Em particular `23514` (CHECK violado: aberta com
 * dono, bônus fora do rodízio) NÃO é traduzido de propósito — o schema zod
 * repete as duas regras com `refine`, então chegar ao CHECK significa que
 * contrato e migration divergiram, e isso é 500 para consertar, não 400
 * para o cliente contornar.
 */
function traduz(erro: unknown): unknown {
  const codigo = codigoPg(erro)
  if (codigo === RECUSADO_PELA_POLICY || codigo === MORADOR_INEXISTENTE) {
    return new ResponsavelInvalidoError()
  }
  return erro
}

/** O payload no formato da coluna: o prazo chega como texto ISO e o Drizzle grava `Date`. */
function paraColunas(dados: CriarTarefa) {
  return { ...dados, prazo: dados.prazo === null ? null : new Date(dados.prazo) }
}

/**
 * `GET /api/tarefas` — as tarefas da casa, na ordem em que nasceram. A tarefa
 * única já concluída não volta (ADR-0026).
 *
 * Sem `where`: quem escopa é a policy de SELECT (ADR-0002), como em
 * `leCasaPovoada`. A projeção é `colunasDaTarefa` e nada além — nenhuma
 * contagem de conclusões, nenhum "quem fez por último": tarefa não carrega
 * histórico por pessoa (ADR-0010). Sem casa, a policy devolve lista vazia.
 */
export async function listaTarefas(db: CasaDb): Promise<Tarefa[]> {
  return db.select(colunasDaTarefa).from(tarefas).where(tarefaAindaAparece).orderBy(asc(tarefas.criadoEm))
}

/**
 * `POST /api/tarefas`.
 *
 * `casa_id` sai da casa que a identidade enxerga — não do payload, que não
 * tem esse campo (`criarTarefaSchema`). Responsável de outra casa passa no
 * zod (ADR-0009: forma, não autoridade) e é recusado pela policy de INSERT;
 * não há `if` aqui conferindo se o morador é da casa, e a ausência é
 * deliberada: o `if` seria a checagem que se esquece no PATCH seguinte.
 */
export async function criaTarefa(db: CasaDb, dados: CriarTarefa): Promise<Tarefa> {
  // Explícito e antes do INSERT, como em `criaConvite`: sem casa, `casa_id`
  // seria NULL e a coluna NOT NULL estouraria com 23502 — erro de integridade
  // onde o que houve foi regra de negócio.
  const casa = await leCasaDaIdentidade(db)
  if (!casa) throw new ErroHttp(409, 'SEM_CASA', 'Primeiro crie ou entre numa casa. Depois dá para criar tarefas.')
  await exigeAdulto(db)
  await recusaCriancaNoRodizio(db, dados)
  await recusaObrigatoriaDeAdulto(db, dados)

  try {
    const [tarefa] = await db
      .insert(tarefas)
      .values({ casaId: casa.id, ...paraColunas(dados) })
      .returning(colunasDaTarefa)
    if (!tarefa) throw new Error('INSERT em tarefas não devolveu a linha')
    return tarefa
  } catch (erro) {
    throw traduz(erro)
  }
}

/**
 * `PATCH /api/tarefas/:id` — recebe o formulário INTEIRO (ver
 * `editarTarefaSchema`) e substitui todos os campos de uma vez.
 *
 * Sem `where casa_id = ...`: a policy de UPDATE (`USING casa_id =
 * casa_atual()`) é quem escopa, e zero linha atualizada é "não existe" para
 * quem pediu. O `WITH CHECK` da mesma policy recusa responsável de fora.
 */
export async function editaTarefa(db: CasaDb, id: string, dados: EditarTarefa): Promise<Tarefa> {
  await exigeAdulto(db)
  await recusaCriancaNoRodizio(db, dados)
  await recusaObrigatoriaDeAdulto(db, dados)
  let tarefa: Tarefa | undefined
  try {
    ;[tarefa] = await db
      .update(tarefas)
      .set(paraColunas(dados))
      .where(eq(tarefas.id, id))
      .returning(colunasDaTarefa)
  } catch (erro) {
    throw traduz(erro)
  }
  if (!tarefa) throw new TarefaNaoEncontradaError()
  return tarefa
}

/**
 * `DELETE /api/tarefas/:id`. As conclusões da tarefa saem por cascade — foi
 * decidido no schema (0007): não há o que ler de um histórico sem a tarefa.
 * Idempotente NÃO é: apagar duas vezes é 404 na segunda, porque a lista do
 * app precisa saber que a tarefa já não estava lá quando ela tentou.
 */
export async function apagaTarefa(db: CasaDb, id: string): Promise<void> {
  await exigeAdulto(db)
  const apagadas = await db.delete(tarefas).where(eq(tarefas.id, id)).returning({ id: tarefas.id })
  if (apagadas.length === 0) throw new TarefaNaoEncontradaError()
}
