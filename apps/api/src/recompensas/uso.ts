import { sql } from 'drizzle-orm'
import type { UsoDaTroca } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { ErroHttp } from '../erros.js'

/**
 * O tempo de uma troca liberada, usado com Começar e Pausar (ADR-0034).
 *
 * Quem decide tudo é o banco (0023): a policy diz quem pode começar e pausar
 * (a criança na troca dela, o adulto em qualquer troca da casa), e o trigger
 * escreve as horas com o relógio dele e recusa com nome de constraint. Este
 * arquivo só pede, lê e traduz a recusa.
 */

const RECUSADO_PELA_POLICY = '42501'
const RECUSA_DO_TRIGGER = '23514'

export class TrocaNaoEncontradaError extends ErroHttp {
  constructor() {
    super(404, 'TROCA_NAO_ENCONTRADA', 'Essa troca não existe na sua casa.')
  }
}

export class TrocaNaoLiberadaError extends ErroHttp {
  constructor() {
    super(409, 'TROCA_NAO_LIBERADA', 'Essa troca ainda espera um adulto liberar.')
  }
}

export class TrocaJaRodandoError extends ErroHttp {
  constructor() {
    super(409, 'TROCA_JA_RODANDO', 'O tempo dessa troca já está contando.')
  }
}

export class TrocaJaUsadaError extends ErroHttp {
  constructor() {
    super(409, 'TROCA_JA_USADA', 'Essa troca já foi usada.')
  }
}

export class TrocaParadaError extends ErroHttp {
  constructor() {
    super(409, 'TROCA_PARADA', 'O tempo dessa troca não está contando.')
  }
}

/** A troca que a pessoa enxerga (RLS de `pedidos`), ou 404; não liberada é 409. */
async function exigeTrocaLiberada(db: CasaDb, pedidoId: string): Promise<void> {
  const { rows } = await db.execute<{ estado: string }>(sql`
    select estado from pedidos where id = ${pedidoId} and tipo = 'trocar_recompensa'
  `)
  const troca = rows[0]
  if (!troca) throw new TrocaNaoEncontradaError()
  if (troca.estado !== 'aprovado') throw new TrocaNaoLiberadaError()
}

function constraintDe(erro: unknown): unknown {
  return (
    (erro as { constraint?: unknown } | null)?.constraint ??
    (erro as { cause?: { constraint?: unknown } } | null)?.cause?.constraint
  )
}

/**
 * `POST /api/trocas/:id/usos` — Começar. Na troca sem tempo, é o "Usei": o
 * trigger grava um pedaço de duração zero e a troca fica usada.
 */
export async function comecaUso(db: CasaDb, pedidoId: string): Promise<void> {
  await exigeTrocaLiberada(db, pedidoId)
  try {
    // Só as duas colunas que casa_app pode escrever; as horas são do trigger.
    await db.execute(sql`
      insert into usos_da_troca ("casa_id", "pedido_id") values (casa_atual(), ${pedidoId})
    `)
  } catch (erro) {
    if (codigoPg(erro) === RECUSA_DO_TRIGGER) {
      const constraint = constraintDe(erro)
      if (constraint === 'uso_um_por_vez') throw new TrocaJaRodandoError()
      if (constraint === 'uso_tem_tempo_sobrando') throw new TrocaJaUsadaError()
    }
    // A corrida de dois Começar passa pela trava do trigger; o índice
    // `usos_da_troca_um_rodando` é a última linha de defesa.
    if (codigoPg(erro) === '23505') throw new TrocaJaRodandoError()
    if (codigoPg(erro) === RECUSADO_PELA_POLICY) throw new TrocaNaoEncontradaError()
    throw erro
  }
}

/** `POST /api/trocas/:id/pausa` — Pausar. O que sobrar continua para depois. */
export async function pausaUso(db: CasaDb, pedidoId: string): Promise<void> {
  await exigeTrocaLiberada(db, pedidoId)
  // O valor de `fim` é do trigger (agora ou o fim natural); o `now()` daqui só
  // marca a linha como alterada.
  const { rows } = await db.execute<{ id: string }>(sql`
    update usos_da_troca set "fim" = now()
    where "pedido_id" = ${pedidoId} and "fim" is null
    returning id
  `)
  if (rows.length === 0) throw new TrocaParadaError()
}

type SomaDoUso = { usados: number; rodandoAte: Date | null; pedacos: number }

/**
 * O tempo usado de cada troca, numa ida ao banco. A RLS de `usos_da_troca`
 * deixa ver só o das trocas que a pessoa já enxerga.
 */
export async function somaDosUsos(db: CasaDb, pedidoIds: string[]): Promise<Map<string, SomaDoUso>> {
  const somas = new Map<string, SomaDoUso>()
  if (pedidoIds.length === 0) return somas
  const { rows } = await db.execute<{
    pedido_id: string
    usados: string | number
    rodando_ate: Date | string | null
    pedacos: string | number
  }>(sql`
    select pedido_id,
           extract(epoch from coalesce(sum(least(coalesce(fim, now()), ate) - inicio), interval '0')) as usados,
           max(ate) filter (where fim is null and ate > now()) as rodando_ate,
           count(*) as pedacos
      from usos_da_troca
     where pedido_id = any(array[${sql.join(
       pedidoIds.map((id) => sql`${id}`),
       sql`, `,
     )}]::uuid[])
     group by pedido_id
  `)
  for (const linha of rows) {
    somas.set(linha.pedido_id, {
      usados: Number(linha.usados),
      rodandoAte: linha.rodando_ate === null ? null : new Date(linha.rodando_ate),
      pedacos: Number(linha.pedacos),
    })
  }
  return somas
}

/** O `uso` do contrato para uma troca liberada de `minutos` (nulo: sem tempo). */
export function usoParaContrato(minutos: number | null, soma: SomaDoUso | undefined): UsoDaTroca {
  if (minutos === null) {
    return { segundosRestantes: null, rodandoAte: null, usada: (soma?.pedacos ?? 0) > 0 }
  }
  const restantes = Math.max(0, Math.floor(minutos * 60 - (soma?.usados ?? 0)))
  return {
    segundosRestantes: restantes,
    rodandoAte: restantes > 0 && soma?.rodandoAte ? soma.rodandoAte.toISOString() : null,
    usada: restantes === 0,
  }
}
