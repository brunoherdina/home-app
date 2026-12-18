-- Inverso de 0019_recompensa_sem_tempo_e_remover.sql.
--
-- A 0014 exige tempo em toda recompensa. A que não tem tempo desce como 1 h, e
-- a troca dela já pedida também: quem desce aceita essa mudança de sentido. A
-- recompensa removida volta para a lista do adulto, inativa.
--
-- O UPDATE corre com o FORCE RLS desligado por um instante: com ele ligado, o
-- dono também passa pelas policies, que são só do casa_app, e o UPDATE não
-- acharia linha nenhuma.
ALTER TABLE "recompensas" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pedidos" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
UPDATE "recompensas" SET "minutos" = 60 WHERE "minutos" IS NULL;--> statement-breakpoint
UPDATE "pedidos" SET "minutos" = 60 WHERE "tipo" = 'trocar_recompensa' AND "minutos" IS NULL;--> statement-breakpoint
ALTER TABLE "pedidos" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "recompensas" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- A policy de pedir volta à forma da 0014.
DROP POLICY IF EXISTS "crianca_pede_por_si" ON "pedidos";--> statement-breakpoint
CREATE POLICY "crianca_pede_por_si" ON "pedidos"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'crianca'
    AND "crianca_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    AND "estado" = 'pendente'
    AND (
      (
        "tipo" = 'concluir_tarefa'
        AND "tarefa_id" IN (
          SELECT id FROM tarefas
           WHERE casa_id = casa_atual()
             AND (
               modo = 'aberta'
               OR responsavel_id = nullif(current_setting('app.current_user_id', true), '')::uuid
             )
        )
      )
      OR (
        "tipo" = 'trocar_recompensa'
        AND ("recompensa_id", "custo", "minutos") IN (
          SELECT id, custo, minutos FROM recompensas
           WHERE casa_id = casa_atual() AND ativa
        )
      )
    )
  );--> statement-breakpoint

ALTER TABLE "pedidos" DROP CONSTRAINT IF EXISTS "pedido_tem_o_alvo_do_tipo";--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedido_tem_o_alvo_do_tipo"
  CHECK (
    (
      "tipo" = 'concluir_tarefa'
      AND "tarefa_id" IS NOT NULL
      AND "recompensa_id" IS NULL AND "custo" IS NULL AND "minutos" IS NULL
    )
    OR (
      "tipo" = 'trocar_recompensa'
      AND "tarefa_id" IS NULL
      AND "recompensa_id" IS NOT NULL AND "custo" > 0 AND "minutos" > 0
    )
  );--> statement-breakpoint

REVOKE UPDATE ("removida_em") ON "recompensas" FROM casa_app;--> statement-breakpoint
DROP POLICY IF EXISTS "adulto_edita_recompensa" ON "recompensas";--> statement-breakpoint
CREATE POLICY "adulto_edita_recompensa" ON "recompensas"
  FOR UPDATE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto')
  WITH CHECK ("casa_id" = casa_atual() AND papel_atual() = 'adulto');--> statement-breakpoint

ALTER TABLE "recompensas" DROP CONSTRAINT IF EXISTS "recompensa_removida_fica_inativa";--> statement-breakpoint
ALTER TABLE "recompensas" DROP COLUMN IF EXISTS "removida_em";--> statement-breakpoint
ALTER TABLE "recompensas" ALTER COLUMN "minutos" SET NOT NULL;
