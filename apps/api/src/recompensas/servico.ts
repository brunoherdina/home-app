import { and, asc, eq, isNull, sql, type SQL } from 'drizzle-orm'
import type { CriarRecompensa, EditarRecompensa, PedidoDeTroca, Recompensa, Saldo } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { exigeCriancaDaCasa } from '../casa/crianca.js'
import { codigoPg } from '../db/erros.js'
import { exigeAdulto, moradorDaTransacao, papelDaTransacao } from '../db/identidade.js'
import { recompensas } from '../db/schema.js'
import { ErroHttp } from '../erros.js'

/**
 * Recompensas e trocas da criança (ADR-0022). A criança troca pontos por tempo
 * numa atividade, e um adulto libera.
 *
 * O saldo não existe em tabela nenhuma: é sempre os pontos das conclusões da
 * criança menos o custo das trocas liberadas. Quem garante que ele nunca fica
 * negativo é o trigger `saldo_cobre_a_troca` (0014); este arquivo só lê e
 * traduz a recusa.
 */

const RECUSADO_PELA_POLICY = '42501'
const SALDO_NAO_COBRE = '23514'

export class RecompensaNaoEncontradaError extends ErroHttp {
  constructor() {
    super(404, 'RECOMPENSA_NAO_ENCONTRADA', 'Essa recompensa não existe na sua casa.')
  }
}

export class SaldoInsuficienteError extends ErroHttp {
  constructor() {
    super(409, 'SALDO_INSUFICIENTE', 'Ainda faltam pontos para essa troca.')
  }
}

export class LimiteDoDiaError extends ErroHttp {
  constructor() {
    super(409, 'LIMITE_DO_DIA', 'Hoje já não dá para gastar tantos pontos. Amanhã tem mais.')
  }
}

export class ObrigatoriasAntesDaTrocaError extends ErroHttp {
  constructor() {
    super(409, 'OBRIGATORIAS_ANTES_DA_TROCA', 'Primeiro as tarefas obrigatórias de hoje, depois a troca.')
  }
}

/** O nome da constraint de uma recusa 23514, ou `undefined`. */
function constraintDaRecusa(erro: unknown): unknown {
  if (codigoPg(erro) !== SALDO_NAO_COBRE) return undefined
  return (
    (erro as { constraint?: unknown } | null)?.constraint ??
    (erro as { cause?: { constraint?: unknown } } | null)?.cause?.constraint
  )
}

/**
 * As três recusas do trigger da troca (0021, ADR-0031) em resposta HTTP: as
 * obrigatórias de hoje, o limite do dia e o saldo. Outra coisa volta
 * `undefined` e sobe como veio.
 */
export function erroDaTroca(erro: unknown): ErroHttp | undefined {
  switch (constraintDaRecusa(erro)) {
    case 'saldo_cobre_a_troca':
      return new SaldoInsuficienteError()
    case 'limite_do_dia':
      return new LimiteDoDiaError()
    case 'obrigatorias_antes_da_troca':
      return new ObrigatoriasAntesDaTrocaError()
    default:
      return undefined
  }
}

/**
 * A recusa do trigger chega como 23514 com o nome `saldo_cobre_a_troca`. Os
 * CHECKs da tabela também são 23514, então o nome da constraint é o que separa
 * "faltam pontos" de "dado inválido".
 */
export function ehFaltaDeSaldo(erro: unknown): boolean {
  if (codigoPg(erro) !== SALDO_NAO_COBRE) return false
  const constraint =
    (erro as { constraint?: unknown } | null)?.constraint ??
    (erro as { cause?: { constraint?: unknown } } | null)?.cause?.constraint
  return constraint === 'saldo_cobre_a_troca'
}

/**
 * Trava as trocas de UMA criança até o fim da transação. Duas aprovações ao
 * mesmo tempo leriam o mesmo saldo e as duas passariam; com a trava, a segunda
 * espera a primeira e o trigger dela já enxerga a troca liberada.
 *
 * Trava de aviso e não `select ... for update` na criança: o adulto não tem
 * UPDATE na linha de outro morador, e o `for update` exige esse privilégio.
 */
export async function travaTrocasDaCrianca(db: CasaDb, criancaId: SQL | string): Promise<void> {
  await db.execute(sql`select pg_advisory_xact_lock(hashtextextended('saldo:' || ${criancaId}::text, 0))`)
}

const colunasDaRecompensa = {
  id: recompensas.id,
  titulo: recompensas.titulo,
  minutos: recompensas.minutos,
  custo: recompensas.custo,
  ativa: recompensas.ativa,
}

