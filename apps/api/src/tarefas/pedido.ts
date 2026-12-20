import { and, asc, eq, sql } from 'drizzle-orm'
import type { EstadoDePedido, Pedido, PedidoDeTroca } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { exigeAdulto } from '../db/identidade.js'
import { pedidos, recompensas, tarefas } from '../db/schema.js'
import { ErroHttp } from '../erros.js'
import { erroDaTroca, travaTrocasDaCrianca } from '../recompensas/servico.js'
import { somaDosUsos, TrocaNaoEncontradaError, usoParaContrato } from '../recompensas/uso.js'
import {
  leSituacaoDeHoje,
  recusaUnicaJaFeita,
  registraConclusao,
  TarefaJaFeitaHojeError,
  travaATarefaDoDia,
} from './conclusao.js'
import { TarefaNaoEncontradaError } from './servico.js'

/**
 * Pedidos da criança (ADR-0019). A criança conclui tarefa pedindo; um adulto
 * aprova (e só então a conclusão existe, com os pontos) ou recusa (e ela pode
 * pedir de novo no mesmo dia). Troca de pontos por recompensa (ADR-0022) é o
 * outro tipo de pedido: nasce em `recompensas/servico.ts` e é decidida aqui.
 * Quem decide quem pode o quê são as policies de 0011 e 0014; este arquivo
 * traduz as recusas em respostas que dizem o que houve.
 */

const JA_EXISTE = '23505'
const RECUSADO_PELA_POLICY = '42501'

const colunasDoPedido = {
  id: pedidos.id,
  tipo: pedidos.tipo,
  tarefaId: pedidos.tarefaId,
  recompensaId: pedidos.recompensaId,
  custo: pedidos.custo,
  minutos: pedidos.minutos,
  criancaId: pedidos.criancaId,
  estado: pedidos.estado,
  criadoEm: pedidos.criadoEm,
  decididoEm: pedidos.decididoEm,
}

type LinhaDoPedido = {
  id: string
  tipo: 'concluir_tarefa' | 'trocar_recompensa'
  tarefaId: string | null
  recompensaId: string | null
  custo: number | null
  minutos: number | null
  /** Só na troca: o título atual da recompensa (o custo é o do pedido). */
  titulo?: string | null
  criancaId: string
  estado: EstadoDePedido
  criadoEm: Date
  decididoEm: Date | null
}

type SomaDoUso = Parameters<typeof usoParaContrato>[1]

/**
 * `soma`: o tempo já usado da troca (ADR-0034). Só a liberada leva `uso`; sem
 * soma, nada foi usado ainda.
 */
function paraContrato(linha: LinhaDoPedido, soma?: SomaDoUso): Pedido {
  const base = {
    id: linha.id,
    criancaId: linha.criancaId,
    estado: linha.estado,
    criadoEm: linha.criadoEm.toISOString(),
    decididoEm: linha.decididoEm?.toISOString() ?? null,
  }
  // O CHECK `pedido_tem_o_alvo_do_tipo` (0014) garante o alvo de cada tipo;
  // faltar aqui é contrato e migration divergindo.
  if (linha.tipo === 'concluir_tarefa' && linha.tarefaId) {
    return { ...base, tipo: 'concluir_tarefa', tarefaId: linha.tarefaId }
  }
  // Troca sem minutos é recompensa sem tempo (0019): só a permissão.
  if (linha.tipo === 'trocar_recompensa' && linha.recompensaId && linha.custo) {
    return {
      ...base,
      tipo: 'trocar_recompensa',
      recompensaId: linha.recompensaId,
      titulo: linha.titulo ?? '',
      custo: linha.custo,
      minutos: linha.minutos,
      uso: linha.estado === 'aprovado' ? usoParaContrato(linha.minutos, soma) : null,
    }
  }
  throw new Error(`pedido ${linha.id} sem o alvo do tipo ${linha.tipo}`)
}

export class PedidoNaoEncontradoError extends ErroHttp {
  constructor() {
    super(404, 'PEDIDO_NAO_ENCONTRADO', 'Esse pedido não existe na sua casa.')
  }
}

function jaPediu(): ErroHttp {
  return new ErroHttp(409, 'JA_PEDIU_HOJE', 'Você já avisou que fez essa tarefa. Agora é com um adulto.')
}

/**
 * O ramo da criança em `POST /api/tarefas/:id/conclusoes`: nada é concluído,
 * nasce um pedido pendente. Sem pontos aqui — pedido pendente não aparece em
 * soma nenhuma, porque soma só lê `conclusoes`.
 */
