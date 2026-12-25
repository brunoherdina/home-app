import fp from 'fastify-plugin'
import type { FastifyRequest } from 'fastify'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { comIdentidade } from '../db/comIdentidade.js'
import type * as schema from '../db/schema.js'
import { ErroHttp } from '../erros.js'

export type CasaDb = NodePgDatabase<typeof schema>

declare module 'fastify' {
  interface FastifyRequest {
    /**
     * Identidade autenticada. Preenchida pelo hook de auth do Épico 1 (ADR-0003)
     * a partir do `sub` do JWT. Nula enquanto não houver auth.
     */
    usuarioId: string | null
    /**
     * Único caminho de acesso ao banco a partir de um handler.
     *
     * Abre transação, assume o role `casa_app` e injeta a identidade antes de
     * qualquer query. Handler que pega o pool cru fura a RLS sem quebrar teste
     * nenhum — é a guarda de camada mais importante do projeto (ADR-0002).
     */
    withUser<T>(fn: (db: CasaDb) => Promise<T>): Promise<T>
  }
}

export class SemIdentidadeError extends ErroHttp {
  constructor() {
    super(401, 'SEM_IDENTIDADE', 'Request sem identidade autenticada — withUser exige usuarioId.')
  }
}

export const withUserPlugin = fp(
  async (app) => {
    app.decorateRequest('usuarioId', null)

    app.decorateRequest(
      'withUser',
      async function <T>(this: FastifyRequest, fn: (db: CasaDb) => Promise<T>): Promise<T> {
        const usuarioId = this.usuarioId

        // Sem identidade a policy não nega: ela devolve zero linha para tudo, o
        // que numa rota de escrita vira um erro obscuro. Falhar aqui é mais claro.
        if (!usuarioId) throw new SemIdentidadeError()

        return comIdentidade(usuarioId, fn)
      },
    )
  },
  { name: 'withUser' },
)
