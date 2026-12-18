CREATE TABLE "ajustes_da_crianca" (
	"crianca_id" uuid PRIMARY KEY NOT NULL,
	"casa_id" uuid NOT NULL,
	"limite_diario" smallint,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ajustes_da_crianca" ADD CONSTRAINT "ajustes_da_crianca_crianca_id_moradores_id_fk" FOREIGN KEY ("crianca_id") REFERENCES "public"."moradores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ajustes_da_crianca" ADD CONSTRAINT "ajustes_da_crianca_casa_id_casas_id_fk" FOREIGN KEY ("casa_id") REFERENCES "public"."casas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0031 — os ajustes de cada criança, que um adulto configura, e as duas
-- regras novas da troca: o limite de pontos por dia e as obrigatórias de hoje
-- antes de trocar. Sem linha de ajustes, nada é limitado.

ALTER TABLE "ajustes_da_crianca" ADD CONSTRAINT "limite_diario_de_1_a_500"
  CHECK ("limite_diario" IS NULL OR "limite_diario" BETWEEN 1 AND 500);--> statement-breakpoint

ALTER TABLE "ajustes_da_crianca" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ajustes_da_crianca" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Ler: o adulto, os de qualquer criança da casa (um por vez, na tela dela); a
-- criança, só os dela. Nada aqui é número de pontos ganhos — é a regra que
-- o adulto combinou.
CREATE POLICY "casa_le_ajustes_da_crianca" ON "ajustes_da_crianca"
  FOR SELECT TO casa_app
  USING (
    "casa_id" = casa_atual()
    AND (
      papel_atual() = 'adulto'
      OR "crianca_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    )
  );--> statement-breakpoint

-- Gravar: só adulto, e só para uma CRIANÇA da própria casa. A subquery roda sob
-- a RLS de `moradores` (mesma casa); o `where` fica para a regra ser legível.
CREATE POLICY "adulto_cria_ajustes_da_crianca" ON "ajustes_da_crianca"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND "crianca_id" IN (SELECT id FROM moradores WHERE casa_id = casa_atual() AND papel = 'crianca')
  );--> statement-breakpoint

CREATE POLICY "adulto_edita_ajustes_da_crianca" ON "ajustes_da_crianca"
  FOR UPDATE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto')
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND "crianca_id" IN (SELECT id FROM moradores WHERE casa_id = casa_atual() AND papel = 'crianca')
  );--> statement-breakpoint

-- Sem DELETE: "sem limite" é `limite_diario` nulo, e a linha sai junto com a
-- criança (cascade).
GRANT SELECT ON TABLE "ajustes_da_crianca" TO casa_app;--> statement-breakpoint
GRANT INSERT ("crianca_id", "casa_id", "limite_diario", "atualizado_em") ON "ajustes_da_crianca" TO casa_app;--> statement-breakpoint
GRANT UPDATE ("limite_diario", "atualizado_em") ON "ajustes_da_crianca" TO casa_app;--> statement-breakpoint

-- ── A troca: além do saldo (0014), o limite do dia e as obrigatórias de hoje.
-- Mesmo trigger, mesma ideia: SECURITY INVOKER, a conta roda com a RLS de quem
-- escreve. A criança enxerga as tarefas e conclusões da casa, os pedidos dela
-- e os ajustes dela; o adulto, os da casa.
--
-- O dia é o do PEDIDO, no relógio da casa (o mesmo de `pedidos.dia`; a coluna
-- gerada ainda não existe num BEFORE INSERT, por isso a conta aqui). Liberar
-- amanhã uma troca pedida hoje confere as regras de hoje.
--
--   obrigatórias: toda obrigatória da criança que vale no dia tem conclusão no
--                 dia. Ao pedir, um "Fiz" esperando um adulto também conta;
--                 ao liberar, só a conclusão.
--   limite:       trocas liberadas e pendentes do dia + esta <= limite_diario.
--   saldo:        como em 0014.
--
-- A ordem é a da mensagem mais útil: primeiro o que a criança pode fazer
-- agora (as obrigatórias), depois o limite, por fim o saldo.
CREATE OR REPLACE FUNCTION confere_saldo_da_troca() RETURNS trigger
  LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  ganhos bigint;
  aprovadas bigint;
  pendentes bigint;
  dia_do_pedido date;
  limite smallint;
  gasto_do_dia bigint;
BEGIN
  IF NEW.tipo <> 'trocar_recompensa' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.estado <> 'aprovado' THEN
    RETURN NEW;
  END IF;

  dia_do_pedido := (NEW.criado_em AT TIME ZONE 'America/Sao_Paulo')::date;

  IF EXISTS (
    SELECT 1 FROM tarefas t
     WHERE t.obrigatoria
       AND t.responsavel_id = NEW.crianca_id
       AND extract(dow FROM dia_do_pedido)::smallint = ANY (t.dias_da_semana)
       AND (t.inicio IS NULL OR t.inicio <= dia_do_pedido)
       AND (t.fim IS NULL OR t.fim >= dia_do_pedido)
       AND NOT EXISTS (
         SELECT 1 FROM conclusoes c
          WHERE c.tarefa_id = t.id
            AND (c.concluida_em AT TIME ZONE 'America/Sao_Paulo')::date = dia_do_pedido
       )
       AND NOT (
         TG_OP = 'INSERT'
         AND EXISTS (
           SELECT 1 FROM pedidos p
            WHERE p.tarefa_id = t.id
              AND p.tipo = 'concluir_tarefa'
              AND p.estado = 'pendente'
              AND p.crianca_id = NEW.crianca_id
         )
       )
  ) THEN
    RAISE EXCEPTION 'falta fazer as obrigatórias de hoje'
      USING ERRCODE = '23514', CONSTRAINT = 'obrigatorias_antes_da_troca';
  END IF;

  SELECT a.limite_diario INTO limite
    FROM ajustes_da_crianca a WHERE a.crianca_id = NEW.crianca_id;
  IF limite IS NOT NULL THEN
    SELECT coalesce(sum(custo), 0) INTO gasto_do_dia
      FROM pedidos
     WHERE crianca_id = NEW.crianca_id
       AND tipo = 'trocar_recompensa'
       AND estado IN ('aprovado', 'pendente')
       AND id <> NEW.id
       AND (criado_em AT TIME ZONE 'America/Sao_Paulo')::date = dia_do_pedido;
    IF gasto_do_dia + NEW.custo > limite THEN
      RAISE EXCEPTION 'passa do limite de pontos do dia'
        USING ERRCODE = '23514', CONSTRAINT = 'limite_do_dia';
    END IF;
  END IF;

  SELECT coalesce(sum(pontos), 0) INTO ganhos
    FROM conclusoes WHERE morador_id = NEW.crianca_id;

  SELECT coalesce(sum(custo) FILTER (WHERE estado = 'aprovado'), 0),
         coalesce(sum(custo) FILTER (WHERE estado = 'pendente' AND id <> NEW.id), 0)
    INTO aprovadas, pendentes
    FROM pedidos
   WHERE crianca_id = NEW.crianca_id AND tipo = 'trocar_recompensa';

  IF (TG_OP = 'INSERT' AND ganhos < aprovadas + pendentes + NEW.custo)
     OR (TG_OP = 'UPDATE' AND ganhos < aprovadas + NEW.custo) THEN
    RAISE EXCEPTION 'o saldo não cobre esta troca'
      USING ERRCODE = '23514', CONSTRAINT = 'saldo_cobre_a_troca';
  END IF;

  RETURN NEW;
END;
$$;
