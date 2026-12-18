-- Inverso de 0022_saldo_zera_em_dia_fixo.sql.
--
-- O trigger da troca volta à conta de 0021 (saldo de sempre, sem período);
-- os dias de zerar se perdem.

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
$$;--> statement-breakpoint

DROP FUNCTION IF EXISTS periodo_dos_pontos(uuid, date);--> statement-breakpoint
DROP FUNCTION IF EXISTS proxima_virada(date, text, smallint);--> statement-breakpoint
DROP FUNCTION IF EXISTS inicio_do_periodo(date, text, smallint);--> statement-breakpoint
DROP FUNCTION IF EXISTS dia_de_zerar_no_mes(date, smallint);--> statement-breakpoint

ALTER TABLE "ajustes_da_crianca" DROP CONSTRAINT IF EXISTS "zera_no_dia_combina";--> statement-breakpoint
ALTER TABLE "ajustes_da_crianca" DROP COLUMN IF EXISTS "zera_no_dia";--> statement-breakpoint
ALTER TABLE "ajustes_da_crianca" DROP COLUMN IF EXISTS "zera_em";
