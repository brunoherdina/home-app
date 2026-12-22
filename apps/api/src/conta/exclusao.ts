import { eq, sql } from 'drizzle-orm'
import { conferaSenha } from '../auth/senha.js'
import { codigoPg } from '../db/erros.js'
import { moradores } from '../db/schema.js'
import { ErroHttp, SoAdultoError } from '../erros.js'
import type { CasaDb } from '../plugins/withUser.js'

/** `exclui_conta()` (0028) recusa quem não é adulto. */
const SO_ADULTO_EXCLUI = 'C0013'

/**
 * Senha errada ao excluir. 400 e não 401: no app, 401 é sessão morta e o
 * interceptor tentaria renovar o token, como se o problema fosse a sessão.
 */
export class SenhaIncorretaError extends ErroHttp {
  constructor() {
    super(400, 'SENHA_INCORRETA', 'A senha não confere.')
  }
}

/**
 * Confere a senha da conta pelo id, no `semIdentidade` (casa_auth): o hash é
 * credencial, e o casa_app não lê essa coluna. Gasta um argon2 mesmo sem hash.
 */
export async function confereSenhaDaConta(db: CasaDb, moradorId: string, senha: string): Promise<void> {
  const [conta] = await db
    .select({ hashSenha: moradores.hashSenha })
    .from(moradores)
    .where(eq(moradores.id, moradorId))
    .limit(1)
  const confere = await conferaSenha(senha, conta?.hashSenha ?? null)
  if (!conta || !confere) throw new SenhaIncorretaError()
}

/**
 * A conta de um e-mail, se a senha conferir, para a página web de exclusão.
 * Mesma resposta para e-mail inexistente e senha errada: a página não pode
 * virar um jeito de descobrir quem tem conta.
 */
export async function contaPelaSenha(db: CasaDb, email: string, senha: string): Promise<string> {
  const [conta] = await db
    .select({ id: moradores.id, hashSenha: moradores.hashSenha })
    .from(moradores)
    .where(eq(moradores.email, email))
    .limit(1)
  const confere = await conferaSenha(senha, conta?.hashSenha ?? null)
  if (!conta || !confere) throw new SenhaIncorretaError()
  return conta.id
}

/**
 * Exclui a conta da identidade da transação (`withUser`). Quem decide o que
 * sai é `exclui_conta()`: só a conta, ou a casa inteira quando era o último
 * adulto (ADR-0040).
 */
export async function excluiConta(db: CasaDb): Promise<'conta' | 'casa'> {
  try {
    const { rows } = await db.execute<{ saiu: 'conta' | 'casa' }>(sql`select exclui_conta() as saiu`)
    const saiu = rows[0]?.saiu
    if (saiu !== 'conta' && saiu !== 'casa') throw new Error('exclui_conta() sem resultado')
    return saiu
  } catch (erro) {
    if (codigoPg(erro) === SO_ADULTO_EXCLUI) {
      throw new SoAdultoError('Conta de criança não se exclui por aqui: um adulto da casa remove a criança.')
    }
    throw erro
  }
}
