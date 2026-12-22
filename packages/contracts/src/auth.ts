import { z } from 'zod'
import { apelidoSchema, corSchema } from './morador'

/**
 * E-mail normalizado ANTES de validado (por isso o `pipe`, e não checks
 * encadeados: check roda na ordem em que foi anexado, e o formato reprovaria o
 * espaço que o `trim` removeria em seguida). Teclado mobile insere espaço e
 * maiúscula sozinho; sem normalizar, "Foo@bar.com" e "foo@bar.com" viram duas
 * contas. O teto de 254 é o limite prático de e-mail (RFC 5321).
 */
const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254))

/** O mínimo da senha, em caracteres. Exportado para a dica da tela não repetir o número. */
export const MINIMO_DA_SENHA = 8

/**
 * Política de senha: comprimento, não composição.
 *
 * Mínimo de 8, o piso do NIST SP 800-63B para senha escolhida pela pessoa. Era
 * 12 (OWASP ASVS V2.1.1) até 2026-12-16, quando o Bruno decidiu baixar para 8.
 * O que segura força bruta continua sendo o argon2 (ADR-0003) e o rate limit do
 * login, não o comprimento sozinho. O NIST também
 * proíbe exigir maiúscula/número/símbolo — regra de composição produz padrão
 * previsível ("Senha@123"), não senha mais forte. O teto de 128 não é estética:
 * o custo do argon2 cresce com o tamanho da entrada, e sem teto o registro vira
 * vetor de DoS barato. Sem `trim`: espaço é caractere legítimo de senha.
 *
 * Baixar o mínimo não afeta quem já tem conta: o login aceita qualquer senha
 * não vazia (ver `loginSchema`).
 */
export const senhaSchema = z
  .string()
  .min(MINIMO_DA_SENHA, `Pelo menos ${MINIMO_DA_SENHA} caracteres.`)
  .max(128, 'No máximo 128 caracteres.')

/**
 * Payload de `POST /api/auth/register`.
 *
 * ADR-0009: o mesmo schema roda no resolver do formulário e no handler, e ele
 * valida FORMA — e-mail já cadastrado, por exemplo, não é papel daqui: quem
 * responde é o índice único no banco.
 *
 * `cor` viaja junto com o apelido porque as duas escolhas acontecem na MESMA
 * tela da Fase 0 (ramo do criador — Épico 1, story 9), e `moradores.cor` é
 * `NOT NULL`: sem o valor no payload, a rota de registro teria que inventar um
 * default no handler — regra de identidade visual nascendo escondida no
 * backend, longe do design system.
 */
export const registroSchema = z.object({
  apelido: apelidoSchema,
  cor: corSchema,
  email: emailSchema,
  senha: senhaSchema,
})

/**
 * Payload de `POST /api/auth/login`.
 *
 * A senha aqui é só "não vazia", de propósito: a política de comprimento vale
 * no REGISTRO. No login, qualquer string deve chegar ao argon2 e falhar como
 * credencial inválida (401), não como payload malformado (400) — senão a
 * primeira mudança de política desloga pra sempre quem criou a conta antes.
 */
export const loginSchema = z.object({
  email: emailSchema,
  senha: z.string().min(1),
})

/**
 * Payload de `POST /api/auth/refresh`.
 *
 * O refresh é opaco para o cliente de propósito — nada de `z.jwt()` aqui: se o
 * servidor trocar o formato do token, o contrato não muda. Quem sabe se ele
 * ainda vale (rotação, reuso, blocklist de `jti`) é o servidor — ADR-0008.
 */
export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
})

/**
 * Resposta de `register`, `login` e `refresh` — o par do ADR-0008.
 *
 * `expiraEmSegundos` é relativo, não timestamp absoluto: relógio de celular
 * desvia, e o cliente agenda a renovação contando do próprio relógio no
 * instante em que a resposta chega (access ~15 min — renovar um pouco antes de
 * expirar, em vez de reagir ao 401). Os dois tokens são opacos para o cliente:
 * access vai em `Authorization: Bearer`, refresh só volta em `/api/auth/refresh`.
 */
export const parDeTokensSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  /** Vida restante do ACCESS token, em segundos. */
  expiraEmSegundos: z.number().int().positive(),
})

/**
 * Confirmação de senha — só do FORMULÁRIO, nunca do payload.
 *
 * O servidor não recebe a confirmação: ela protege contra erro de digitação de
 * quem está criando a senha, e esse erro só existe do lado do teclado. O
 * schema mora aqui, e não na tela, pelo ADR-0009 (a regra não é reescrita no
 * app). O erro sai no campo da confirmação, que é onde a pessoa vai olhar.
 */
