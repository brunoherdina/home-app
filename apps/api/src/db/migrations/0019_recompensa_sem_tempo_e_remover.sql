ALTER TABLE "recompensas" ALTER COLUMN "minutos" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "recompensas" ADD COLUMN "removida_em" timestamp with time zone;--> statement-breakpoint

-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0029 — recompensa com tempo opcional, e remover sem apagar.
--
-- Tempo opcional: "1 h de TV" tem tempo; "andar de bicicleta" é só a permissão.
-- `minutos` nulo é a recompensa sem tempo. O CHECK `recompensa_minutos_de_5_a_240`
-- da 0014 continua valendo: CHECK com NULL passa, e número fora da faixa não.
--
-- Remover: o pedido de troca aponta para a recompensa e é o histórico do saldo,
-- então a linha fica. `removida_em` tira a recompensa das listas, e a policy de
-- UPDATE deixa de enxergá-la: removida não volta nem se edita.

-- Removida é sempre inativa: a criança nunca pede uma recompensa removida, nem
-- se algum UPDATE futuro esquecer de olhar `removida_em`.
ALTER TABLE "recompensas" ADD CONSTRAINT "recompensa_removida_fica_inativa"
  CHECK ("removida_em" IS NULL OR NOT "ativa");--> statement-breakpoint

DROP POLICY "adulto_edita_recompensa" ON "recompensas";--> statement-breakpoint
CREATE POLICY "adulto_edita_recompensa" ON "recompensas"
  FOR UPDATE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto' AND "removida_em" IS NULL)
  WITH CHECK ("casa_id" = casa_atual() AND papel_atual() = 'adulto');--> statement-breakpoint

GRANT UPDATE ("removida_em") ON "recompensas" TO casa_app;--> statement-breakpoint

-- ── Pedidos: troca sem tempo leva `minutos` nulo. O CHECK da 0014 é reescrito
-- para dizer isso com todas as letras (com `"minutos" > 0` e NULL o resultado
-- era desconhecido, e o CHECK passava por acaso).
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
      AND "recompensa_id" IS NOT NULL AND "custo" > 0
      AND ("minutos" IS NULL OR "minutos" > 0)
    )
  );--> statement-breakpoint

-- Pedir: o ramo de tarefa é o da 0014, igual. O ramo de troca era
-- `(recompensa_id, custo, minutos) IN (...)`, e com `minutos` nulo a comparação
-- dá desconhecido: a criança não conseguiria pedir recompensa sem tempo. Agora
-- é EXISTS com `IS NOT DISTINCT FROM`, e a removida fica de fora.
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
        AND EXISTS (
          SELECT 1 FROM recompensas r
           WHERE r.id = "pedidos"."recompensa_id"
             AND r.custo = "pedidos"."custo"
             AND r.minutos IS NOT DISTINCT FROM "pedidos"."minutos"
             AND r.casa_id = casa_atual()
             AND r.ativa
             AND r.removida_em IS NULL
        )
      )
    )
  );
