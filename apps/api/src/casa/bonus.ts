import { desc, eq, inArray, sql } from 'drizzle-orm'
import {
  PRAZO_DA_MUDANCA_DO_BONUS_EM_DIAS,
  type BonusDaCasa,
  type EstadoDaMudancaDoBonus,
  type MudancaDoBonus,
  type MudancasDoBonus,
} from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { exigeAdulto } from '../db/identidade.js'
import { aprovacoesDoBonus, casas, mudancasDoBonus } from '../db/schema.js'
import { ErroHttp, SoAdultoError } from '../erros.js'

/**
 * O bônus da tarefa detestada como ajuste da casa (ADR-0038). O valor de agora
 * mora em `casas`; cada mudança passa por uma proposta que precisa do sim de
 * todos os adultos, e fica registrada em `mudancas_do_bonus`.
 *
 * Quem decide é o banco (0027): o casa_app não tem UPDATE em `casas`, e as
 * quatro funções fazem as regras — quem pode propor, uma por vez, quando vale,
 * quando expira. O serviço só traduz os códigos delas em respostas.
 */

const SO_ADULTO_DA_CASA = 'C0008'
const JA_TEM_PENDENTE = 'C0009'
const NADA_MUDA = 'C0010'
const JA_DECIDIDA = 'C0011'
const NAO_ENCONTRADA = 'C0012'
const VIOLACAO_DE_UNICIDADE = '23505'

/** Quantas decididas o registro devolve. O resto continua no banco. */
const HISTORICO_MAXIMO = 30

function traduz(erro: unknown): never {
  const codigo = codigoPg(erro)
  if (codigo === SO_ADULTO_DA_CASA) throw new SoAdultoError()
  // A 23505 é o índice `uma_mudanca_pendente_por_casa`: duas propostas no mesmo instante.
  if (codigo === JA_TEM_PENDENTE || codigo === VIOLACAO_DE_UNICIDADE) {
    throw new ErroHttp(409, 'MUDANCA_PENDENTE', 'Já tem uma mudança do bônus esperando os adultos.')
  }
  if (codigo === NADA_MUDA) throw new ErroHttp(409, 'NADA_MUDA', 'O bônus já está assim.')
  if (codigo === JA_DECIDIDA) throw new ErroHttp(409, 'MUDANCA_DECIDIDA', 'Essa mudança do bônus já foi decidida.')
  if (codigo === NAO_ENCONTRADA) {
    throw new ErroHttp(404, 'MUDANCA_NAO_ENCONTRADA', 'Essa mudança do bônus não é da sua casa.')
  }
  throw erro
}

/** `GET /api/casa/bonus` — qualquer morador lê: não é dado de ninguém. */
export async function leBonusDaCasa(db: CasaDb): Promise<BonusDaCasa> {
  const [linha] = await db
    .select({ ativo: casas.bonusAtivo, pontos: casas.bonusPontos })
    .from(casas)
    .where(eq(casas.id, sql`casa_atual()`))
  if (!linha) throw new ErroHttp(404, 'SEM_CASA', 'Você ainda não tem uma casa.')
  return linha
}

/**
 * `GET /api/casa/bonus/mudancas` — o registro, só para adulto. Antes de ler,
 * `confere_mudanca_do_bonus()` fecha a pendente que expirou ou que já tem o sim
 * de todos (um adulto que esperavam saiu da casa).
 */
export async function leMudancasDoBonus(db: CasaDb): Promise<MudancasDoBonus> {
  await exigeAdulto(db)
  await db.execute(sql`select confere_mudanca_do_bonus()`)
  const atual = await leBonusDaCasa(db)

  const linhas = await db
    .select()
    .from(mudancasDoBonus)
    .orderBy(desc(mudancasDoBonus.criadaEm))
    .limit(HISTORICO_MAXIMO + 1)

  const ids = linhas.map((linha) => linha.id)
  const aprovacoes =
    ids.length === 0
      ? []
      : await db
          .select({
            mudancaId: aprovacoesDoBonus.mudancaId,
            moradorId: aprovacoesDoBonus.moradorId,
          })
          .from(aprovacoesDoBonus)
          .where(inArray(aprovacoesDoBonus.mudancaId, ids))
          .orderBy(aprovacoesDoBonus.aprovadaEm)

  const mudancas = linhas.map((linha): MudancaDoBonus => {
    const expira = new Date(linha.criadaEm.getTime() + PRAZO_DA_MUDANCA_DO_BONUS_EM_DIAS * 24 * 60 * 60 * 1000)
    return {
      id: linha.id,
      de: { ativo: linha.deAtivo, pontos: linha.dePontos },
      para: { ativo: linha.ativo, pontos: linha.pontos },
      estado: linha.estado as EstadoDaMudancaDoBonus,
      propostaPor: linha.propostaPor,
      aprovadaPor: aprovacoes.filter((a) => a.mudancaId === linha.id).map((a) => a.moradorId),
      decididaPor: linha.decididaPor,
      criadaEm: linha.criadaEm.toISOString(),
      decididaEm: linha.decididaEm ? linha.decididaEm.toISOString() : null,
      expiraEm: expira.toISOString(),
    }
  })

  return {
    atual,
    pendente: mudancas.find((mudanca) => mudanca.estado === 'pendente') ?? null,
    historico: mudancas.filter((mudanca) => mudanca.estado !== 'pendente').slice(0, HISTORICO_MAXIMO),
  }
}

/** `POST /api/casa/bonus/mudancas` — um adulto propõe; o próprio sim já conta. */
export async function propoeMudancaDoBonus(db: CasaDb, dados: BonusDaCasa): Promise<MudancasDoBonus> {
  await exigeAdulto(db)
  try {
    await db.execute(sql`select propoe_mudanca_do_bonus(${dados.ativo}, ${dados.pontos}::smallint)`)
  } catch (erro) {
    traduz(erro)
  }
  return leMudancasDoBonus(db)
}

/** `POST /api/casa/bonus/mudancas/:id/aprovacao` — vale quando todos aprovaram. */
export async function aprovaMudancaDoBonus(db: CasaDb, id: string): Promise<MudancasDoBonus> {
  await exigeAdulto(db)
  try {
    await db.execute(sql`select aprova_mudanca_do_bonus(${id}::uuid)`)
  } catch (erro) {
    traduz(erro)
  }
  return leMudancasDoBonus(db)
}

/** `POST /api/casa/bonus/mudancas/:id/recusa` — encerra; de quem propôs, cancela. */
export async function recusaMudancaDoBonus(db: CasaDb, id: string): Promise<MudancasDoBonus> {
  await exigeAdulto(db)
  try {
    await db.execute(sql`select recusa_mudanca_do_bonus(${id}::uuid)`)
  } catch (erro) {
    traduz(erro)
  }
  return leMudancasDoBonus(db)
}
