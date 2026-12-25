-- Inverso de 0029_frequencia_da_tarefa.sql.
--
-- A tarefa comum com dias marcados volta a ser de todo dia ao descer. Quem
-- desce aceita isso.
ALTER TABLE "tarefas" DROP CONSTRAINT IF EXISTS "periodo_so_em_obrigatoria";--> statement-breakpoint
ALTER TABLE "tarefas" DROP CONSTRAINT IF EXISTS "dias_so_em_recorrente";--> statement-breakpoint
ALTER TABLE "tarefas" DROP CONSTRAINT IF EXISTS "obrigatoria_tem_dias";--> statement-breakpoint

-- Um UPDATE do casa_owner não alcançaria linha nenhuma: a tabela tem FORCE RLS
-- e nenhuma policy de escrita para ele. O USING do ALTER TYPE reescreve a
-- coluna sem passar pelas policies.
ALTER TABLE "tarefas" ALTER COLUMN "dias_da_semana" TYPE smallint[]
  USING CASE WHEN "obrigatoria" THEN "dias_da_semana" ELSE NULL END;--> statement-breakpoint

ALTER TABLE "tarefas" ADD CONSTRAINT "obrigatoria_tem_dias"
  CHECK (
    (
      "obrigatoria"
      AND "dias_da_semana" IS NOT NULL
      AND cardinality("dias_da_semana") BETWEEN 1 AND 7
      AND "dias_da_semana" <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::smallint[]
    )
    OR (
      NOT "obrigatoria"
      AND "dias_da_semana" IS NULL
      AND "inicio" IS NULL
      AND "fim" IS NULL
    )
  );
