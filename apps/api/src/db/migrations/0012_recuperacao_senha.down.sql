-- Inverso de 0012_recuperacao_senha.sql.
REVOKE UPDATE ("hash_senha") ON "moradores" FROM casa_auth;--> statement-breakpoint

DROP POLICY IF EXISTS "auth_opera_recuperacoes_senha" ON "recuperacoes_senha";--> statement-breakpoint

DROP TABLE IF EXISTS "recuperacoes_senha";
