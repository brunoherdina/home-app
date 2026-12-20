-- Inverso de 0026_quem_ve_as_marcas.sql.
--
-- As duas chaves de quem vê as marcas se perdem. Marcas que uma criança já
-- tenha feito ficam na tabela, visíveis só para ela; a policy de 0024 volta a
-- deixar só adulto marcar.

-- O bônus automático volta a olhar a marca de todos os adultos, com a chave
-- ou sem (a definição de 0025). Antes de a coluna sumir.
CREATE OR REPLACE FUNCTION todos_os_adultos_detestam(p_tarefa uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    WITH adultos AS (
      SELECT m.id FROM moradores m
       WHERE m.casa_id = casa_atual() AND m.papel = 'adulto'
    )
    SELECT (SELECT count(*) FROM adultos) >= 2
       AND NOT EXISTS (
         SELECT 1 FROM adultos a
          WHERE NOT EXISTS (
            SELECT 1 FROM preferencias p
             WHERE p.tarefa_id = p_tarefa
               AND p.casa_id = casa_atual()
               AND p.morador_id = a.id
               AND p.valor = 'detesto'
          )
       )
  $$;--> statement-breakpoint

DROP POLICY IF EXISTS "troca_a_propria_preferencia" ON "preferencias";--> statement-breakpoint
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

DROP POLICY IF EXISTS "marca_a_propria_preferencia" ON "preferencias";--> statement-breakpoint
CREATE POLICY "adulto_marca_a_propria_preferencia" ON "preferencias"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    AND papel_atual() = 'adulto'
    AND "tarefa_id" IN (SELECT id FROM tarefas WHERE casa_id = casa_atual())
  );--> statement-breakpoint

DROP POLICY IF EXISTS "le_a_propria_preferencia" ON "preferencias";--> statement-breakpoint
CREATE POLICY "le_a_propria_preferencia" ON "preferencias"
  FOR SELECT TO casa_app
  USING (
    "casa_id" = casa_atual()
    AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
  );--> statement-breakpoint

ALTER TABLE "ajustes_da_crianca" DROP COLUMN IF EXISTS "adultos_veem_preferencias";--> statement-breakpoint
ALTER TABLE "moradores" DROP COLUMN IF EXISTS "mostra_preferencias";
