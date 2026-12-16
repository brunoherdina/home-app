CREATE TABLE "recompensas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"casa_id" uuid NOT NULL,
	"titulo" text NOT NULL,
	"minutos" smallint NOT NULL,
	"custo" smallint NOT NULL,
	"ativa" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "recompensa_id" uuid;--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "custo" smallint;--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "minutos" smallint;--> statement-breakpoint
ALTER TABLE "recompensas" ADD CONSTRAINT "recompensas_casa_id_casas_id_fk" FOREIGN KEY ("casa_id") REFERENCES "public"."casas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recompensas_casa_id_idx" ON "recompensas" USING btree ("casa_id");--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_recompensa_id_recompensas_id_fk" FOREIGN KEY ("recompensa_id") REFERENCES "public"."recompensas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pedidos_crianca_id_tipo_idx" ON "pedidos" USING btree ("crianca_id","tipo");--> statement-breakpoint

-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0022 — a criança troca pontos por tempo numa atividade. Não há tabela de
-- saldo: o saldo é sempre a soma dos pontos das conclusões dela menos o custo
-- das trocas aprovadas. Trocar não mexe em `conclusoes`, então "sua parte" e o
-- total da casa continuam contando o esforço feito.

ALTER TABLE "recompensas" ADD CONSTRAINT "recompensa_titulo_de_1_a_40"
  CHECK (char_length(btrim("titulo")) BETWEEN 1 AND 40);--> statement-breakpoint
ALTER TABLE "recompensas" ADD CONSTRAINT "recompensa_minutos_de_5_a_240"
  CHECK ("minutos" BETWEEN 5 AND 240);--> statement-breakpoint
ALTER TABLE "recompensas" ADD CONSTRAINT "recompensa_custo_de_1_a_500"
  CHECK ("custo" BETWEEN 1 AND 500);--> statement-breakpoint

ALTER TABLE "recompensas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "recompensas" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Toda a casa lê (a criança escolhe daqui); só adulto cadastra e muda. Sem
-- DELETE: o pedido de troca aponta para a recompensa, e desativar já a tira
-- da lista da criança.
CREATE POLICY "casa_le_as_recompensas" ON "recompensas"
  FOR SELECT TO casa_app
  USING ("casa_id" = casa_atual());--> statement-breakpoint

CREATE POLICY "adulto_cria_recompensa" ON "recompensas"
  FOR INSERT TO casa_app
  WITH CHECK ("casa_id" = casa_atual() AND papel_atual() = 'adulto');--> statement-breakpoint

CREATE POLICY "adulto_edita_recompensa" ON "recompensas"
  FOR UPDATE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto')
  WITH CHECK ("casa_id" = casa_atual() AND papel_atual() = 'adulto');--> statement-breakpoint

GRANT SELECT ON TABLE "recompensas" TO casa_app;--> statement-breakpoint
GRANT INSERT ("casa_id", "titulo", "minutos", "custo") ON "recompensas" TO casa_app;--> statement-breakpoint
GRANT UPDATE ("titulo", "minutos", "custo", "ativa") ON "recompensas" TO casa_app;--> statement-breakpoint

-- ── Pedidos: o CHECK da 0011 aceitava só `concluir_tarefa`. Agora cada tipo
-- tem as colunas dele, e só elas. Custo e minutos da troca são cópia da
-- recompensa no momento do pedido.
ALTER TABLE "pedidos" DROP CONSTRAINT "pedido_tem_o_alvo_do_tipo";--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedido_tem_o_alvo_do_tipo"
  CHECK (
    (
      "tipo" = 'concluir_tarefa'
      AND "tarefa_id" IS NOT NULL
      AND "recompensa_id" IS NULL AND "custo" IS NULL AND "minutos" IS NULL
    )
    OR (
      "tipo" = 'trocar_recompensa'
      AND "tarefa_id" IS NULL
      AND "recompensa_id" IS NOT NULL AND "custo" > 0 AND "minutos" > 0
    )
  );--> statement-breakpoint

-- Pedir: o ramo de tarefa é o da 0011, igual. O ramo de troca só aceita uma
-- recompensa ativa da casa, com o custo e os minutos que ela tem AGORA — a
-- criança não escolhe o preço.
DROP POLICY "crianca_pede_por_si" ON "pedidos";--> statement-breakpoint
CREATE POLICY "crianca_pede_por_si" ON "pedidos"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'crianca'
    AND "crianca_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    AND "estado" = 'pendente'
    AND (
      (
        "tipo" = 'concluir_tarefa'
        AND "tarefa_id" IN (
          SELECT id FROM tarefas
           WHERE casa_id = casa_atual()
             AND (
               modo = 'aberta'
               OR responsavel_id = nullif(current_setting('app.current_user_id', true), '')::uuid
             )
        )
      )
      OR (
        "tipo" = 'trocar_recompensa'
        AND ("recompensa_id", "custo", "minutos") IN (
          SELECT id, custo, minutos FROM recompensas
           WHERE casa_id = casa_atual() AND ativa
        )
      )
    )
  );--> statement-breakpoint

GRANT INSERT ("recompensa_id", "custo", "minutos") ON "pedidos" TO casa_app;--> statement-breakpoint

-- ── O saldo cobre a troca. Trigger, e não policy: a conta lê `pedidos`, e uma
-- policy de `pedidos` que lê `pedidos` recursa. SECURITY INVOKER de propósito:
-- roda com a RLS de quem escreve — a criança enxerga as conclusões da casa e
-- os pedidos dela; o adulto, os da casa —, então a soma é a mesma que o app lê.
--
--   pedir:   ganhos >= trocas aprovadas + trocas pendentes + este custo
--            (não dá para pedir com o saldo já reservado por outro pedido);
--   aprovar: ganhos >= trocas aprovadas + este custo.
--
-- O trigger confere; quem serializa duas aprovações da mesma criança é o lock
-- consultivo que `aprovaPedido` pega antes do UPDATE (READ COMMITTED: cada
-- transação só enxerga a troca da outra depois do commit dela).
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
  FOR EACH ROW EXECUTE FUNCTION confere_saldo_da_troca();
