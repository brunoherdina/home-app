-- Tarefa obrigatória da criança, com dias da semana e período (ADR-0030).
-- Gerado pelo drizzle-kit até o último ADD COLUMN; os CHECKs são à mão, como
-- os de 0006 e 0016.
ALTER TABLE "tarefas" ADD COLUMN "obrigatoria" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tarefas" ADD COLUMN "dias_da_semana" smallint[];--> statement-breakpoint
ALTER TABLE "tarefas" ADD COLUMN "inicio" date;--> statement-breakpoint
ALTER TABLE "tarefas" ADD COLUMN "fim" date;--> statement-breakpoint

-- Obrigatória é a tarefa Fixa que volta: a do dono, em dias marcados. Rodízio
-- não tem dono fixo, Aberta não tem dono nenhum, e única já tem prazo.
--
-- O CHECK NÃO exige responsável: a FK é `set null`, e remover a criança
-- (ADR-0023) não pode falhar por deixar uma obrigatória sem ninguém. Que o
-- responsável exista e seja criança é o serviço que confere, ao gravar.
ALTER TABLE "tarefas" ADD CONSTRAINT "obrigatoria_so_em_fixa_recorrente"
  CHECK (NOT "obrigatoria" OR ("modo" = 'fixo' AND "recorrencia" = 'recorrente'));--> statement-breakpoint

-- Dias e período só existem na obrigatória, e ela tem pelo menos um dia,
-- todos entre 0 (domingo) e 6 (sábado), o mesmo número do `extract(dow ...)`.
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
  );--> statement-breakpoint

ALTER TABLE "tarefas" ADD CONSTRAINT "obrigatoria_fim_depois_do_inicio"
  CHECK ("inicio" IS NULL OR "fim" IS NULL OR "fim" >= "inicio");
--> statement-breakpoint

-- Obrigatória é da criança: o adulto não tem "dever do dia" no app, e um
-- adulto marcado assim travaria as trocas de ninguém. As duas policies de
-- 0009 são recriadas iguais, MAIS esta regra no mesmo subselect do
-- responsável — como a do rodízio, no banco e não só no serviço (ADR-0002).
-- Responsável NULL continua passando (é a FK `set null` depois de remover a
-- criança); o contrato exige responsável ao gravar.
DROP POLICY "morador_cria_tarefa_na_propria_casa" ON "tarefas";--> statement-breakpoint
CREATE POLICY "morador_cria_tarefa_na_propria_casa" ON "tarefas"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND (
      "responsavel_id" IS NULL
      OR "responsavel_id" IN (
        SELECT id FROM moradores
        WHERE casa_id = casa_atual()
          AND ("tarefas"."modo" <> 'rodizio' OR papel = 'adulto')
          AND (NOT "tarefas"."obrigatoria" OR papel = 'crianca')
      )
    )
  );--> statement-breakpoint

DROP POLICY "morador_edita_as_tarefas_da_casa" ON "tarefas";--> statement-breakpoint
CREATE POLICY "morador_edita_as_tarefas_da_casa" ON "tarefas"
  FOR UPDATE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto')
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND (
      "responsavel_id" IS NULL
      OR "responsavel_id" IN (
        SELECT id FROM moradores
        WHERE casa_id = casa_atual()
          AND ("tarefas"."modo" <> 'rodizio' OR papel = 'adulto')
          AND (NOT "tarefas"."obrigatoria" OR papel = 'crianca')
      )
    )
  );
