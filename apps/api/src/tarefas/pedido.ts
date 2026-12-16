import { and, asc, eq, sql } from 'drizzle-orm'
import type { EstadoDePedido, Pedido } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { exigeAdulto } from '../db/identidade.js'
import { pedidos, tarefas } from '../db/schema.js'
import { ErroHttp } from '../erros.js'
import { registraConclusao } from './conclusao.js'
import { TarefaNaoEncontradaError } from './servico.js'

/**
 * Pedidos da criança (ADR-0019). A criança conclui tarefa pedindo; um adulto
 * aprova (e só então a conclusão existe, com os pontos) ou recusa (e ela pode
 * pedir de novo no mesmo dia). Quem decide quem pode o quê são as policies de
 * 0011; este arquivo traduz as recusas em respostas que dizem o que houve.
 */

const JA_EXISTE = '23505'
const RECUSADO_PELA_POLICY = '42501'

const colunasDoPedido = {
  id: pedidos.id,
  tipo: pedidos.tipo,
  tarefaId: pedidos.tarefaId,
  criancaId: pedidos.criancaId,
  estado: pedidos.estado,
  criadoEm: pedidos.criadoEm,
  decididoEm: pedidos.decididoEm,
}

type LinhaDoPedido = {
  id: string
  tipo: 'concluir_tarefa' | 'trocar_recompensa'
  tarefaId: string | null
  criancaId: string
  estado: EstadoDePedido
  criadoEm: Date
  decididoEm: Date | null
}

function paraContrato(linha: LinhaDoPedido): Pedido {
  // Nesta fatia todo pedido é de concluir tarefa — o CHECK de 0011 garante
  // `tarefa_id` preenchido. Outro tipo aqui é contrato e migration divergindo.
  if (linha.tipo !== 'concluir_tarefa' || !linha.tarefaId) {
    throw new Error(`pedido ${linha.id} de tipo inesperado: ${linha.tipo}`)
  }
  return {
    id: linha.id,
    tipo: linha.tipo,
    tarefaId: linha.tarefaId,
    criancaId: linha.criancaId,
    estado: linha.estado,
    criadoEm: linha.criadoEm.toISOString(),
    decididoEm: linha.decididoEm?.toISOString() ?? null,
  }
}

export class PedidoNaoEncontradoError extends ErroHttp {
  constructor() {
    super(404, 'PEDIDO_NAO_ENCONTRADO', 'Esse pedido não existe na sua casa.')
  }
}

/**
 * O ramo da criança em `POST /api/tarefas/:id/conclusoes`: nada é concluído,
 * nasce um pedido pendente. Sem pontos aqui — pedido pendente não aparece em
 * soma nenhuma, porque soma só lê `conclusoes`.
 */
