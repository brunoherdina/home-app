CREATE TABLE "recuperacoes_senha" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"morador_id" uuid NOT NULL,
	"codigo_hash" text NOT NULL,
	"expira_em" timestamp with time zone DEFAULT now() + interval '15 minutes' NOT NULL,
	"usado_em" timestamp with time zone,
	"tentativas" smallint DEFAULT 0 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recuperacoes_senha" ADD CONSTRAINT "recuperacoes_senha_morador_id_moradores_id_fk" FOREIGN KEY ("morador_id") REFERENCES "public"."moradores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recuperacoes_senha_morador_id_idx" ON "recuperacoes_senha" USING btree ("morador_id");--> statement-breakpoint
-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0020 — recuperar a senha por um código de 6 números enviado por e-mail.
-- Tudo acontece ANTES de existir identidade (quem esqueceu a senha não tem
-- sessão), então o fluxo é do casa_auth, como login e refresh (ADR-0013). A
-- tabela é credencial: entra na lista fechada do check-roles.sh ao lado de
-- moradores, sessoes e revoked_tokens, e casa_app não recebe nada nela.

ALTER TABLE "recuperacoes_senha" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "recuperacoes_senha" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- USING (true) pelo mesmo motivo das policies de 0001: não há GUC de
-- identidade para escopar. O limite do casa_auth é o GRANT abaixo.
CREATE POLICY "auth_opera_recuperacoes_senha" ON "recuperacoes_senha"
  FOR ALL TO casa_auth
  USING (true) WITH CHECK (true);--> statement-breakpoint

-- Pedir código INSERE (só morador e hash: validade e contador são do banco).
-- Conferir LÊ com FOR UPDATE e ATUALIZA o contador de palpites ou marca o uso.
-- Sem DELETE: limpar códigos vencidos é trabalho do worker de cron, como as
-- sessões expiradas.
GRANT SELECT ON TABLE "recuperacoes_senha" TO casa_auth;--> statement-breakpoint
GRANT INSERT ("morador_id", "codigo_hash") ON "recuperacoes_senha" TO casa_auth;--> statement-breakpoint
GRANT UPDATE ("usado_em", "tentativas") ON "recuperacoes_senha" TO casa_auth;--> statement-breakpoint

-- Trocar a senha é UPDATE de uma coluna só. Sem e-mail, sem apelido, sem
-- casa_id: o código prova posse da caixa de e-mail, e isso dá direito a trocar
-- a senha daquela conta, nada mais.
GRANT UPDATE ("hash_senha") ON "moradores" TO casa_auth;