/**
 * `GET /api/recompensas` — a criança vê só as ativas; o adulto, todas menos as
 * removidas. A removida continua na tabela (o pedido aponta para ela), mas não
 * aparece em lista nenhuma.
 */
export async function listaRecompensas(db: CasaDb): Promise<Recompensa[]> {
  const soAtivas = (await papelDaTransacao(db)) === 'crianca'
  return db
    .select(colunasDaRecompensa)
    .from(recompensas)
    .where(and(isNull(recompensas.removidaEm), soAtivas ? eq(recompensas.ativa, true) : undefined))
    .orderBy(asc(recompensas.custo), asc(recompensas.titulo), asc(recompensas.id))
}

/** `POST /api/recompensas` (adulto). */
export async function criaRecompensa(db: CasaDb, dados: CriarRecompensa): Promise<Recompensa> {
  await exigeAdulto(db)
  // SQL cru com lista de colunas explícita: casa_app só tem INSERT nas quatro
  // que o adulto escreve, e o INSERT do Drizzle manda `default` para todas.
  const { rows } = await db.execute<Recompensa>(sql`
    insert into ${recompensas} ("casa_id", "titulo", "minutos", "custo")
    values (casa_atual(), ${dados.titulo}, ${dados.minutos ?? null}, ${dados.custo})
    returning id, titulo, minutos, custo, ativa
  `)
  const linha = rows[0]
  if (!linha) throw new Error('INSERT em recompensas não devolveu a linha')
  return linha
}

/**
 * `PATCH /api/recompensas/:id` (adulto). Mudar o custo ou o tempo não mexe em
 * troca já pedida: o pedido guarda o custo e os minutos do momento em que foi
 * feito. O título é o único que acompanha (o pedido lê o atual). Removida não
 * se edita: a policy de UPDATE (0019) nem enxerga a linha.
 */
export async function editaRecompensa(db: CasaDb, id: string, dados: EditarRecompensa): Promise<Recompensa> {
  await exigeAdulto(db)
  const [linha] = await db
    .update(recompensas)
    .set(dados)
    .where(and(eq(recompensas.id, id), isNull(recompensas.removidaEm)))
    .returning(colunasDaRecompensa)
  if (!linha) throw new RecompensaNaoEncontradaError()
  return linha
}

/**
 * `DELETE /api/recompensas/:id` (adulto). Não apaga a linha: marca
 * `removida_em` e desativa, e a recompensa some das duas listas.
 *
 * O que fica como estava, de propósito:
 * - troca já liberada: é o histórico do saldo, e o saldo não muda;
 * - troca pendente: continua em "Para confirmar" com o preço do pedido, para um
 *   adulto liberar ou recusar. Recusar devolve a reserva, como sempre. Remover
 *   não decide pela criança em silêncio.
 */
export async function removeRecompensa(db: CasaDb, id: string): Promise<void> {
  await exigeAdulto(db)
  const { rows } = await db.execute<{ id: string }>(sql`
    update ${recompensas} set "ativa" = false, "removida_em" = now()
    where "id" = ${id} and "removida_em" is null
    returning id
  `)
  if (rows.length === 0) throw new RecompensaNaoEncontradaError()
}

type LinhaDaTroca = {
  id: string
  crianca_id: string
  recompensa_id: string
  titulo: string
  custo: number
  minutos: number | null
  estado: PedidoDeTroca['estado']
  criado_em: Date | string
  decidido_em: Date | string | null
}

/**
 * `POST /api/recompensas/:id/trocas` (criança) — nasce um pedido pendente. O
 * custo e os minutos vêm da recompensa, lidos pelo próprio INSERT: a criança
 * não manda preço, e a policy confere que o trio bate com uma recompensa ativa.
 * O trigger recusa se o saldo, já descontadas as trocas pendentes, não cobre.
 */
