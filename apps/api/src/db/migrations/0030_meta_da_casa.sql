CREATE TABLE "metas_da_casa" (
	"casa_id" uuid PRIMARY KEY NOT NULL,
	"pontos" smallint NOT NULL,
	"recompensa" text NOT NULL,
	"atualizada_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "metas_da_casa" ADD CONSTRAINT "metas_da_casa_casa_id_casas_id_fk" FOREIGN KEY ("casa_id") REFERENCES "public"."casas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0042 — a meta da casa: uma por casa, em pontos por semana, com uma
-- recompensa que é de todo mundo. Quanto já foi não mora aqui: é a soma da
-- casa em `conclusoes`, de segunda a domingo, lida na hora. A tabela não tem
-- coluna de morador: nem quem combinou, nem quem pôs quanto.

ALTER TABLE "metas_da_casa" ADD CONSTRAINT "meta_de_1_a_2000"
  CHECK ("pontos" BETWEEN 1 AND 2000);--> statement-breakpoint
ALTER TABLE "metas_da_casa" ADD CONSTRAINT "recompensa_da_meta_com_texto"
  CHECK (char_length(btrim("recompensa")) BETWEEN 1 AND 60);--> statement-breakpoint

ALTER TABLE "metas_da_casa" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "metas_da_casa" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Todo mundo da casa vê a barra, a criança também. Combinar, trocar e tirar é
-- de qualquer adulto.
CREATE POLICY "casa_le_a_meta" ON "metas_da_casa"
  FOR SELECT TO casa_app
  USING ("casa_id" = casa_atual());--> statement-breakpoint
CREATE POLICY "adulto_combina_a_meta" ON "metas_da_casa"
  FOR INSERT TO casa_app
  WITH CHECK ("casa_id" = casa_atual() AND papel_atual() = 'adulto');--> statement-breakpoint
CREATE POLICY "adulto_troca_a_meta" ON "metas_da_casa"
  FOR UPDATE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto')
  WITH CHECK ("casa_id" = casa_atual() AND papel_atual() = 'adulto');--> statement-breakpoint
CREATE POLICY "adulto_tira_a_meta" ON "metas_da_casa"
  FOR DELETE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto');--> statement-breakpoint

GRANT SELECT, INSERT, DELETE ON TABLE "metas_da_casa" TO casa_app;--> statement-breakpoint
GRANT UPDATE ("pontos", "recompensa", "atualizada_em") ON TABLE "metas_da_casa" TO casa_app;
