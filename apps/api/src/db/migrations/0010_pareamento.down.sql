-- Inverso de 0010_pareamento.sql. A função sai antes da tabela (ver 0005.down).
DROP POLICY IF EXISTS "adulto_revoga_sessoes_da_crianca" ON "sessoes";--> statement-breakpoint
DROP POLICY IF EXISTS "adulto_le_sessoes_da_crianca" ON "sessoes";--> statement-breakpoint

DROP FUNCTION IF EXISTS pareia_crianca(text);--> statement-breakpoint

DROP POLICY IF EXISTS "pareia_crianca_consome_o_codigo" ON "pareamentos";--> statement-breakpoint
DROP POLICY IF EXISTS "pareia_crianca_le_o_codigo" ON "pareamentos";--> statement-breakpoint
DROP POLICY IF EXISTS "adulto_gera_pareamento_da_crianca" ON "pareamentos";--> statement-breakpoint

REVOKE INSERT ("casa_id", "crianca_id", "codigo_hash", "criado_por") ON "pareamentos" FROM casa_app;--> statement-breakpoint

DROP TABLE IF EXISTS "pareamentos";