function exigeConfirmacao<T extends { confirmacao: string }>(
  campoDaSenha: Exclude<keyof T, 'confirmacao'> & string,
) {
  return (dados: T, ctx: z.RefinementCtx) => {
    if (dados[campoDaSenha] !== dados.confirmacao) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmacao'],
        message: 'As senhas não são iguais.',
      })
    }
  }
}

/**
 * Formulário de criar conta: o registro, a confirmação da senha e o aceite dos
 * termos de uso e da política de privacidade.
 *
 * O aceite é do formulário, como a confirmação: o servidor não recebe o campo,
 * e o app velho continua criando conta. Só `true` passa, porque a política de
 * conteúdo gerado pelo usuário do Google Play pede o aceite dos termos antes de
 * a pessoa criar tarefas e listas que a casa toda vê.
 */
export const registroComConfirmacaoSchema = registroSchema
  .extend({
    confirmacao: z.string(),
    aceitaTermos: z.literal(true, {
      error: 'Aceite os termos de uso e a política de privacidade para criar a conta.',
    }),
  })
  .superRefine(exigeConfirmacao<Registro & { confirmacao: string }>('senha'))

/**
 * Código de recuperação de senha (ADR-0020): 6 números. Espaço e traço saem
 * antes de validar, porque é assim que gente copia código de e-mail.
 */
export const codigoDeRecuperacaoSchema = z
  .string()
  .transform((codigo) => codigo.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^\d{6}$/, 'O código tem 6 números.'))

/** Validade do código. Quem decide é o default do banco (0012); o número aqui é para a tela. */
export const MINUTOS_DE_VALIDADE_DA_RECUPERACAO = 15

/**
 * `POST /api/auth/senha/esqueci` — pede o código por e-mail.
 *
 * A resposta é a mesma (202) exista a conta ou não: dizer "esse e-mail não tem
 * conta" aqui viraria o oráculo que o login evita.
 */
export const pedidoDeRecuperacaoSchema = z.object({
  email: emailSchema,
})

/**
 * `POST /api/auth/senha/redefinir` — troca a senha com o código e já entra.
 * Devolve o mesmo par de tokens do login: quem acabou de provar que lê o
 * e-mail não precisa digitar a senha nova de novo.
 */
export const redefinicaoDeSenhaSchema = z.object({
  email: emailSchema,
  codigo: codigoDeRecuperacaoSchema,
  novaSenha: senhaSchema,
})

/** Formulário de redefinir: o payload mais a confirmação da senha nova. */
export const redefinicaoComConfirmacaoSchema = redefinicaoDeSenhaSchema
  .extend({ confirmacao: z.string() })
  .superRefine(
    exigeConfirmacao<RedefinicaoDeSenha & { confirmacao: string }>('novaSenha'),
  )

/**
 * Confirmar o e-mail (ADR-0025): o código de 6 números que o cadastro manda.
 * Mesmo formato do código de recuperação, e a mesma tolerância a espaço e
 * traço de quem copia do e-mail. A conta vem do access token, não do corpo.
 */
export const confirmacaoDeEmailSchema = z.object({
  codigo: codigoDeRecuperacaoSchema,
})

/** Validade do código de confirmação. Quem decide é o default do banco (0016); o número é para a tela. */
export const HORAS_DE_VALIDADE_DA_VERIFICACAO = 24

/**
 * Resposta de `GET /api/conta/email` e da confirmação.
 *
 * `email` nulo é conta sem e-mail (criança pareada, ADR-0019): não há o que
 * confirmar, e a tela não oferece nada. É o e-mail da PRÓPRIA conta — nenhuma
 * rota devolve o e-mail de outro morador (`moradorPublicoSchema`).
 */
export const estadoDoEmailSchema = z.object({
  email: z.string().nullable(),
  verificado: z.boolean(),
})

export type Registro = z.infer<typeof registroSchema>
export type Login = z.infer<typeof loginSchema>
export type Refresh = z.infer<typeof refreshSchema>
export type ParDeTokens = z.infer<typeof parDeTokensSchema>
export type RegistroComConfirmacao = z.infer<typeof registroComConfirmacaoSchema>
export type PedidoDeRecuperacao = z.infer<typeof pedidoDeRecuperacaoSchema>
export type RedefinicaoDeSenha = z.infer<typeof redefinicaoDeSenhaSchema>
export type RedefinicaoComConfirmacao = z.infer<typeof redefinicaoComConfirmacaoSchema>
export type ConfirmacaoDeEmail = z.infer<typeof confirmacaoDeEmailSchema>
export type EstadoDoEmail = z.infer<typeof estadoDoEmailSchema>
