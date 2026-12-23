import type { FastifyPluginAsync, FastifyReply } from 'fastify'
import { codigoDeConviteSchema } from '@casa/contracts'
import {
  assetLinks,
  associacaoApple,
  paginaDaPolitica,
  paginaDeLinkInvalido,
  paginaDoConvite,
  paginaDosTermos,
} from '../links/paginas.js'

export type OpcoesDosLinks = {
  /** SHA-256 da assinatura do app Android (ver `ANDROID_CERT_SHA256` no config). */
  androidSha256?: readonly string[] | undefined
  /** Team ID da Apple (ver `APPLE_TEAM_ID` no config). */
  appleTeamId?: string | undefined
}

/**
 * Página sem script, sem nada de fora e sem guardar em cache: o código do
 * convite está na URL, e nem o navegador nem um proxy no caminho precisam
 * lembrar dele. `no-referrer` porque o botão leva para fora (`casa://`).
 */
export function enviaPagina(
  reply: FastifyReply,
  status: number,
  html: string,
  /** `self` só na página que tem formulário (excluir a conta, ADR-0040). */
  formAction: 'none' | 'self' = 'none',
) {
  return reply
    .status(status)
    .header('Content-Type', 'text/html; charset=utf-8')
    .header('Cache-Control', 'no-store')
    .header('Referrer-Policy', 'no-referrer')
    .header('X-Robots-Tag', 'noindex')
    .header(
      'Content-Security-Policy',
      `default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action '${formAction}'; frame-ancestors 'none'`,
    )
    .send(html)
}

/**
 * O que o domínio responde fora de `/api/` (story 13b, B4). Sem identidade e
 * sem banco: nada aqui lê ou escreve dado de casa.
 *
 * O nginx do vps-edge só repassa estes três caminhos para a API; o resto do
 * domínio fora de `/api/` continua 404 lá na borda.
 */
export const rotasLinks: FastifyPluginAsync<OpcoesDosLinks> = async (
  app,
  { androidSha256 = [], appleTeamId },
) => {
  app.get<{ Params: { codigo: string } }>('/convite/:codigo', async (request, reply) => {
    const codigo = codigoDeConviteSchema.safeParse(request.params.codigo)
    if (!codigo.success) return enviaPagina(reply, 404, paginaDeLinkInvalido())
    return enviaPagina(reply, 200, paginaDoConvite(codigo.data))
  })

  // Política e termos (conformidade com o Google Play): texto fixo, sem banco.
  // O link para a página de excluir conta e o mailto precisam da CSP como está:
  // `default-src 'none'` não bloqueia navegação.
  app.get('/privacidade', async (_request, reply) => enviaPagina(reply, 200, paginaDaPolitica()))
  app.get('/termos', async (_request, reply) => enviaPagina(reply, 200, paginaDosTermos()))

  // O Android busca este arquivo na instalação do app e exige JSON servido
  // direto, com 200 e sem redirecionamento.
  app.get('/.well-known/assetlinks.json', async (_request, reply) => {
    if (androidSha256.length === 0) return reply.status(404).send()
    return reply
      .header('Cache-Control', 'public, max-age=3600')
      .send(assetLinks(androidSha256))
  })

  app.get('/.well-known/apple-app-site-association', async (_request, reply) => {
    if (!appleTeamId) return reply.status(404).send()
    return reply
      .header('Content-Type', 'application/json')
      .header('Cache-Control', 'public, max-age=3600')
      .send(associacaoApple(appleTeamId))
  })
}