export async function pedeTroca(db: CasaDb, recompensaId: string): Promise<PedidoDeTroca> {
  if ((await papelDaTransacao(db)) !== 'crianca') {
    throw new ErroHttp(403, 'SO_CRIANCA', 'Quem troca pontos são as crianças.')
  }
  const [recompensa] = await db
    .select({ id: recompensas.id, ativa: recompensas.ativa, removidaEm: recompensas.removidaEm })
    .from(recompensas)
    .where(eq(recompensas.id, recompensaId))
  if (!recompensa || !recompensa.ativa || recompensa.removidaEm) throw new RecompensaNaoEncontradaError()

  await travaTrocasDaCrianca(db, moradorDaTransacao())
  try {
    const { rows } = await db.execute<LinhaDaTroca>(sql`
      with nova as (
        insert into pedidos ("casa_id", "crianca_id", "tipo", "recompensa_id", "custo", "minutos")
        select casa_atual(), ${moradorDaTransacao()}, 'trocar_recompensa', r.id, r.custo, r.minutos
        from ${recompensas} r
        where r.id = ${recompensaId} and r.ativa and r.removida_em is null
        returning id, crianca_id, recompensa_id, custo, minutos, estado, criado_em, decidido_em
      )
      select nova.*, ${recompensas.titulo} as titulo
      from nova join ${recompensas} on ${recompensas.id} = nova.recompensa_id
    `)
    const linha = rows[0]
    if (!linha) throw new RecompensaNaoEncontradaError()
    return trocaParaContrato(linha)
  } catch (erro) {
    const daTroca = erroDaTroca(erro)
    if (daTroca) throw daTroca
    if (codigoPg(erro) === RECUSADO_PELA_POLICY) throw new RecompensaNaoEncontradaError()
    throw erro
  }
}

function trocaParaContrato(linha: LinhaDaTroca): PedidoDeTroca {
  return {
    id: linha.id,
    tipo: 'trocar_recompensa',
    criancaId: linha.crianca_id,
    recompensaId: linha.recompensa_id,
    titulo: linha.titulo,
    custo: Number(linha.custo),
    minutos: linha.minutos === null ? null : Number(linha.minutos),
    estado: linha.estado,
    criadoEm: new Date(linha.criado_em).toISOString(),
    decididoEm: linha.decidido_em === null ? null : new Date(linha.decidido_em).toISOString(),
    // Pedido recém-nascido é pendente: ainda não há tempo para usar (ADR-0034).
    uso: null,
  }
}

/**
 * O saldo de UMA criança no período de hoje (ADR-0032): pontos das conclusões
 * confirmadas desde a última virada menos o custo das trocas liberadas que
 * foram pedidas nesse período. Pendente não desconta aqui — é reserva, e o
 * app desconta na hora de mostrar o botão. O período vem de
 * `periodo_dos_pontos` (0022), a mesma conta do trigger da troca.
 */
async function saldoDe(db: CasaDb, criancaId: SQL | string): Promise<Saldo> {
  const { rows } = await db.execute<{ saldo: string | number }>(sql`
    with periodo as (
      select p.inicio, p.fim
        from periodo_dos_pontos(${criancaId}::uuid, (now() at time zone 'America/Sao_Paulo')::date) p
    )
    select
      coalesce((
        select sum(c.pontos) from conclusoes c, periodo
        where c.morador_id = ${criancaId}::uuid
          and (periodo.inicio is null or (c.concluida_em at time zone 'America/Sao_Paulo')::date >= periodo.inicio)
          and (periodo.fim is null or (c.concluida_em at time zone 'America/Sao_Paulo')::date < periodo.fim)
      ), 0)
      - coalesce((
          select sum(p.custo) from pedidos p, periodo
          where p.crianca_id = ${criancaId}::uuid and p.tipo = 'trocar_recompensa' and p.estado = 'aprovado'
            and (periodo.inicio is null or (p.criado_em at time zone 'America/Sao_Paulo')::date >= periodo.inicio)
            and (periodo.fim is null or (p.criado_em at time zone 'America/Sao_Paulo')::date < periodo.fim)
        ), 0) as saldo
  `)
  // O trigger impede liberar além do que ela ganhou; o max é só para um dado
  // corrompido à mão não virar um número negativo na tela de uma criança.
  return { saldo: Math.max(0, Number(rows[0]?.saldo ?? 0)) }
}

/** `GET /api/eu/saldo` — só a criança, e só o dela. */
export async function leMeuSaldo(db: CasaDb): Promise<Saldo> {
  if ((await papelDaTransacao(db)) !== 'crianca') {
    throw new ErroHttp(403, 'SO_CRIANCA', 'Só as crianças têm saldo de pontos.')
  }
  return saldoDe(db, moradorDaTransacao())
}

/**
 * `GET /api/casa/criancas/:id/saldo` — um adulto lê o saldo de UMA criança da
 * casa (exceção de ADR-0010, registrada em ADR-0022). Nunca de adulto, nunca
 * em lista.
 */
export async function leSaldoDaCrianca(db: CasaDb, criancaId: string): Promise<Saldo> {
  await exigeAdulto(db)
  await exigeCriancaDaCasa(db, criancaId)
  return saldoDe(db, criancaId)
}

