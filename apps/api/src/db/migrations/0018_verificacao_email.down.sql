-- Inverso de 0018_verificacao_email.sql.
REVOKE UPDATE ("email_verificado_em") ON "moradores" FROM casa_auth;--> statement-breakpoint

DROP POLICY IF EXISTS "auth_opera_verificacoes_email" ON "verificacoes_email";--> statement-breakpoint

DROP TABLE IF EXISTS "verificacoes_email";
