-- Inverso de 0017_pontos_de_1_a_5.sql.
--
-- Cinco degraus não cabem em três: 4 e 5 estrelas descem como pesado. Quem
-- desce aceita perder essa diferença. As conclusões não mudam.

ALTER TABLE "tarefas" DROP CONSTRAINT IF EXISTS "peso_de_1_a_5";--> statement-breakpoint
CREATE TYPE "public"."peso_de_tarefa" AS ENUM('leve', 'medio', 'pesado');--> statement-breakpoint
ALTER TABLE "tarefas" ALTER COLUMN "peso" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "tarefas" ALTER COLUMN "peso" SET DATA TYPE "public"."peso_de_tarefa" USING (
  CASE WHEN "peso" <= 1 THEN 'leve' WHEN "peso" = 2 THEN 'medio' ELSE 'pesado' END
)::"public"."peso_de_tarefa";--> statement-breakpoint
ALTER TABLE "tarefas" ALTER COLUMN "peso" SET DEFAULT 'medio';
