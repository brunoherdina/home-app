CREATE TABLE "usos_da_troca" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"casa_id" uuid NOT NULL,
	"pedido_id" uuid NOT NULL,
	"inicio" timestamp with time zone DEFAULT now() NOT NULL,
	"ate" timestamp with time zone DEFAULT now() NOT NULL,
	"fim" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "usos_da_troca" ADD CONSTRAINT "usos_da_troca_casa_id_casas_id_fk" FOREIGN KEY ("casa_id") REFERENCES "public"."casas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usos_da_troca" ADD CONSTRAINT "usos_da_troca_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "public"."pedidos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "usos_da_troca_pedido_id_idx" ON "usos_da_troca" USING btree ("pedido_id");--> statement-breakpoint
CREATE UNIQUE INDEX "usos_da_troca_um_rodando" ON "usos_da_troca" USING btree ("pedido_id") WHERE "fim" IS NULL;--> statement-breakpoint

-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0034 — o tempo da troca liberada, com Começar e Pausar. Cada linha é um
-- pedaço usado. O que resta é os minutos do pedido menos a soma dos pedaços;
-- não há coluna de restante.
--
-- O relógio é o do banco: o app manda só QUAL troca (casa_id, pedido_id) e o
-- trigger escreve `inicio`, `ate` e `fim`. Mudar a hora do celular não dá
-- tempo a mais. `ate` é o fim natural do pedaço: começo + o que restava. Um
-- pedaço que ninguém pausou para de contar sozinho em `ate`, sem job.

ALTER TABLE "usos_da_troca" ADD CONSTRAINT "uso_termina_depois_de_comecar"
  CHECK ("ate" >= "inicio" AND ("fim" IS NULL OR ("fim" >= "inicio" AND "fim" <= "ate")));--> statement-breakpoint

ALTER TABLE "usos_da_troca" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usos_da_troca" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Quem enxerga a troca enxerga o uso dela. A subquery roda sob a RLS de
-- `pedidos` (0011): o adulto vê os da casa, a criança só os dela. Nenhum
-- número de pontos aqui, só tempo.
CREATE POLICY "casa_le_usos_da_troca" ON "usos_da_troca"
  FOR SELECT TO casa_app
  USING (
    "casa_id" = casa_atual()
    AND "pedido_id" IN (SELECT id FROM pedidos WHERE tipo = 'trocar_recompensa')
  );--> statement-breakpoint

-- Começar: a criança, numa troca DELA; o adulto, em qualquer troca da casa
-- (o "Ver como" do ADR-0033 e o celular do adulto). Só troca já liberada.
CREATE POLICY "comeca_uso_da_troca_liberada" ON "usos_da_troca"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND "pedido_id" IN (
      SELECT id FROM pedidos WHERE tipo = 'trocar_recompensa' AND estado = 'aprovado'
    )
  );--> statement-breakpoint

-- Pausar: as mesmas pessoas. O valor de `fim` é do trigger, não de quem pausa.
CREATE POLICY "pausa_uso_da_troca" ON "usos_da_troca"
  FOR UPDATE TO casa_app
  USING (
    "casa_id" = casa_atual()
    AND "pedido_id" IN (SELECT id FROM pedidos WHERE tipo = 'trocar_recompensa')
  )
  WITH CHECK (
    "casa_id" = casa_atual()
    AND "pedido_id" IN (SELECT id FROM pedidos WHERE tipo = 'trocar_recompensa')
  );--> statement-breakpoint

-- Sem DELETE: o pedaço usado é o histórico do tempo. Sai junto com a troca.
GRANT SELECT ON TABLE "usos_da_troca" TO casa_app;--> statement-breakpoint
GRANT INSERT ("casa_id", "pedido_id") ON "usos_da_troca" TO casa_app;--> statement-breakpoint
GRANT UPDATE ("fim") ON "usos_da_troca" TO casa_app;--> statement-breakpoint

-- Começar. Trava a troca até o fim da transação (dois toques juntos em
-- Começar leriam o mesmo restante) e recusa com nome de constraint, como o
-- trigger do saldo (0014), para a API dizer o que houve:
--   uso_um_por_vez          → já está rodando
--   uso_tem_tempo_sobrando  → não sobrou tempo (ou a sem-tempo já foi usada)
-- Troca que a pessoa não enxerga, ou não liberada, passa daqui sem nada e a
-- policy de INSERT recusa (42501).
CREATE FUNCTION comeca_uso_da_troca() RETURNS trigger
  LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  troca record;
  usado interval;
  restante interval;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('uso:' || NEW.pedido_id::text, 0));

  SELECT p.minutos, p.estado INTO troca
    FROM pedidos p
   WHERE p.id = NEW.pedido_id AND p.tipo = 'trocar_recompensa';
  IF NOT FOUND OR troca.estado <> 'aprovado' THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM usos_da_troca u
     WHERE u.pedido_id = NEW.pedido_id AND u.fim IS NULL AND u.ate > now()
  ) THEN
    RAISE EXCEPTION 'a troca já está rodando'
      USING ERRCODE = '23514', CONSTRAINT = 'uso_um_por_vez';
  END IF;

  IF troca.minutos IS NULL THEN
    IF EXISTS (SELECT 1 FROM usos_da_troca u WHERE u.pedido_id = NEW.pedido_id) THEN
      RAISE EXCEPTION 'a troca já foi usada'
        USING ERRCODE = '23514', CONSTRAINT = 'uso_tem_tempo_sobrando';
    END IF;
    NEW.inicio := now();
    NEW.ate := now();
    NEW.fim := now();
    RETURN NEW;
  END IF;

  SELECT coalesce(sum(least(coalesce(u.fim, now()), u.ate) - u.inicio), interval '0') INTO usado
    FROM usos_da_troca u
   WHERE u.pedido_id = NEW.pedido_id;
  restante := make_interval(mins => troca.minutos) - usado;
  IF restante < interval '1 second' THEN
    RAISE EXCEPTION 'não sobrou tempo nesta troca'
      USING ERRCODE = '23514', CONSTRAINT = 'uso_tem_tempo_sobrando';
  END IF;

  NEW.inicio := now();
  NEW.ate := now() + restante;
  NEW.fim := NULL;
  RETURN NEW;
END;
$$;--> statement-breakpoint

-- Pausar. Um pedaço pausado não volta a rodar (Começar abre outro), e o fim é
-- agora ou o fim natural, o que vier antes.
CREATE FUNCTION pausa_uso_da_troca() RETURNS trigger
  LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.fim IS NOT NULL THEN
    NEW.fim := OLD.fim;
  ELSE
    NEW.fim := least(now(), OLD.ate);
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION comeca_uso_da_troca() FROM PUBLIC;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION pausa_uso_da_troca() FROM PUBLIC;--> statement-breakpoint

CREATE TRIGGER "comeca_uso_da_troca"
  BEFORE INSERT ON "usos_da_troca"
  FOR EACH ROW EXECUTE FUNCTION comeca_uso_da_troca();--> statement-breakpoint

CREATE TRIGGER "pausa_uso_da_troca"
  BEFORE UPDATE OF "fim" ON "usos_da_troca"
  FOR EACH ROW EXECUTE FUNCTION pausa_uso_da_troca();
