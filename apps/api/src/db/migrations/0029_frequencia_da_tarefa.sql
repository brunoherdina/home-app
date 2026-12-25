-- Frequência da tarefa (ADR-0041): os dias da semana deixam de ser só da
-- obrigatória. À mão, porque o drizzle-kit não vê CHECK: nenhuma coluna muda.
--
-- `dias_da_semana` NULL continua querendo dizer "todo dia", então toda tarefa
-- que já existe fica exatamente como está.
ALTER TABLE "tarefas" DROP CONSTRAINT "obrigatoria_tem_dias";--> statement-breakpoint

-- A obrigatória continua tendo os dias escritos, mesmo que sejam os sete.
ALTER TABLE "tarefas" ADD CONSTRAINT "obrigatoria_tem_dias"
  CHECK (NOT "obrigatoria" OR "dias_da_semana" IS NOT NULL);--> statement-breakpoint

-- Dias só na tarefa que volta (a única já tem prazo), e pelo menos um, todos
-- entre 0 (domingo) e 6 (sábado), o número do `extract(dow ...)`.
ALTER TABLE "tarefas" ADD CONSTRAINT "dias_so_em_recorrente"
  CHECK (
    "dias_da_semana" IS NULL
    OR (
      "recorrencia" = 'recorrente'
      AND cardinality("dias_da_semana") BETWEEN 1 AND 7
      AND "dias_da_semana" <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::smallint[]
    )
  );--> statement-breakpoint

-- O período continua sendo só da obrigatória.
ALTER TABLE "tarefas" ADD CONSTRAINT "periodo_so_em_obrigatoria"
  CHECK ("obrigatoria" OR ("inicio" IS NULL AND "fim" IS NULL));
