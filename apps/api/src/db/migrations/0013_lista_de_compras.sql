CREATE TABLE "itens_de_compra" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"casa_id" uuid NOT NULL,
	"lista_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"quantidade" text,
	"comprado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "listas_de_compra" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"casa_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"tarefa_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "itens_de_compra" ADD CONSTRAINT "itens_de_compra_casa_id_casas_id_fk" FOREIGN KEY ("casa_id") REFERENCES "public"."casas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "itens_de_compra" ADD CONSTRAINT "itens_de_compra_lista_id_listas_de_compra_id_fk" FOREIGN KEY ("lista_id") REFERENCES "public"."listas_de_compra"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listas_de_compra" ADD CONSTRAINT "listas_de_compra_casa_id_casas_id_fk" FOREIGN KEY ("casa_id") REFERENCES "public"."casas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listas_de_compra" ADD CONSTRAINT "listas_de_compra_tarefa_id_tarefas_id_fk" FOREIGN KEY ("tarefa_id") REFERENCES "public"."tarefas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "itens_de_compra_lista_id_idx" ON "itens_de_compra" USING btree ("lista_id");--> statement-breakpoint
CREATE INDEX "listas_de_compra_casa_id_idx" ON "listas_de_compra" USING btree ("casa_id");--> statement-breakpoint
CREATE UNIQUE INDEX "listas_de_compra_nome_por_casa" ON "listas_de_compra" USING btree ("casa_id",lower("nome"));--> statement-breakpoint

-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0021 — lista de compras por lugar, antes do realtime. Nenhuma das duas
-- tabelas tem coluna de morador: não há como contar item por pessoa (§2,
-- regra 1). A criança vê e adiciona item; o resto é de adulto (papel_atual()).

ALTER TABLE "listas_de_compra" ADD CONSTRAINT "lista_nome_de_1_a_30"
  CHECK (char_length(btrim("nome")) BETWEEN 1 AND 30);--> statement-breakpoint
ALTER TABLE "itens_de_compra" ADD CONSTRAINT "item_nome_de_1_a_60"
  CHECK (char_length(btrim("nome")) BETWEEN 1 AND 60);--> statement-breakpoint
ALTER TABLE "itens_de_compra" ADD CONSTRAINT "item_quantidade_ate_30"
  CHECK ("quantidade" IS NULL OR char_length(btrim("quantidade")) BETWEEN 1 AND 30);--> statement-breakpoint

ALTER TABLE "listas_de_compra" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "listas_de_compra" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "itens_de_compra" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "itens_de_compra" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- ── Listas. Toda a casa lê; só adulto cria, renomeia, liga a tarefa e apaga.
-- A tarefa ligada tem que ser da casa: a policy recusa a de outra casa, como
-- recusa responsável de fora em `tarefas`.
CREATE POLICY "casa_le_as_listas" ON "listas_de_compra"
  FOR SELECT TO casa_app
  USING ("casa_id" = casa_atual());--> statement-breakpoint

CREATE POLICY "adulto_cria_lista" ON "listas_de_compra"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND ("tarefa_id" IS NULL OR "tarefa_id" IN (SELECT id FROM tarefas WHERE casa_id = casa_atual()))
  );--> statement-breakpoint

CREATE POLICY "adulto_edita_lista" ON "listas_de_compra"
  FOR UPDATE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto')
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND ("tarefa_id" IS NULL OR "tarefa_id" IN (SELECT id FROM tarefas WHERE casa_id = casa_atual()))
  );--> statement-breakpoint

CREATE POLICY "adulto_apaga_lista" ON "listas_de_compra"
  FOR DELETE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto');--> statement-breakpoint

-- ── Itens. Toda a casa lê e adiciona, numa lista da própria casa (a criança
-- também: "acabou o leite"). Marcar comprado e apagar é de adulto, que é quem
-- faz a compra.
CREATE POLICY "casa_le_os_itens" ON "itens_de_compra"
  FOR SELECT TO casa_app
  USING ("casa_id" = casa_atual());--> statement-breakpoint

CREATE POLICY "morador_adiciona_item" ON "itens_de_compra"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND "comprado_em" IS NULL
    AND "lista_id" IN (SELECT id FROM listas_de_compra WHERE casa_id = casa_atual())
  );--> statement-breakpoint

CREATE POLICY "adulto_marca_item" ON "itens_de_compra"
  FOR UPDATE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto')
  WITH CHECK ("casa_id" = casa_atual() AND papel_atual() = 'adulto');--> statement-breakpoint

CREATE POLICY "adulto_apaga_item" ON "itens_de_compra"
  FOR DELETE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto');--> statement-breakpoint

-- Grants por coluna: ninguém troca a casa de uma lista, nem o item de lista.
-- Do item, só `comprado_em` muda depois de criado.
GRANT SELECT, DELETE ON TABLE "listas_de_compra" TO casa_app;--> statement-breakpoint
GRANT INSERT ("casa_id", "nome", "tarefa_id") ON "listas_de_compra" TO casa_app;--> statement-breakpoint
GRANT UPDATE ("nome", "tarefa_id") ON "listas_de_compra" TO casa_app;--> statement-breakpoint
GRANT SELECT, DELETE ON TABLE "itens_de_compra" TO casa_app;--> statement-breakpoint
GRANT INSERT ("casa_id", "lista_id", "nome", "quantidade") ON "itens_de_compra" TO casa_app;--> statement-breakpoint
GRANT UPDATE ("comprado_em") ON "itens_de_compra" TO casa_app;
