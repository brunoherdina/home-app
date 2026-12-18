-- Inverso de 0021_ajustes_da_crianca.sql.
--
-- O trigger da troca volta à conta só de saldo (0014); os ajustes se perdem.

DROP FUNCTION IF EXISTS confere_saldo_da_troca() CASCADE;--> statement-breakpoint

CREATE FUNCTION confere_saldo_da_troca() RETURNS trigger
  LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  ganhos bigint;
  aprovadas bigint;
  pendentes bigint;
BEGIN
  IF NEW.tipo <> 'trocar_recompensa' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.estado <> 'aprovado' THEN
    RETURN NEW;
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

REVOKE EXECUTE ON FUNCTION confere_saldo_da_troca() FROM PUBLIC;--> statement-breakpoint

CREATE TRIGGER "saldo_cobre_a_troca"
  BEFORE INSERT OR UPDATE OF "estado" ON "pedidos"
  FOR EACH ROW EXECUTE FUNCTION confere_saldo_da_troca();--> statement-breakpoint

DROP TABLE IF EXISTS "ajustes_da_crianca";
