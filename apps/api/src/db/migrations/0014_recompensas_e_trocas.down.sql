-- Inverso de 0014_recompensas_e_trocas.sql.
--
-- Só desce sem troca registrada: o CHECK da 0011 recusa pedido de troca, e
-- apagar as trocas para conseguir descer seria apagar o histórico do saldo.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pedidos WHERE tipo = 'trocar_recompensa') THEN
    RAISE EXCEPTION 'há trocas registradas — 0014 não desce sem antes tratar esses pedidos';
  END IF;
END;
$$;--> statement-breakpoint

DROP TRIGGER IF EXISTS "saldo_cobre_a_troca" ON "pedidos";--> statement-breakpoint
DROP FUNCTION IF EXISTS confere_saldo_da_troca();--> statement-breakpoint

REVOKE INSERT ("recompensa_id", "custo", "minutos") ON "pedidos" FROM casa_app;--> statement-breakpoint

-- A policy de pedir volta à forma da 0011.
DROP POLICY IF EXISTS "crianca_pede_por_si" ON "pedidos";--> statement-breakpoint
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

ALTER TABLE "pedidos" DROP CONSTRAINT IF EXISTS "pedido_tem_o_alvo_do_tipo";--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedido_tem_o_alvo_do_tipo"
  CHECK ("tipo" = 'concluir_tarefa' AND "tarefa_id" IS NOT NULL);--> statement-breakpoint

DROP INDEX IF EXISTS "pedidos_crianca_id_tipo_idx";--> statement-breakpoint
ALTER TABLE "pedidos" DROP CONSTRAINT IF EXISTS "pedidos_recompensa_id_recompensas_id_fk";--> statement-breakpoint
ALTER TABLE "pedidos" DROP COLUMN IF EXISTS "minutos";--> statement-breakpoint
ALTER TABLE "pedidos" DROP COLUMN IF EXISTS "custo";--> statement-breakpoint
ALTER TABLE "pedidos" DROP COLUMN IF EXISTS "recompensa_id";--> statement-breakpoint

REVOKE ALL ON TABLE "recompensas" FROM casa_app;--> statement-breakpoint
DROP POLICY IF EXISTS "adulto_edita_recompensa" ON "recompensas";--> statement-breakpoint
DROP POLICY IF EXISTS "adulto_cria_recompensa" ON "recompensas";--> statement-breakpoint
DROP POLICY IF EXISTS "casa_le_as_recompensas" ON "recompensas";--> statement-breakpoint
DROP TABLE IF EXISTS "recompensas";
