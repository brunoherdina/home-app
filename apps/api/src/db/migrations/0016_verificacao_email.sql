CREATE TABLE "verificacoes_email" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"morador_id" uuid NOT NULL,
	"codigo_hash" text NOT NULL,
	"expira_em" timestamp with time zone DEFAULT now() + interval '24 hours' NOT NULL,
	"usado_em" timestamp with time zone,
	"tentativas" smallint DEFAULT 0 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "verificacoes_email" ADD CONSTRAINT "verificacoes_email_morador_id_moradores_id_fk" FOREIGN KEY ("morador_id") REFERENCES "public"."moradores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "verificacoes_email_morador_id_idx" ON "verificacoes_email" USING btree ("morador_id");--> statement-breakpoint
-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0025 — confirmar o e-mail com um código de 6 números. O desenho é o da
-- recuperação de senha (0012): só o hash no banco, validade e contador
-- decididos aqui, casa_auth com GRANT por coluna. A diferença é QUEM pede: a
-- conta já existe e está logada, então a rota prova a identidade pelo access
-- token e escopa o casa_auth pelo id do token (ver routes/conta.ts).
--
-- Nenhuma linha de moradores muda: contas antigas seguem entrando, com
-- email_verificado_em nulo, e confirmam quando quiserem. Confirmar não é
-- condição para nada ainda (ADR-0025).

ALTER TABLE "verificacoes_email" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "verificacoes_email" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- USING (true) pelo mesmo motivo de 0001 e 0012: o casa_auth não tem GUC de
-- identidade. O limite dele é o GRANT abaixo.
CREATE POLICY "auth_opera_verificacoes_email" ON "verificacoes_email"
  FOR ALL TO casa_auth
  USING (true) WITH CHECK (true);--> statement-breakpoint

-- Pedir código INSERE (só morador e hash). Conferir LÊ com FOR UPDATE e
-- ATUALIZA o contador ou marca o uso. Sem DELETE: limpeza é do worker de cron.
GRANT SELECT ON TABLE "verificacoes_email" TO casa_auth;--> statement-breakpoint
GRANT INSERT ("morador_id", "codigo_hash") ON "verificacoes_email" TO casa_auth;--> statement-breakpoint
GRANT UPDATE ("usado_em", "tentativas") ON "verificacoes_email" TO casa_auth;--> statement-breakpoint

-- Confirmar é UPDATE de uma coluna só. O código prova posse da caixa de
-- e-mail, e isso dá direito a marcar aquele e-mail como confirmado, nada mais:
-- trocar o e-mail continua sem GRANT.
GRANT UPDATE ("email_verificado_em") ON "moradores" TO casa_auth;
