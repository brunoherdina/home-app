-- Inverso de 0031_aparelhos.sql. Os celulares ligados se perdem; o app grava de
-- novo quando abre.

DROP FUNCTION IF EXISTS esquece_aparelhos(text[]);--> statement-breakpoint
DROP FUNCTION IF EXISTS reserva_avisos_de_pedido(timestamptz);--> statement-breakpoint
DROP FUNCTION IF EXISTS reserva_lembretes_do_dia(timestamptz);--> statement-breakpoint
DROP FUNCTION IF EXISTS guarda_aparelho(text, smallint, boolean);--> statement-breakpoint
DROP POLICY IF EXISTS "funcoes_contam_os_pedidos" ON "pedidos";--> statement-breakpoint
DROP TABLE IF EXISTS "aparelhos";
