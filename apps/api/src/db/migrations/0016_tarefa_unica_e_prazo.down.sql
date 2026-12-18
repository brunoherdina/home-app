-- Inverso de 0016_tarefa_unica_e_prazo.sql.
--
-- Tarefa única vira recorrente ao descer (a coluna some) e volta a aparecer
-- na lista mesmo se já foi feita; o prazo se perde. Quem desce aceita isso.

ALTER TABLE "tarefas" DROP CONSTRAINT IF EXISTS "prazo_so_em_tarefa_unica";--> statement-breakpoint
ALTER TABLE "tarefas" DROP COLUMN IF EXISTS "prazo";--> statement-breakpoint
ALTER TABLE "tarefas" DROP COLUMN IF EXISTS "recorrencia";--> statement-breakpoint
DROP TYPE IF EXISTS "public"."recorrencia_de_tarefa";
