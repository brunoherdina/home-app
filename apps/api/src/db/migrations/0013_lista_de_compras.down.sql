-- Inverso de 0013_lista_de_compras.sql. Os itens saem antes das listas (FK).
REVOKE ALL ON TABLE "itens_de_compra" FROM casa_app;--> statement-breakpoint
REVOKE ALL ON TABLE "listas_de_compra" FROM casa_app;--> statement-breakpoint

DROP POLICY IF EXISTS "adulto_apaga_item" ON "itens_de_compra";--> statement-breakpoint
DROP POLICY IF EXISTS "adulto_marca_item" ON "itens_de_compra";--> statement-breakpoint
DROP POLICY IF EXISTS "morador_adiciona_item" ON "itens_de_compra";--> statement-breakpoint
DROP POLICY IF EXISTS "casa_le_os_itens" ON "itens_de_compra";--> statement-breakpoint
DROP POLICY IF EXISTS "adulto_apaga_lista" ON "listas_de_compra";--> statement-breakpoint
DROP POLICY IF EXISTS "adulto_edita_lista" ON "listas_de_compra";--> statement-breakpoint
DROP POLICY IF EXISTS "adulto_cria_lista" ON "listas_de_compra";--> statement-breakpoint
DROP POLICY IF EXISTS "casa_le_as_listas" ON "listas_de_compra";--> statement-breakpoint

DROP TABLE IF EXISTS "itens_de_compra";--> statement-breakpoint
DROP TABLE IF EXISTS "listas_de_compra";
