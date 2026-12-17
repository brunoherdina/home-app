import { z } from 'zod'
import { casaSchema } from './casa'

/**
 * Alfabeto do código de convite — base32 de Crockford.
 *
 * Sem `I`, `L`, `O` e `U`. As três primeiras somem porque se confundem com `1`
 * e `0` em qualquer fonte, e este código é DITADO ou digitado à mão — a
 * ambiguidade não vira erro de validação, vira "não funciona" sem explicação.
 * O `U` sai por herança do Crockford: evita que o sorteio produza palavra
 * ofensiva por acidente.
 *
 * 32 símbolos em 6 casas = 32^6 ≈ 1,07 bilhão de códigos (30 bits). Não é
 * segredo criptográfico e não precisa ser: o que protege é a combinação de
 * espaço grande, validade curta, uso único e rate limit na rota de aceite —
 * com pouquíssimos códigos vivos por vez, adivinhar um exige milhões de
 * tentativas contra um limite de dezenas por hora.
 */
export const ALFABETO_DO_CODIGO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/** Seis é o maior código que ainda se dita ao telefone sem repetir. */
export const TAMANHO_DO_CODIGO = 6

/** Quanto tempo um convite vale. A UI diz isto em palavras — daqui, não à mão. */
export const DIAS_DE_VALIDADE_DO_CONVITE = 7

/**
 * Normaliza o que a pessoa digitou antes de qualquer comparação.
 *
 * Tudo que não é letra ou número cai fora: quem recebe `A1B-2C3` pelo WhatsApp
 * cola com o hífen, e quem lê em voz alta produz espaço. Depois disso, as
 * confusões visuais do alfabeto viram o símbolo que existe — `O` é sempre zero
 * e `I`/`l` são sempre um, porque nenhum dos três está no alfabeto e portanto
 * não há ambiguidade a resolver.
 *
 * `U` NÃO é mapeado para `V`: seria adivinhar. Código com `U` reprova, e
 * "código inválido" é resposta melhor do que entrar na casa errada.
 */
export function normalizaCodigo(bruto: string): string {
  return bruto
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
}

/**
 * O código como ele viaja — sempre normalizado.
 *
 * A normalização é `transform` e não `check` porque o mesmo schema roda no
 * resolver do formulário e no handler (ADR-0009): o app manda o que o servidor
 * espera, e o servidor não confia nisso — normaliza de novo.
 */
export const codigoDeConviteSchema = z
  .string()
  .transform(normalizaCodigo)
  .pipe(
    z
      .string()
      .length(TAMANHO_DO_CODIGO)
      .regex(/^[0-9A-HJKMNP-TV-Z]+$/, 'Código inválido.'),
  )

/**
 * Onde o link do convite aponta (story 13b, B4).
 *
 * Fixo, e não a `EXPO_PUBLIC_API_URL`: o App Link do Android e o universal link
 * do iPhone só abrem o app para o domínio declarado no build (`intentFilters` e
 * `associatedDomains` no `app.json`). Em desenvolvimento a API mora na LAN, mas
 * o link que vai para o WhatsApp continua sendo o de produção.
 */
export const ENDERECO_DO_CONVITE = 'https://casa.prumoz.com.br/convite/'

/** O link de um código: o mesmo que vai no texto do WhatsApp e dentro do QR. */
export function linkDoConvite(codigo: string): string {
  return `${ENDERECO_DO_CONVITE}${codigo}`
}

/** Payload de `POST /api/casas/entrar` — o ramo *tem convite* da Fase 0. */
export const entrarComCodigoSchema = z.object({
  codigo: codigoDeConviteSchema,
})

/**
 * Resposta de `POST /api/convites`.
 *
 * Sem `casaId`: quem pede já está na casa, e devolver o uuid dela num payload
 * que vai para o WhatsApp é vazar identificador sem motivo.
 *
 * `expiraEm` entrou com a story 13a: a tela mostra a DATA até quando o código
 * vale, e essa data é a que o servidor gravou. Calcular no app a partir de
 * `DIAS_DE_VALIDADE_DO_CONVITE` daria a mesma resposta só enquanto relógio do
 * celular e servidor concordarem.
 */
export const conviteSchema = z.object({
  codigo: z.string(),
  expiraEm: z.iso.datetime(),
})

/** Parâmetro de `DELETE /api/convites/:codigo` — cancelar (story 13a). */
export const parametrosDeConviteSchema = z.object({
  codigo: codigoDeConviteSchema,
})

/** Resposta de `POST /api/casas/entrar`: a casa em que a pessoa acabou de entrar. */
export const entradaNaCasaSchema = casaSchema

export type Convite = z.infer<typeof conviteSchema>
export type EntrarComCodigo = z.infer<typeof entrarComCodigoSchema>
