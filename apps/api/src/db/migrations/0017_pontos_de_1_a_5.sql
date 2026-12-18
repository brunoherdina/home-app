-- Peso de 1 a 5 estrelas (ADR-0027). O drizzle-kit gera o ALTER sem USING, e
-- enum não vira número sozinho: a conversão é à mão, e as tarefas que existem
-- mantêm o que valiam (leve 1, médio 2, pesado 3). As conclusões não mudam:
-- `conclusoes.pontos` é foto do momento.
ALTER TABLE "tarefas" ALTER COLUMN "peso" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "tarefas" ALTER COLUMN "peso" SET DATA TYPE smallint USING (
  CASE "peso"::text WHEN 'leve' THEN 1 WHEN 'medio' THEN 2 WHEN 'pesado' THEN 3 END
);--> statement-breakpoint
ALTER TABLE "tarefas" ALTER COLUMN "peso" SET DEFAULT 2;--> statement-breakpoint
DROP TYPE "public"."peso_de_tarefa";--> statement-breakpoint

-- Degraus, não número livre: o schema zod repete a regra.
ALTER TABLE "tarefas" ADD CONSTRAINT "peso_de_1_a_5" CHECK ("peso" BETWEEN 1 AND 5);
