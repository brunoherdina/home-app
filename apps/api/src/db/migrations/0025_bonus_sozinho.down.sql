-- Inverso de 0025_bonus_sozinho.sql.
--
-- O bônus volta a ser só a marca manual "todo mundo detesta". As marcas de
-- cada pessoa (0024) ficam como estão.

DROP FUNCTION IF EXISTS todos_os_adultos_detestam(uuid);--> statement-breakpoint
DROP POLICY IF EXISTS "funcoes_leem_os_adultos" ON "moradores";--> statement-breakpoint
DROP POLICY IF EXISTS "funcoes_leem_as_preferencias" ON "preferencias";
