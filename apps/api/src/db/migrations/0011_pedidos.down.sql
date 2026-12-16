-- Inverso de 0011_pedidos.sql. A policy de conclusões volta à forma da 0009.
DROP POLICY IF EXISTS "morador_conclui_na_propria_casa" ON "conclusoes";--> statement-breakpoint
CREATE POLICY "morador_conclui_na_propria_casa" ON "conclusoes"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    AND "tarefa_id" IN (SELECT id FROM tarefas WHERE casa_id = casa_atual())
  );--> statement-breakpoint

ALTER TABLE "conclusoes" DROP CONSTRAINT IF EXISTS "conclusoes_pedido_id_unique";--> statement-breakpoint
ALTER TABLE "conclusoes" DROP CONSTRAINT IF EXISTS "conclusoes_pedido_id_pedidos_id_fk";--> statement-breakpoint
ALTER TABLE "conclusoes" DROP COLUMN IF EXISTS "pedido_id";--> statement-breakpoint

REVOKE UPDATE ("estado", "decidido_por", "decidido_em") ON "pedidos" FROM casa_app;--> statement-breakpoint
REVOKE INSERT ("casa_id", "crianca_id", "tipo", "tarefa_id") ON "pedidos" FROM casa_app;--> statement-breakpoint
REVOKE SELECT ON TABLE "pedidos" FROM casa_app;--> statement-breakpoint

DROP POLICY IF EXISTS "adulto_decide_o_pedido" ON "pedidos";--> statement-breakpoint
DROP POLICY IF EXISTS "crianca_pede_por_si" ON "pedidos";--> statement-breakpoint
DROP POLICY IF EXISTS "casa_le_os_pedidos" ON "pedidos";--> statement-breakpoint

DROP TABLE IF EXISTS "pedidos";--> statement-breakpoint
DROP TYPE IF EXISTS "tipo_de_pedido";--> statement-breakpoint
DROP TYPE IF EXISTS "estado_de_pedido";
