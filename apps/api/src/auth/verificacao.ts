import { randomInt, timingSafeEqual } from 'node:crypto'
import { and, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm'
import type { EstadoDoEmail } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { moradores, verificacoesEmail } from '../db/schema.js'
import { hashDoCodigoDeRecuperacao, MAXIMO_DE_PALPITES } from './servico.js'

/**
 * Confirmar o e-mail com um código de 6 números (ADR-0025).
 *
 * Tudo aqui roda no `semIdentidade` (casa_auth), com o `moradorId` que o access
 * token PROVOU. O casa_app não pode ler o e-mail: a policy de `moradores` deixa
 * cada morador ver os da mesma casa, e um GRANT de `email` para o casa_app
 * mostraria o e-mail de um morador ao outro. O casa_auth já lê credencial por
 * coluna; o `where id = moradorId` faz o resto.
 *
 * Nada aqui tranca a conta: confirmar ainda não é condição para nada. Contas de
 * antes desta migration seguem com `email_verificado_em` nulo e confirmam
 * quando quiserem.
 */

/** O que a rota faz depois do commit. Só `enviar` leva código. */
export type PedidoDeVerificacao =
  | { resultado: 'enviar'; email: string; codigo: string }
  | { resultado: 'ja_confirmado' }
  | { resultado: 'sem_email' }
  | { resultado: 'cedo_demais' }

export type Confirmacao = 'confirmado' | 'ja_confirmado' | 'invalido'

async function leConta(db: CasaDb, moradorId: string) {
  const [conta] = await db
    .select({ email: moradores.email, verificadoEm: moradores.emailVerificadoEm })
    .from(moradores)
    .where(eq(moradores.id, moradorId))
    .limit(1)
  return conta ?? null
}

/** `GET /api/conta/email`. Conta que sumiu (apagada com o token ainda vivo) responde como sem e-mail. */
export async function leEstadoDoEmail(db: CasaDb, moradorId: string): Promise<EstadoDoEmail> {
  const conta = await leConta(db, moradorId)
  return { email: conta?.email ?? null, verificado: Boolean(conta?.verificadoEm) }
}

/**
 * Gera um código novo e devolve o que o e-mail precisa levar. Quem envia é a
 * rota, DEPOIS do commit, pelo motivo da recuperação: mandar de dentro da
 * transação entregaria um código que um ROLLBACK deixaria sem linha.
 *
 * Um código novo por minuto no máximo, e pedir de novo invalida os anteriores:
 * só o último e-mail vale, que é o que a pessoa espera de "reenviar".
 */
export async function pedeCodigoDeVerificacao(
  db: CasaDb,
  moradorId: string,
): Promise<PedidoDeVerificacao> {
  const conta = await leConta(db, moradorId)
  if (!conta?.email) return { resultado: 'sem_email' }
  if (conta.verificadoEm) return { resultado: 'ja_confirmado' }

  const [recente] = await db
    .select({ id: verificacoesEmail.id })
    .from(verificacoesEmail)
    .where(
      and(
        eq(verificacoesEmail.moradorId, moradorId),
        gt(verificacoesEmail.criadoEm, sql`now() - interval '1 minute'`),
      ),
    )
    .limit(1)
  if (recente) return { resultado: 'cedo_demais' }

  await db
    .update(verificacoesEmail)
    .set({ usadoEm: sql`now()` })
    .where(and(eq(verificacoesEmail.moradorId, moradorId), isNull(verificacoesEmail.usadoEm)))

  const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0')

  // SQL explícito pelo motivo do `registra`: o construtor do drizzle listaria
  // `expira_em` e `tentativas`, e o casa_auth não tem INSERT nelas.
  await db.execute(sql`
    insert into ${verificacoesEmail} ("morador_id", "codigo_hash")
    values (${moradorId}, ${hashDoCodigoDeRecuperacao(codigo)})
  `)

  return { resultado: 'enviar', email: conta.email, codigo }
}

/**
 * O código do cadastro. Mesmo fluxo de `pedeCodigoDeVerificacao`, achando a
 * conta pelo e-mail que o `registra` acabou de inserir na MESMA transação.
 */
export async function pedeCodigoNoCadastro(
  db: CasaDb,
  email: string,
): Promise<PedidoDeVerificacao> {
  const [conta] = await db
    .select({ id: moradores.id })
    .from(moradores)
    .where(eq(moradores.email, email))
    .limit(1)
  if (!conta) return { resultado: 'sem_email' }
  return pedeCodigoDeVerificacao(db, conta.id)
}

/**
 * `POST /api/conta/email/confirmacao`.
 *
 * Devolve a recusa em vez de lançar, pelo motivo do `redefineSenha`: o palpite
 * errado INCREMENTA `tentativas`, e uma exceção daria ROLLBACK no incremento —
 * o limite de 5 palpites viraria infinito. A rota transforma `invalido` em 400.
 */
export async function confirmaEmail(
  db: CasaDb,
  moradorId: string,
  codigo: string,
): Promise<Confirmacao> {
  const conta = await leConta(db, moradorId)
  if (!conta?.email) return 'invalido'
  if (conta.verificadoEm) return 'ja_confirmado'

  // FOR UPDATE: dois palpites ao mesmo tempo contam como dois.
  const [verificacao] = await db
    .select({ id: verificacoesEmail.id, codigoHash: verificacoesEmail.codigoHash })
    .from(verificacoesEmail)
    .where(
      and(
        eq(verificacoesEmail.moradorId, moradorId),
        isNull(verificacoesEmail.usadoEm),
        gt(verificacoesEmail.expiraEm, sql`now()`),
        lt(verificacoesEmail.tentativas, MAXIMO_DE_PALPITES),
      ),
    )
    .orderBy(desc(verificacoesEmail.criadoEm))
    .limit(1)
    .for('update')
  if (!verificacao) return 'invalido'

  if (!mesmoHash(hashDoCodigoDeRecuperacao(codigo), verificacao.codigoHash)) {
    await db
      .update(verificacoesEmail)
      .set({ tentativas: sql`${verificacoesEmail.tentativas} + 1` })
      .where(eq(verificacoesEmail.id, verificacao.id))
    return 'invalido'
  }

  const agora = new Date()
  await db.update(moradores).set({ emailVerificadoEm: agora }).where(eq(moradores.id, moradorId))
  await db
    .update(verificacoesEmail)
    .set({ usadoEm: agora })
    .where(eq(verificacoesEmail.id, verificacao.id))

  return 'confirmado'
}

/** Comparação em tempo constante, como na recuperação. */
function mesmoHash(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex')
  const bb = Buffer.from(b, 'hex')
  return ba.length === bb.length && timingSafeEqual(ba, bb)
}
