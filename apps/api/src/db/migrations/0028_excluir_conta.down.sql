-- Inverso de 0028_excluir_conta.sql.
--
-- Conta excluída não volta: o down só tira a porta de excluir.

DROP FUNCTION IF EXISTS exclui_conta();--> statement-breakpoint
DROP POLICY IF EXISTS "exclui_conta_apaga_a_casa_vazia" ON "casas";--> statement-breakpoint
DROP POLICY IF EXISTS "exclui_conta_apaga_o_proprio" ON "moradores";
