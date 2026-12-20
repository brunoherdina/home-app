CREATE TABLE "preferencias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"casa_id" uuid NOT NULL,
	"morador_id" uuid NOT NULL,
	"tarefa_id" uuid NOT NULL,
	"valor" text NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "preferencias" ADD CONSTRAINT "preferencias_casa_id_casas_id_fk" FOREIGN KEY ("casa_id") REFERENCES "public"."casas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preferencias" ADD CONSTRAINT "preferencias_morador_id_moradores_id_fk" FOREIGN KEY ("morador_id") REFERENCES "public"."moradores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preferencias" ADD CONSTRAINT "preferencias_tarefa_id_tarefas_id_fk" FOREIGN KEY ("tarefa_id") REFERENCES "public"."tarefas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "preferencias_uma_por_tarefa" ON "preferencias" USING btree ("morador_id","tarefa_id");--> statement-breakpoint

-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0035 — o que cada pessoa acha de uma tarefa: "curto" ou "detesto".
-- "Tanto faz" é não ter linha. A regra é a do manifesto §2.2: a preferência
-- de uma pessoa nunca aparece para os outros. Por isso todas as policies
-- abaixo exigem que a linha seja de quem pergunta — nem quem mora junto lê.

ALTER TABLE "preferencias" ADD CONSTRAINT "valor_curto_ou_detesto"
  CHECK ("valor" IN ('curto', 'detesto'));--> statement-breakpoint

ALTER TABLE "preferencias" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "preferencias" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Ler: só a própria linha. Não há leitura "da casa".
CREATE POLICY "le_a_propria_preferencia" ON "preferencias"
  FOR SELECT TO casa_app
  USING (
    "casa_id" = casa_atual()
    AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
  );--> statement-breakpoint

-- Marcar: a própria linha, numa tarefa da própria casa, e só adulto por
-- enquanto (a criança entra numa fatia própria, quando o Bruno decidir como).
-- A subquery de tarefas roda sob a RLS de `tarefas` (mesma casa).
CREATE POLICY "adulto_marca_a_propria_preferencia" ON "preferencias"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    AND papel_atual() = 'adulto'
    AND "tarefa_id" IN (SELECT id FROM tarefas WHERE casa_id = casa_atual())
  );--> statement-breakpoint

CREATE POLICY "adulto_troca_a_propria_preferencia" ON "preferencias"
  FOR UPDATE TO casa_app
  USING (
    "casa_id" = casa_atual()
    AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
  )
  WITH CHECK (
    "casa_id" = casa_atual()
    AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    AND papel_atual() = 'adulto'
  );--> statement-breakpoint

-- Voltar para "tanto faz" é apagar a própria linha.
CREATE POLICY "apaga_a_propria_preferencia" ON "preferencias"
  FOR DELETE TO casa_app
  USING (
    "casa_id" = casa_atual()
    AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
  );--> statement-breakpoint

-- Quem é e de que tarefa não mudam depois de marcar: UPDATE só no valor.
-- `id` e `atualizado_em` entram no INSERT porque o Drizzle lista toda coluna
-- (com `default`) no insert que monta.
GRANT SELECT, DELETE ON TABLE "preferencias" TO casa_app;--> statement-breakpoint
GRANT INSERT ("id", "casa_id", "morador_id", "tarefa_id", "valor", "atualizado_em") ON "preferencias" TO casa_app;--> statement-breakpoint
GRANT UPDATE ("valor", "atualizado_em") ON "preferencias" TO casa_app;
