-- Inverso de 0020_tarefas_obrigatorias.sql.
--
-- A obrigatória vira uma Fixa comum ao descer: os dias e o período se perdem,
-- e ela volta a aparecer todo dia. Quem desce aceita isso.

-- As policies voltam às de 0009, sem a regra da obrigatória.
DROP POLICY "morador_cria_tarefa_na_propria_casa" ON "tarefas";--> statement-breakpoint
CREATE POLICY "morador_cria_tarefa_na_propria_casa" ON "tarefas"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND (
      "responsavel_id" IS NULL
      OR "responsavel_id" IN (
        SELECT id FROM moradores
        WHERE casa_id = casa_atual()
          AND ("tarefas"."modo" <> 'rodizio' OR papel = 'adulto')
      )
    )
  );--> statement-breakpoint

DROP POLICY "morador_edita_as_tarefas_da_casa" ON "tarefas";--> statement-breakpoint
CREATE POLICY "morador_edita_as_tarefas_da_casa" ON "tarefas"
  FOR UPDATE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto')
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND (
      "responsavel_id" IS NULL
      OR "responsavel_id" IN (
        SELECT id FROM moradores
        WHERE casa_id = casa_atual()
          AND ("tarefas"."modo" <> 'rodizio' OR papel = 'adulto')
      )
    )
  );--> statement-breakpoint

ALTER TABLE "tarefas" DROP CONSTRAINT IF EXISTS "obrigatoria_fim_depois_do_inicio";--> statement-breakpoint
ALTER TABLE "tarefas" DROP CONSTRAINT IF EXISTS "obrigatoria_tem_dias";--> statement-breakpoint
ALTER TABLE "tarefas" DROP CONSTRAINT IF EXISTS "obrigatoria_so_em_fixa_recorrente";--> statement-breakpoint
ALTER TABLE "tarefas" DROP COLUMN IF EXISTS "fim";--> statement-breakpoint
ALTER TABLE "tarefas" DROP COLUMN IF EXISTS "inicio";--> statement-breakpoint
ALTER TABLE "tarefas" DROP COLUMN IF EXISTS "dias_da_semana";--> statement-breakpoint
ALTER TABLE "tarefas" DROP COLUMN IF EXISTS "obrigatoria";
