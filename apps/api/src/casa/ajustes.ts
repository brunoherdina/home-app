import { sql, type SQL } from 'drizzle-orm'
import { ZERA_PADRAO, type AjustesDaCrianca } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { exigeAdulto, moradorDaTransacao } from '../db/identidade.js'
import { ajustesDaCrianca } from '../db/schema.js'
import { exigeCriancaDaCasa } from './crianca.js'

/**
 * Os ajustes de cada criança (ADR-0031, ADR-0032). Sem linha é o padrão: nada
 * limitado, e o saldo zera todo dia 1º.
 *
 * Quem pode ler e gravar é a policy de `ajustes_da_crianca` (0021): o adulto,
 * os de uma criança da casa; a criança, só os dela. O serviço só repete as
 * perguntas para devolver 403/404 com o motivo certo.
 */
const PADRAO: AjustesDaCrianca = { limiteDiario: null, ...ZERA_PADRAO }

const colunas = {
  limiteDiario: ajustesDaCrianca.limiteDiario,
  zeraEm: ajustesDaCrianca.zeraEm,
  zeraNoDia: ajustesDaCrianca.zeraNoDia,
}

/** `zera_em` é `text` com CHECK (0022): o banco só guarda um dos três. */
function comoAjustes(linha: { limiteDiario: number | null; zeraEm: string; zeraNoDia: number | null }): AjustesDaCrianca {
  return { ...linha, zeraEm: linha.zeraEm as AjustesDaCrianca['zeraEm'] }
}

async function ajustesDe(db: CasaDb, criancaId: string | SQL) {
  const [linha] = await db
    .select(colunas)
    .from(ajustesDaCrianca)
    .where(sql`${ajustesDaCrianca.criancaId} = ${criancaId}`)
  return linha ? comoAjustes(linha) : PADRAO
}

/** `GET /api/casa/criancas/:id/ajustes` — um adulto lê os de UMA criança. */
export async function leAjustesDaCrianca(db: CasaDb, criancaId: string): Promise<AjustesDaCrianca> {
  await exigeAdulto(db)
  await exigeCriancaDaCasa(db, criancaId)
  return ajustesDe(db, criancaId)
}

/**
 * `GET /api/eu/ajustes` — a criança lê os dela, para a tela dizer quanto ainda
 * dá hoje. Um adulto não tem ajustes: recebe o padrão.
 */
export async function leMeusAjustes(db: CasaDb): Promise<AjustesDaCrianca> {
  return ajustesDe(db, moradorDaTransacao())
}

/**
 * `PUT /api/casa/criancas/:id/ajustes` — um adulto grava os ajustes inteiros.
 * Upsert: a primeira gravação cria a linha, as outras a atualizam.
 */
export async function gravaAjustesDaCrianca(
  db: CasaDb,
  criancaId: string,
  dados: AjustesDaCrianca,
): Promise<AjustesDaCrianca> {
  await exigeAdulto(db)
  await exigeCriancaDaCasa(db, criancaId)
  const [linha] = await db
    .insert(ajustesDaCrianca)
    .values({
      criancaId,
      casaId: sql`casa_atual()`,
      limiteDiario: dados.limiteDiario,
      zeraEm: dados.zeraEm,
      zeraNoDia: dados.zeraNoDia,
    })
    .onConflictDoUpdate({
      target: ajustesDaCrianca.criancaId,
      set: {
        limiteDiario: dados.limiteDiario,
        zeraEm: dados.zeraEm,
        zeraNoDia: dados.zeraNoDia,
        atualizadoEm: sql`now()`,
      },
    })
    .returning(colunas)
  if (!linha) throw new Error('upsert em ajustes_da_crianca não devolveu a linha')
  return comoAjustes(linha)
}