export async function pedeConclusao(db: CasaDb, tarefaId: string): Promise<Pedido> {
  // Tarefa de outra casa é invisível (policy de SELECT) e vira o mesmo 404 de
  // tarefa inexistente, como no `concluiTarefa` do adulto.
  const [tarefa] = await db.select({ id: tarefas.id }).from(tarefas).where(eq(tarefas.id, tarefaId))
  if (!tarefa) throw new TarefaNaoEncontradaError()

  try {
    // SQL cru com lista de colunas explícita, como `criaConvite` e o register:
    // o INSERT do Drizzle manda `default` para TODAS as colunas da tabela, e
    // casa_app só tem INSERT nas quatro que a criança escreve (0011) — o
    // `default` numa coluna sem grant já é recusado como falta de privilégio.
    const { rows } = await db.execute<{
      id: string
      tipo: LinhaDoPedido['tipo']
      tarefa_id: string | null
      crianca_id: string
      estado: EstadoDePedido
      criado_em: Date | string
      decidido_em: Date | string | null
    }>(sql`
      insert into ${pedidos} ("casa_id", "crianca_id", "tipo", "tarefa_id")
      values (
        casa_atual(),
        nullif(current_setting('app.current_user_id', true), '')::uuid,
        'concluir_tarefa',
        ${tarefaId}
      )
      returning id, tipo, tarefa_id, crianca_id, estado, criado_em, decidido_em
    `)
    const linha = rows[0]
    if (!linha) throw new Error('INSERT em pedidos não devolveu a linha')
    return paraContrato({
      id: linha.id,
      tipo: linha.tipo,
      tarefaId: linha.tarefa_id,
      criancaId: linha.crianca_id,
      estado: linha.estado,
      criadoEm: new Date(linha.criado_em),
      decididoEm: linha.decidido_em === null ? null : new Date(linha.decidido_em),
    })
  } catch (erro) {
    const codigo = codigoPg(erro)
    if (codigo === JA_EXISTE) {
      throw new ErroHttp(
        409,
        'JA_PEDIU_HOJE',
        'Você já avisou que fez essa tarefa hoje. Agora é com um adulto.',
      )
    }
    if (codigo === RECUSADO_PELA_POLICY) {
      // A tarefa existe e é da casa, então o que a policy recusou é a tarefa
      // não ser dela: Fixo de outra pessoa ou a vez de outra pessoa no rodízio.
      throw new ErroHttp(403, 'TAREFA_DE_OUTRA_PESSOA', 'Essa tarefa é de outra pessoa da casa.')
    }
    throw erro
  }
}

/**
 * `GET /api/pedidos` — adulto vê os da casa, criança vê os dela (policy). Do
 * mais antigo para o mais novo: quem espera há mais tempo aparece primeiro.
 */
export async function listaPedidos(db: CasaDb, estado?: EstadoDePedido): Promise<Pedido[]> {
  const linhas = await db
    .select(colunasDoPedido)
    .from(pedidos)
    .where(estado ? eq(pedidos.estado, estado) : undefined)
    .orderBy(asc(pedidos.criadoEm), asc(pedidos.id))
  return linhas.map(paraContrato)
}

/**
 * Passa o pedido de `pendente` para a decisão. O `where estado = 'pendente'` é
 * o que serializa dois adultos decidindo juntos: o segundo espera o lock da
 * linha, reavalia o WHERE, não acha mais nada pendente e cai no 409.
 */
async function decide(db: CasaDb, id: string, estado: 'aprovado' | 'recusado'): Promise<LinhaDoPedido> {
  await exigeAdulto(db)

  const [linha] = await db
    .update(pedidos)
    .set({
      estado,
      decididoPor: sql`nullif(current_setting('app.current_user_id', true), '')::uuid`,
      decididoEm: sql`now()`,
    })
    .where(and(eq(pedidos.id, id), eq(pedidos.estado, 'pendente')))
    .returning(colunasDoPedido)

  if (linha) return linha

  const [existente] = await db.select({ id: pedidos.id }).from(pedidos).where(eq(pedidos.id, id))
  if (!existente) throw new PedidoNaoEncontradoError()
  throw new ErroHttp(409, 'PEDIDO_JA_DECIDIDO', 'Outro adulto já respondeu esse pedido.')
}

/**
 * `POST /api/pedidos/:id/aprovacao` — aprova e grava a conclusão em nome da
 * criança, na mesma transação: ou as duas coisas acontecem, ou nenhuma. Os
 * pontos são os da tarefa no momento da aprovação.
 */
export async function aprovaPedido(db: CasaDb, id: string): Promise<Pedido> {
  const linha = await decide(db, id, 'aprovado')
  if (!linha.tarefaId) throw new Error(`pedido ${linha.id} sem tarefa`)
  await registraConclusao(db, linha.tarefaId, { moradorId: linha.criancaId, pedidoId: linha.id })
  return paraContrato(linha)
}

/** `POST /api/pedidos/:id/recusa` — sem conclusão; a criança pode pedir de novo hoje. */
export async function recusaPedido(db: CasaDb, id: string): Promise<Pedido> {
  return paraContrato(await decide(db, id, 'recusado'))
}
