CREATE TYPE "public"."estado_de_pedido" AS ENUM('pendente', 'aprovado', 'recusado');--> statement-breakpoint
CREATE TYPE "public"."tipo_de_pedido" AS ENUM('concluir_tarefa', 'trocar_recompensa');--> statement-breakpoint
CREATE TABLE "pedidos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"casa_id" uuid NOT NULL,
	"crianca_id" uuid NOT NULL,
	"tipo" "tipo_de_pedido" NOT NULL,
	"tarefa_id" uuid,
	"estado" "estado_de_pedido" DEFAULT 'pendente' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"decidido_por" uuid,
	"decidido_em" timestamp with time zone,
	"dia" date GENERATED ALWAYS AS ((("criado_em" AT TIME ZONE 'America/Sao_Paulo'))::date) STORED NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conclusoes" ADD COLUMN "pedido_id" uuid;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_casa_id_casas_id_fk" FOREIGN KEY ("casa_id") REFERENCES "public"."casas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_crianca_id_moradores_id_fk" FOREIGN KEY ("crianca_id") REFERENCES "public"."moradores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_tarefa_id_tarefas_id_fk" FOREIGN KEY ("tarefa_id") REFERENCES "public"."tarefas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_decidido_por_moradores_id_fk" FOREIGN KEY ("decidido_por") REFERENCES "public"."moradores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pedidos_casa_id_estado_idx" ON "pedidos" USING btree ("casa_id","estado");--> statement-breakpoint
CREATE UNIQUE INDEX "pedidos_uma_conclusao_por_dia" ON "pedidos" USING btree ("tarefa_id","crianca_id","dia") WHERE "estado" <> 'recusado' AND "tipo" = 'concluir_tarefa';--> statement-breakpoint
ALTER TABLE "conclusoes" ADD CONSTRAINT "conclusoes_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "public"."pedidos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conclusoes" ADD CONSTRAINT "conclusoes_pedido_id_unique" UNIQUE("pedido_id");--> statement-breakpoint
-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0019 — a criança conclui tarefa pedindo; um adulto confirma. O pedido é
-- uma linha própria, e não uma conclusão "pendente", para `conclusoes`
-- continuar sendo só o que aconteceu: pontos de pedido pendente não existem em
-- lugar nenhum, então não há soma que precise lembrar de filtrá-los.

-- Cada tipo tem o seu alvo. Nesta fatia só `concluir_tarefa` é aceito; a 0012
-- troca o CHECK quando `recompensas` existir.
ALTER TABLE "pedidos" ADD CONSTRAINT "pedido_tem_o_alvo_do_tipo"
  CHECK ("tipo" = 'concluir_tarefa' AND "tarefa_id" IS NOT NULL);--> statement-breakpoint

-- Decisão só fora de `pendente`, e pendente sem decisão. `decidido_por` pode
-- virar NULL depois (conta apagada, FK `set null`), `decidido_em` não.
ALTER TABLE "pedidos" ADD CONSTRAINT "decisao_so_fora_de_pendente"
  CHECK (
    ("estado" = 'pendente' AND "decidido_em" IS NULL AND "decidido_por" IS NULL)
    OR ("estado" <> 'pendente' AND "decidido_em" IS NOT NULL)
  );--> statement-breakpoint

ALTER TABLE "pedidos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pedidos" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Ler: adulto vê os pedidos da casa toda (é ele quem confirma, decisão 4:
-- qualquer adulto); criança vê só os dela.
CREATE POLICY "casa_le_os_pedidos" ON "pedidos"
  FOR SELECT TO casa_app
  USING (
    "casa_id" = casa_atual()
    AND (
      papel_atual() = 'adulto'
      OR "crianca_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    )
  );--> statement-breakpoint

-- Pedir: só criança, em nome dela mesma, nascendo pendente, para uma tarefa da
-- casa que ela pode fazer — Aberta, ou Fixo/Rodízio em que ela é a responsável.
-- Rodízio de outra pessoa fica de fora: criança não entra na fila (decisão 3) e
-- concluir a vez de alguém andaria a fila por ela.
CREATE POLICY "crianca_pede_por_si" ON "pedidos"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'crianca'
    AND "crianca_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    AND "estado" = 'pendente'
    AND "tipo" = 'concluir_tarefa'
    AND "tarefa_id" IN (
      SELECT id FROM tarefas
       WHERE casa_id = casa_atual()
         AND (
           modo = 'aberta'
           OR responsavel_id = nullif(current_setting('app.current_user_id', true), '')::uuid
         )
    )
  );--> statement-breakpoint

-- Decidir: só adulto, só pedido pendente da casa, e a decisão sai assinada por
-- quem decidiu. USING pega a linha em `pendente`; WITH CHECK impede que ela
-- volte para `pendente` ou saia com a assinatura de outro adulto.
CREATE POLICY "adulto_decide_o_pedido" ON "pedidos"
  FOR UPDATE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto' AND "estado" = 'pendente')
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND "estado" IN ('aprovado', 'recusado')
    AND "decidido_por" = nullif(current_setting('app.current_user_id', true), '')::uuid
  );--> statement-breakpoint

-- Grants por coluna: a criança escreve o que pede, o adulto escreve a decisão,
-- e ninguém reescreve o pedido depois (tipo, tarefa, criança). Sem DELETE.
GRANT SELECT ON TABLE "pedidos" TO casa_app;--> statement-breakpoint
GRANT INSERT ("casa_id", "crianca_id", "tipo", "tarefa_id") ON "pedidos" TO casa_app;--> statement-breakpoint
GRANT UPDATE ("estado", "decidido_por", "decidido_em") ON "pedidos" TO casa_app;--> statement-breakpoint

-- ── Conclusões: dois ramos, os dois de adulto.
--   1. Adulto conclui por si — a regra da 0007 (com o papel da 0009), e sem
--      pedido.
--   2. Adulto grava a conclusão de uma criança — só com um pedido que ELE
--      aprovou, da mesma tarefa e da mesma criança. É isso que impede "dar
--      pontos" a uma criança sem que ela tenha pedido, e impede um adulto de
--      gravar conclusão com o pedido que outro adulto aprovou. O UNIQUE em
--      `pedido_id` impede gravar duas vezes.
DROP POLICY "morador_conclui_na_propria_casa" ON "conclusoes";--> statement-breakpoint
CREATE POLICY "morador_conclui_na_propria_casa" ON "conclusoes"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND "tarefa_id" IN (SELECT id FROM tarefas WHERE casa_id = casa_atual())
    AND (
      (
        "pedido_id" IS NULL
        AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
      )
      OR "pedido_id" IN (
        SELECT p.id FROM pedidos p
         WHERE p.casa_id = casa_atual()
           AND p.estado = 'aprovado'
           AND p.decidido_por = nullif(current_setting('app.current_user_id', true), '')::uuid
           AND p.tarefa_id = "conclusoes"."tarefa_id"
           AND p.crianca_id = "conclusoes"."morador_id"
      )
    )
  );
