-- Inverso de 0009_crianca_moradora.sql.
--
-- Só desce sem criança cadastrada: voltar o e-mail para NOT NULL com criança
-- na tabela falharia no meio, e apagar as crianças para conseguir descer seria
-- apagar moradores de verdade. A recusa aqui é a mensagem clara do problema.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM moradores WHERE papel = 'crianca') THEN
    RAISE EXCEPTION 'há crianças cadastradas — 0009 não desce sem antes tratar essas contas';
  END IF;
END;
$$;--> statement-breakpoint

DROP FUNCTION IF EXISTS cria_crianca(text, text);--> statement-breakpoint
DROP POLICY IF EXISTS "cria_crianca_insere_a_crianca" ON "moradores";--> statement-breakpoint

-- As policies voltam à forma de 0006/0007 (sem o papel).
DROP POLICY IF EXISTS "morador_conclui_na_propria_casa" ON "conclusoes";--> statement-breakpoint
CREATE POLICY "morador_conclui_na_propria_casa" ON "conclusoes"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    AND "tarefa_id" IN (SELECT id FROM tarefas WHERE casa_id = casa_atual())
  );--> statement-breakpoint

DROP POLICY IF EXISTS "morador_convida_para_a_propria_casa" ON "convites";--> statement-breakpoint
CREATE POLICY "morador_convida_para_a_propria_casa" ON "convites"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND "criado_por" = nullif(current_setting('app.current_user_id', true), '')::uuid
  );--> statement-breakpoint

DROP POLICY IF EXISTS "morador_apaga_as_tarefas_da_casa" ON "tarefas";--> statement-breakpoint
CREATE POLICY "morador_apaga_as_tarefas_da_casa" ON "tarefas"
  FOR DELETE TO casa_app
  USING ("casa_id" = casa_atual());--> statement-breakpoint

DROP POLICY IF EXISTS "morador_edita_as_tarefas_da_casa" ON "tarefas";--> statement-breakpoint
CREATE POLICY "morador_edita_as_tarefas_da_casa" ON "tarefas"
  FOR UPDATE TO casa_app
  USING ("casa_id" = casa_atual())
  WITH CHECK (
    "casa_id" = casa_atual()
    AND (
      "responsavel_id" IS NULL
      OR "responsavel_id" IN (SELECT id FROM moradores WHERE casa_id = casa_atual())
    )
  );--> statement-breakpoint

DROP POLICY IF EXISTS "morador_cria_tarefa_na_propria_casa" ON "tarefas";--> statement-breakpoint
CREATE POLICY "morador_cria_tarefa_na_propria_casa" ON "tarefas"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND (
      "responsavel_id" IS NULL
      OR "responsavel_id" IN (SELECT id FROM moradores WHERE casa_id = casa_atual())
    )
  );--> statement-breakpoint

REVOKE SELECT ("papel") ON "moradores" FROM casa_app;--> statement-breakpoint
DROP FUNCTION IF EXISTS papel_atual();--> statement-breakpoint

ALTER TABLE "moradores" DROP CONSTRAINT IF EXISTS "email_so_falta_para_crianca";--> statement-breakpoint
ALTER TABLE "moradores" DROP CONSTRAINT IF EXISTS "moradores_criado_por_moradores_id_fk";--> statement-breakpoint
ALTER TABLE "moradores" DROP COLUMN IF EXISTS "criado_por";--> statement-breakpoint
ALTER TABLE "moradores" DROP COLUMN IF EXISTS "papel";--> statement-breakpoint
ALTER TABLE "moradores" ALTER COLUMN "email" SET NOT NULL;--> statement-breakpoint
DROP TYPE IF EXISTS "papel_morador";
