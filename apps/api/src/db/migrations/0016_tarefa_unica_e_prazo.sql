-- Tarefa única e prazo (ADR-0026). Gerado pelo drizzle-kit até o primeiro
-- ALTER; o CHECK é à mão, como os de 0006.
CREATE TYPE "public"."recorrencia_de_tarefa" AS ENUM('recorrente', 'unica');--> statement-breakpoint
ALTER TABLE "tarefas" ADD COLUMN "recorrencia" "recorrencia_de_tarefa" DEFAULT 'recorrente' NOT NULL;--> statement-breakpoint
ALTER TABLE "tarefas" ADD COLUMN "prazo" timestamp with time zone;--> statement-breakpoint

-- Prazo só em tarefa única: prazo de tarefa que volta depende de frequência
-- (Épico 4). O schema zod repete a regra com `refine`, para o erro aparecer
-- no campo; chegar aqui é contrato e migration divergindo.
ALTER TABLE "tarefas" ADD CONSTRAINT "prazo_so_em_tarefa_unica"
  CHECK ("prazo" IS NULL OR "recorrencia" = 'unica');
