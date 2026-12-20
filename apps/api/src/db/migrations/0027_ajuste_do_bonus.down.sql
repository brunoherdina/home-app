-- Inverso de 0027_ajuste_do_bonus.sql.
--
-- O ajuste e o registro das mudanças se perdem: o bônus volta a ser o +2
-- fixo, ligado em toda casa.

DROP FUNCTION IF EXISTS recusa_mudanca_do_bonus(uuid);--> statement-breakpoint
DROP FUNCTION IF EXISTS aprova_mudanca_do_bonus(uuid);--> statement-breakpoint
DROP FUNCTION IF EXISTS propoe_mudanca_do_bonus(boolean, smallint);--> statement-breakpoint
DROP FUNCTION IF EXISTS confere_mudanca_do_bonus();--> statement-breakpoint
DROP POLICY IF EXISTS "funcoes_ajustam_o_bonus" ON "casas";--> statement-breakpoint
DROP POLICY IF EXISTS "funcoes_leem_as_casas" ON "casas";--> statement-breakpoint
DROP TABLE IF EXISTS "aprovacoes_do_bonus";--> statement-breakpoint
DROP TABLE IF EXISTS "mudancas_do_bonus";--> statement-breakpoint
ALTER TABLE "casas" DROP CONSTRAINT IF EXISTS "bonus_de_1_a_5";--> statement-breakpoint
ALTER TABLE "casas" DROP COLUMN IF EXISTS "bonus_pontos";--> statement-breakpoint
ALTER TABLE "casas" DROP COLUMN IF EXISTS "bonus_ativo";
