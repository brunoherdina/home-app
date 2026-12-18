ALTER TABLE "ajustes_da_crianca" ADD COLUMN "zera_em" text DEFAULT 'mes' NOT NULL;--> statement-breakpoint
ALTER TABLE "ajustes_da_crianca" ADD COLUMN "zera_no_dia" smallint DEFAULT 1;--> statement-breakpoint

-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0032 — o saldo zera num dia fixo. O adulto escolhe, para cada criança:
-- um dia do mês (1 a 31; em mês mais curto, o último dia), um dia da semana
-- (0 = domingo … 6 = sábado) ou nunca. Sem linha de ajustes vale o padrão,
-- dia 1º de cada mês — o mesmo dos DEFAULTs acima e de `ZERA_PADRAO` nos
-- contratos.
--
-- Nada é apagado: o saldo continua sendo calculado na leitura, agora só com o
-- que caiu no período de hoje. Os pontos ganhos e as trocas antigas seguem no
-- banco, como histórico.

ALTER TABLE "ajustes_da_crianca" ADD CONSTRAINT "zera_no_dia_combina"
  CHECK (
    ("zera_em" = 'mes' AND "zera_no_dia" BETWEEN 1 AND 31)
    OR ("zera_em" = 'semana' AND "zera_no_dia" BETWEEN 0 AND 6)
    OR ("zera_em" = 'nunca' AND "zera_no_dia" IS NULL)
  );--> statement-breakpoint

GRANT INSERT ("zera_em", "zera_no_dia"), UPDATE ("zera_em", "zera_no_dia") ON "ajustes_da_crianca" TO casa_app;--> statement-breakpoint

-- O dia em que o saldo zera no mês que começa em `mes`: o escolhido, ou o
-- último do mês quando ele não existe (31 em fevereiro vira 28 ou 29).
CREATE FUNCTION dia_de_zerar_no_mes(mes date, zera_no_dia smallint) RETURNS date
  LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT date_trunc('month', mes)::date
       + (least(zera_no_dia::int,
                extract(day FROM date_trunc('month', mes) + interval '1 month - 1 day')::int) - 1)
$$;--> statement-breakpoint

-- O primeiro dia do período em que `dia` cai: a última virada, contando o
-- próprio dia. Nulo quando nunca zera. Espelha `inicioDoPeriodo` (contratos).
CREATE FUNCTION inicio_do_periodo(dia date, zera_em text, zera_no_dia smallint) RETURNS date
  LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE zera_em
    WHEN 'semana' THEN dia - ((extract(dow FROM dia)::int - zera_no_dia + 7) % 7)
    WHEN 'mes' THEN CASE
      WHEN dia >= dia_de_zerar_no_mes(dia, zera_no_dia) THEN dia_de_zerar_no_mes(dia, zera_no_dia)
      ELSE dia_de_zerar_no_mes((date_trunc('month', dia) - interval '1 month')::date, zera_no_dia)
    END
    ELSE NULL
  END
$$;--> statement-breakpoint

-- A próxima virada depois de `dia` (o primeiro dia do período seguinte). Nulo
-- quando nunca zera. Espelha `proximaVirada` (contratos).
CREATE FUNCTION proxima_virada(dia date, zera_em text, zera_no_dia smallint) RETURNS date
  LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE zera_em
    WHEN 'semana' THEN inicio_do_periodo(dia, zera_em, zera_no_dia) + 7
    WHEN 'mes' THEN dia_de_zerar_no_mes(
      (date_trunc('month', inicio_do_periodo(dia, zera_em, zera_no_dia)) + interval '1 month')::date,
      zera_no_dia)
    ELSE NULL
  END
$$;--> statement-breakpoint

-- O período dos pontos de UMA criança no `dia`: [inicio, fim). SECURITY
-- INVOKER: lê os ajustes sob a RLS de quem chama (a criança, os dela; o
-- adulto, os da casa). Sem linha de ajustes, o padrão: dia 1º do mês.
CREATE FUNCTION periodo_dos_pontos(crianca uuid, dia date, OUT inicio date, OUT fim date)
  LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT inicio_do_periodo(dia, z.zera_em, z.zera_no_dia),
         proxima_virada(dia, z.zera_em, z.zera_no_dia)
    FROM (
      SELECT coalesce(a.zera_em, 'mes') AS zera_em,
             CASE WHEN a.crianca_id IS NULL THEN 1::smallint ELSE a.zera_no_dia END AS zera_no_dia
        FROM (SELECT 1) AS um
        LEFT JOIN ajustes_da_crianca a ON a.crianca_id = crianca
    ) AS z
$$;--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION dia_de_zerar_no_mes(date, smallint) FROM PUBLIC;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION inicio_do_periodo(date, text, smallint) FROM PUBLIC;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION proxima_virada(date, text, smallint) FROM PUBLIC;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION periodo_dos_pontos(uuid, date) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION dia_de_zerar_no_mes(date, smallint) TO casa_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION inicio_do_periodo(date, text, smallint) TO casa_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION proxima_virada(date, text, smallint) TO casa_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION periodo_dos_pontos(uuid, date) TO casa_app;--> statement-breakpoint

-- ── A troca: o saldo agora é o do período do PEDIDO. Os pontos que contam são
-- os das conclusões confirmadas no período; as trocas que descontam são as
-- pedidas no período. Uma troca pedida antes da virada e liberada depois
-- confere o período em que foi pedida, e não tira nada do saldo novo.
-- Obrigatórias e limite do dia ficam como em 0021.
CREATE OR REPLACE FUNCTION confere_saldo_da_troca() RETURNS trigger
  LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  ganhos bigint;
  aprovadas bigint;
  pendentes bigint;
  dia_do_pedido date;
  limite smallint;
  gasto_do_dia bigint;
  periodo record;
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

  SELECT * INTO periodo FROM periodo_dos_pontos(NEW.crianca_id, dia_do_pedido);

  SELECT coalesce(sum(pontos), 0) INTO ganhos
    FROM conclusoes
   WHERE morador_id = NEW.crianca_id
     AND (periodo.inicio IS NULL OR (concluida_em AT TIME ZONE 'America/Sao_Paulo')::date >= periodo.inicio)
     AND (periodo.fim IS NULL OR (concluida_em AT TIME ZONE 'America/Sao_Paulo')::date < periodo.fim);

  SELECT coalesce(sum(custo) FILTER (WHERE estado = 'aprovado'), 0),
         coalesce(sum(custo) FILTER (WHERE estado = 'pendente' AND id <> NEW.id), 0)
    INTO aprovadas, pendentes
    FROM pedidos
   WHERE crianca_id = NEW.crianca_id
     AND tipo = 'trocar_recompensa'
     AND (periodo.inicio IS NULL OR (criado_em AT TIME ZONE 'America/Sao_Paulo')::date >= periodo.inicio)
     AND (periodo.fim IS NULL OR (criado_em AT TIME ZONE 'America/Sao_Paulo')::date < periodo.fim);

  IF (TG_OP = 'INSERT' AND ganhos < aprovadas + pendentes + NEW.custo)
     OR (TG_OP = 'UPDATE' AND ganhos < aprovadas + NEW.custo) THEN
    RAISE EXCEPTION 'o saldo não cobre esta troca'
      USING ERRCODE = '23514', CONSTRAINT = 'saldo_cobre_a_troca';
  END IF;

  RETURN NEW;
END;
$$;
