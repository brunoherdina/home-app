-- Inverso de 0023_usos_da_troca.sql.
--
-- O tempo usado de cada troca se perde; as trocas e o saldo ficam como estão.

DROP TABLE IF EXISTS "usos_da_troca";--> statement-breakpoint
DROP FUNCTION IF EXISTS comeca_uso_da_troca();--> statement-breakpoint
DROP FUNCTION IF EXISTS pausa_uso_da_troca();
