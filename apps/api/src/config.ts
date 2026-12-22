import { z } from 'zod'

/**
 * O compose repassa `${VAR:-}`: variável ausente no `.env` chega como string
 * vazia, não como indefinida. Para os segredos opcionais, vazio = não definido.
 */
function opcionalNaoVazio<T extends z.ZodTypeAny>(tipo: T) {
  return z.preprocess((valor) => (valor === '' ? undefined : valor), tipo.optional())
}

/**
 * Env do processo da API, validado no boot.
 *
 * Falhar aqui é de propósito: subir sem `DATABASE_URL` e descobrir na primeira
 * request é o mesmo defeito que a RLS decorativa — o erro aparece longe da causa.
 */
const envSchema = z.object({
  /**
   * Credencial do role `casa_app` — sem BYPASSRLS e sem ser dono das tabelas.
   * A API nunca recebe a credencial de `casa_owner` nem a de `casa_admin`.
   */
  DATABASE_URL: z.string().min(1),
  /**
   * Credencial do role `casa_auth` — o pool das rotas que ainda não têm
   * identidade (ADR-0013). Pool separado e não `GRANT casa_auth TO casa_app`:
   * se um role pudesse virar o outro por `SET ROLE`, o limite viraria convenção.
   */
  AUTH_DATABASE_URL: z.string().min(1),
  /**
   * Segredo HS256 dos tokens (ADR-0003). O mínimo de 32 bytes não é estética:
   * chave HMAC menor que o digest enfraquece a assinatura, e um segredo de
   * desenvolvimento curto vazando para produção é exatamente o acidente que
   * este `min` reprova no boot. Gerar com `openssl rand -base64 48`.
   */
  JWT_SECRET: z.string().min(32),
  /**
   * Vida do access token (ADR-0008). Curta de propósito: é ela que define a
   * janela de um token vazado. O refresh rotativo é o que evita que "curta"
   * signifique "logout a cada 15 minutos".
   */
  ACCESS_TTL_SEGUNDOS: z.coerce.number().int().positive().default(900),
  /** Vida do refresh token (ADR-0008): 30–90 d. */
  REFRESH_TTL_DIAS: z.coerce.number().int().positive().default(60),
  /**
   * Janela de graça da rotação (ADR-0008): por quantos segundos depois do
   * consumo um refresh reusado ainda é tratado como concorrência do app, e não
   * como vazamento. Curta demais desloga quem tem rede ruim; longa demais dá ao
   * ladrão um intervalo em que o roubo passa por corrida legítima.
   */
  REFRESH_GRACA_SEGUNDOS: z.coerce.number().int().nonnegative().default(30),
  PORT: z.coerce.number().int().positive().default(3333),
  /**
   * 0.0.0.0 e não 127.0.0.1: no WSL2 o device físico alcança a API pela rede,
   * e localhost dentro do container não é o localhost do host.
   */
  HOST: z.string().default('0.0.0.0'),
  /**
   * De que endereços vem o NOSSO proxy — IP, CIDR ou nome do `proxy-addr`
   * (`loopback`, `uniquelocal`), separados por vírgula. Em produção é
   * `uniquelocal`: o nginx do vps-edge fala com a API pela rede Docker, e só
   * redes Docker alcançam o container. Sem isso, `request.ip` é o IP do proxy
   * para todo mundo, e o rate limit de login e cadastro vira um balde só — a
   * primeira casa que erra a senha cinco vezes trava o login de todas.
   *
   * Vazio (desligado) por padrão: em desenvolvimento o celular chega direto,
   * pela LAN, e um `X-Forwarded-For` inventado ganharia um balde novo a cada
   * request. Por endereço e não por contagem de saltos: o Fastify 5.12 recusa
   * contagem (não dá para saber se quem está do outro lado do socket é mesmo
   * o proxy).
   */
  PROXY_CONFIAVEL: z.string().default(''),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /**
   * Chave da API do Resend (ADR-0018), para o e-mail de recuperar senha
   * (ADR-0020). Opcional para a API subir sem ela: sem chave, o pedido de
   * código responde normalmente e o e-mail NÃO sai (em produção fica um
   * `error` no log; em desenvolvimento o código vai para o log, para testar o
   * fluxo sem caixa de e-mail). Gerada no painel do Resend e gravada direto no
   * `infra/.env` da VPS, nunca por chat.
   */
  RESEND_API_KEY: opcionalNaoVazio(z.string().min(1)),
  /**
   * Remetente do e-mail, no formato `Casa <nao-responda@dominio>`. O domínio
   * precisa estar verificado no Resend (SPF e DKIM no DNS). Obrigatório quando
   * há chave: e-mail sem remetente o Resend recusa, e descobrir isso só no
   * primeiro "esqueci a senha" de alguém é o erro longe da causa.
   */
  EMAIL_REMETENTE: opcionalNaoVazio(z.string().min(3)),
  /**
   * Para onde vai o "Reportar um problema" do app (conformidade com o Google
   * Play: o canal de denúncia dentro do app). Não aparece para ninguém: só a
   * API sabe o endereço. Vazio = a rota responde 503 e o app diz que o relato
   * não foi enviado.
   */
  EMAIL_DE_CONTATO: opcionalNaoVazio(z.email()),
  /**
   * SHA-256 do certificado que assina o app Android, para o
   * `/.well-known/assetlinks.json` do App Link do convite (story 13b, B4).
   * Mais de um separado por vírgula (o do EAS e, um dia, o da Play Store).
   * Sai do `eas credentials -p android`, no formato `AB:CD:...` (32 pares).
   * Não é segredo — é a impressão digital pública da assinatura —, mas mora no
   * `.env` porque muda quando a credencial do EAS é gerada de novo. Vazio = o
   * arquivo responde 404 e o link abre a página no navegador.
   */
  ANDROID_CERT_SHA256: opcionalNaoVazio(
    z
      .string()
      .transform((valor) =>
        valor
          .split(',')
          .map((parte) => parte.trim().toUpperCase())
          .filter(Boolean),
      )
      .pipe(z.array(z.string().regex(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/, 'SHA-256 no formato AB:CD:… (32 pares)')).min(1)),
  ),
  /**
   * Team ID da Apple (10 caracteres), para o `apple-app-site-association` do
   * universal link no iPhone. Chega com a inscrição da Prumoz no Apple
   * Developer; vazio = o arquivo responde 404.
   */
  APPLE_TEAM_ID: opcionalNaoVazio(z.string().regex(/^[A-Z0-9]{10}$/, 'Team ID tem 10 letras ou números')),
}).refine((env) => !env.RESEND_API_KEY || env.EMAIL_REMETENTE, {
  path: ['EMAIL_REMETENTE'],
  message: 'obrigatório quando RESEND_API_KEY está definido',
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  const problemas = parsed.error.issues
    .map((i) => `  ${i.path.join('.') || '(raiz)'}: ${i.message}`)
    .join('\n')
  throw new Error(`Env inválido para a API:\n${problemas}`)
}

export const config = parsed.data
