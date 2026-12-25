import { createHash } from 'node:crypto'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { CriarCrianca, Crianca, Pareamento } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { exigeAdulto } from '../db/identidade.js'
import { aparelhos, moradores, pareamentos, sessoes } from '../db/schema.js'
import { ErroHttp, SoAdultoError } from '../erros.js'
import { geraCodigo } from './convite.js'
import { leCasaDaIdentidade } from './servico.js'

/**
 * Criança moradora (ADR-0019): cadastro, pareamento do aparelho, desligar o
 * aparelho e remover a criança (ADR-0023). Todas são de adulto, e quem
 * garante isso é o banco (`cria_crianca()`, `remove_crianca()`, as policies de
 * `pareamentos` e de `sessoes`); o `exigeAdulto` aqui só troca a recusa da
 * policy por uma resposta que diz o que aconteceu.
 */

const SO_ADULTO_COM_CASA = 'C0004'
const CODIGO_DE_PAREAMENTO_INVALIDO = 'C0005'
const SEM_AUTORIZACAO_DO_RESPONSAVEL = 'C0006'
const CRIANCA_FORA_DA_CASA = 'C0007'

export class CriancaNaoEncontradaError extends ErroHttp {
  constructor() {
    super(404, 'CRIANCA_NAO_ENCONTRADA', 'Essa criança não está na sua casa.')
  }
}

/** O hash que o banco guarda. O código chega já normalizado pelo contrato. */
export function hashDoCodigo(codigo: string): string {
  return createHash('sha256').update(codigo).digest('hex')
}

/**
 * `POST /api/casa/criancas`. A declaração do responsável (`souResponsavel`)
 * chega validada pelo contrato e vai para o banco, que recusa de novo sem ela
 * e grava quando foi feita (ADR-0023).
 */
export async function criaCrianca(db: CasaDb, dados: CriarCrianca): Promise<Crianca> {
  const casa = await leCasaDaIdentidade(db)
  if (!casa) throw new ErroHttp(409, 'SEM_CASA', 'Primeiro crie ou entre numa casa. Depois dá para cadastrar uma criança.')

  try {
    const { rows } = await db.execute<{ id: string }>(
      sql`select cria_crianca(${dados.apelido}, ${dados.cor}, ${dados.souResponsavel}) as id`,
    )
    const id = rows[0]?.id
    if (!id) throw new Error('cria_crianca() não devolveu o id')
    return { id, apelido: dados.apelido, cor: dados.cor, papel: 'crianca' }
  } catch (erro) {
    if (codigoPg(erro) === SO_ADULTO_COM_CASA) throw new SoAdultoError()
    if (codigoPg(erro) === SEM_AUTORIZACAO_DO_RESPONSAVEL) {
      throw new ErroHttp(
        400,
        'SEM_AUTORIZACAO_DO_RESPONSAVEL',
        'Confirme que você é responsável pela criança para cadastrar.',
      )
    }
    throw erro
  }
}

/**
 * A criança da casa com esse id — ou erro. A leitura passa pela policy "mesma
 * casa" de `moradores`, então criança de outra casa é tão inexistente quanto
 * um uuid inventado.
 */
export async function exigeCriancaDaCasa(db: CasaDb, criancaId: string): Promise<void> {
  const [crianca] = await db
    .select({ id: moradores.id })
    .from(moradores)
    .where(and(eq(moradores.id, criancaId), eq(moradores.papel, 'crianca')))
  if (!crianca) throw new CriancaNaoEncontradaError()
}

/**
 * `POST /api/casa/criancas/:id/pareamentos` — gera o código que liga o
 * aparelho da criança. O código volta UMA vez, nesta resposta; o banco guarda
 * só o hash e casa_app não tem SELECT na tabela.
 *
 * A validade é o default da coluna (`now() + 15 minutos`). Como casa_app não
 * lê a linha de volta, o `expiraEm` da resposta é a mesma conta feita na mesma
 * transação — `now()` no Postgres é o início da transação, então os dois
 * valores são idênticos.
 */
export async function geraPareamento(db: CasaDb, criancaId: string): Promise<Pareamento> {
  await exigeAdulto(db)
  await exigeCriancaDaCasa(db, criancaId)

  const codigo = geraCodigo()
  await db.execute(sql`
    insert into ${pareamentos} ("casa_id", "crianca_id", "codigo_hash", "criado_por")
    values (
      casa_atual(),
      ${criancaId},
      ${hashDoCodigo(codigo)},
      nullif(current_setting('app.current_user_id', true), '')::uuid
    )
  `)

  const { rows } = await db.execute<{ expira_em: Date | string }>(
    sql`select now() + interval '15 minutes' as expira_em`,
  )
  const expiraEm = new Date(rows[0]!.expira_em)
  return { codigo, expiraEm: expiraEm.toISOString() }
}

/**
 * `POST /api/auth/pareamento` (casa_auth, sem identidade) — consome o código e
 * devolve de quem é. A sessão quem abre é o serviço de auth, na mesma
 * transação: se abrir a sessão falhar, o código não fica gasto.
 */
export async function consomePareamento(db: CasaDb, codigo: string): Promise<string> {
  try {
    const { rows } = await db.execute<{ crianca: string }>(
      sql`select pareia_crianca(${hashDoCodigo(codigo)}) as crianca`,
    )
    const crianca = rows[0]?.crianca
    if (!crianca) throw new Error('pareia_crianca() não devolveu a criança')
    return crianca
  } catch (erro) {
    if (codigoPg(erro) === CODIGO_DE_PAREAMENTO_INVALIDO) {
      // Uma resposta para inexistente, expirado e já usado, como no convite.
      throw new ErroHttp(
        404,
        'PAREAMENTO_INVALIDO',
        'Esse código não vale mais. Peça um novo para um adulto da casa.',
      )
    }
    throw erro
  }
}

/**
 * `DELETE /api/casa/criancas/:id/sessoes` — desliga os aparelhos da criança.
 * O refresh dela para de valer na hora; o access token que já está no
 * aparelho vence sozinho em minutos (ADR-0013). Idempotente: sem sessão viva,
 * nada muda e a resposta é a mesma.
 */
export async function revogaSessoesDaCrianca(db: CasaDb, criancaId: string): Promise<void> {
  await exigeAdulto(db)
  await exigeCriancaDaCasa(db, criancaId)

  await db
    .update(sessoes)
    .set({ revogadaEm: sql`now()` })
    .where(and(eq(sessoes.moradorId, criancaId), isNull(sessoes.revogadaEm)))
  // O celular desligado também para de receber lembrete (ADR-0043).
  await db.delete(aparelhos).where(eq(aparelhos.moradorId, criancaId))
}

/**
 * `DELETE /api/casa/criancas/:id` — remove a criança da casa (ADR-0023). Sai
 * a conta dela, as sessões, os códigos de pareamento e os pedidos; os pontos
 * das tarefas que ela fez ficam no total da casa, sem nome. Não tem volta.
 *
 * Quem decide é `remove_crianca()`: só adulto com casa, só criança da mesma
 * casa. Criança de outra casa, conta de adulto e uuid inventado dão o mesmo
 * 404.
 */
export async function removeCrianca(db: CasaDb, criancaId: string): Promise<void> {
  await exigeAdulto(db)

  try {
    await db.execute(sql`select remove_crianca(${criancaId})`)
  } catch (erro) {
    if (codigoPg(erro) === SO_ADULTO_COM_CASA) throw new SoAdultoError()
    if (codigoPg(erro) === CRIANCA_FORA_DA_CASA) throw new CriancaNaoEncontradaError()
    throw erro
  }
}