export async function pedeConclusao(db: CasaDb, tarefaId: string): Promise<Pedido> {
  // Tarefa de outra casa é invisível (policy de SELECT) e vira o mesmo 404 de
  // tarefa inexistente, como no `concluiTarefa` do adulto.
  const [tarefa] = await db
    .select({ id: tarefas.id, recorrencia: tarefas.recorrencia })
    .from(tarefas)
    .where(eq(tarefas.id, tarefaId))
  if (!tarefa) throw new TarefaNaoEncontradaError()
  await travaATarefaDoDia(db, tarefaId)
  // Única que alguém já fez não vira pedido: o adulto não teria o que aprovar.
  if (tarefa.recorrencia === 'unica') await recusaUnicaJaFeita(db, tarefaId)
  // Nem recorrente que alguém já fez hoje (ADR-0028). Pedido dela mesma ainda
  // pendente, de outro dia, também não: o de hoje o índice único já pega.
  const hoje = await leSituacaoDeHoje(db, tarefaId)
  if (hoje === 'feita') throw new TarefaJaFeitaHojeError()
  if (hoje === 'esperando') throw jaPediu()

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
      recompensaId: null,
      custo: null,
      minutos: null,
      criancaId: linha.crianca_id,
      estado: linha.estado,
      criadoEm: new Date(linha.criado_em),
      decididoEm: linha.decidido_em === null ? null : new Date(linha.decidido_em),
    })
  } catch (erro) {
    const codigo = codigoPg(erro)
    if (codigo === JA_EXISTE) throw jaPediu()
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
    .select({ ...colunasDoPedido, titulo: recompensas.titulo })
    .from(pedidos)
    .leftJoin(recompensas, eq(recompensas.id, pedidos.recompensaId))
    .where(estado ? eq(pedidos.estado, estado) : undefined)
    .orderBy(asc(pedidos.criadoEm), asc(pedidos.id))
  const liberadas = linhas
    .filter((linha) => linha.tipo === 'trocar_recompensa' && linha.estado === 'aprovado')
    .map((linha) => linha.id)
  const somas = await somaDosUsos(db, liberadas)
  return linhas.map((linha) => paraContrato(linha, somas.get(linha.id)))
}

/**
 * Uma troca, com o tempo dela (ADR-0034) — a resposta de Começar e Pausar.
 * A RLS de `pedidos` decide quem enxerga: a criança, só as dela.
 */
export async function leTroca(db: CasaDb, id: string): Promise<PedidoDeTroca> {
  const [linha] = await db
    .select({ ...colunasDoPedido, titulo: recompensas.titulo })
    .from(pedidos)
    .leftJoin(recompensas, eq(recompensas.id, pedidos.recompensaId))
    .where(and(eq(pedidos.id, id), eq(pedidos.tipo, 'trocar_recompensa')))
  if (!linha) throw new TrocaNaoEncontradaError()
  const somas = await somaDosUsos(db, [linha.id])
  const troca = paraContrato(linha, somas.get(linha.id))
  if (troca.tipo !== 'trocar_recompensa') throw new Error(`pedido ${id} não é troca`)
  return troca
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
 * `POST /api/pedidos/:id/aprovacao`.
 *
 * Conclusão: aprova e grava a conclusão em nome da criança, na mesma
 * transação — ou as duas coisas acontecem, ou nenhuma. Os pontos são os da
 * tarefa no momento da aprovação.
 *
 * Troca: aprovar é o débito; não há outra escrita. Antes, trava as trocas
 * daquela criança, para duas aprovações juntas não lerem o mesmo saldo; o
 * trigger recusa se o saldo não cobre mais (outra troca foi liberada antes).
 */
export async function aprovaPedido(db: CasaDb, id: string): Promise<Pedido> {
  await exigeAdulto(db)
  const [alvo] = await db
    .select({ tipo: pedidos.tipo, criancaId: pedidos.criancaId })
    .from(pedidos)
    .where(eq(pedidos.id, id))
  if (!alvo) throw new PedidoNaoEncontradoError()

  if (alvo.tipo === 'trocar_recompensa') {
    await travaTrocasDaCrianca(db, alvo.criancaId)
    try {
      return paraContrato(await comTitulo(db, await decide(db, id, 'aprovado')))
    } catch (erro) {
      throw erroDaTroca(erro) ?? erro
    }
  }

  const linha = await decide(db, id, 'aprovado')
  if (!linha.tarefaId) throw new Error(`pedido ${linha.id} sem tarefa`)
  await registraConclusao(db, linha.tarefaId, { moradorId: linha.criancaId, pedidoId: linha.id })
  return paraContrato(linha)
}

async function comTitulo(db: CasaDb, linha: LinhaDoPedido): Promise<LinhaDoPedido> {
  if (!linha.recompensaId) return linha
  const [recompensa] = await db
    .select({ titulo: recompensas.titulo })
    .from(recompensas)
    .where(eq(recompensas.id, linha.recompensaId))
  return { ...linha, titulo: recompensa?.titulo ?? null }
}

/**
 * `POST /api/pedidos/:id/recusa` — sem conclusão e sem débito; a criança pode
 * pedir de novo.
 */
export async function recusaPedido(db: CasaDb, id: string): Promise<Pedido> {
  return paraContrato(await comTitulo(db, await decide(db, id, 'recusado')))
}
