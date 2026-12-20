-- Inverso de 0027_ajuste_do_bonus.sql.
--
-- O ajuste se perde: o bônus volta a ser o +2 fixo, ligado em toda casa.

DROP POLICY IF EXISTS "adulto_ajusta_o_bonus_da_casa" ON "casas";--> statement-breakpoint
REVOKE UPDATE ("bonus_ativo", "bonus_pontos") ON "casas" FROM casa_app;--> statement-breakpoint
ALTER TABLE "casas" DROP CONSTRAINT IF EXISTS "bonus_de_1_a_5";--> statement-breakpoint
ALTER TABLE "casas" DROP COLUMN IF EXISTS "bonus_pontos";--> statement-breakpoint
ALTER TABLE "casas" DROP COLUMN IF EXISTS "bonus_ativo";
