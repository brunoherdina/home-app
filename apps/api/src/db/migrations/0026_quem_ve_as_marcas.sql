ALTER TABLE "moradores" ADD COLUMN "mostra_preferencias" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "ajustes_da_crianca" ADD COLUMN "adultos_veem_preferencias" boolean DEFAULT false NOT NULL;--> statement-breakpoint

-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0037 — quem vê o "Curto" e o "Detesto" de cada um. O Bruno pediu duas
-- configurações: uma para os adultos e outra para as crianças. As duas nascem
-- desligadas (privado, como no ADR-0035).
--
--   adulto:  `moradores.mostra_preferencias`. Cada adulto decide sobre as
--            PRÓPRIAS marcas: ligar mostra o que ele marcou aos outros
--            adultos da casa. Uma chave da casa deixaria um adulto expor a
--            marca do outro sem ele querer.
--   criança: `ajustes_da_crianca.adultos_veem_preferencias`. Um adulto da
--            casa decide, por criança, nos ajustes dela (ADR-0031). Ligada, os
--            adultos veem o que a criança marcou.
--
-- Ninguém vê a marca de um adulto que não ligou, e criança nunca vê a marca
-- de ninguém. É a RLS que decide (ADR-0002), não o handler.

-- casa_app lê e muda a própria chave. Ler a dos outros é o que a policy de
-- leitura abaixo precisa (a subquery roda como casa_app), e diz só se a
-- pessoa compartilha, nunca o que marcou.
GRANT SELECT ("mostra_preferencias") ON "moradores" TO casa_app;--> statement-breakpoint
GRANT UPDATE ("mostra_preferencias") ON "moradores" TO casa_app;--> statement-breakpoint
GRANT INSERT ("adultos_veem_preferencias") ON "ajustes_da_crianca" TO casa_app;--> statement-breakpoint
GRANT UPDATE ("adultos_veem_preferencias") ON "ajustes_da_crianca" TO casa_app;--> statement-breakpoint

-- Ler: a própria linha, como antes, OU a de quem compartilha, se quem lê é
-- adulto. Mesmo nome e uma policy só: continua sendo "a leitura" da tabela.
DROP POLICY "le_a_propria_preferencia" ON "preferencias";--> statement-breakpoint
CREATE POLICY "le_a_propria_preferencia" ON "preferencias"
  FOR SELECT TO casa_app
  USING (
    "casa_id" = casa_atual()
    AND (
      "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
      OR (
        papel_atual() = 'adulto'
        AND (
          EXISTS (
            SELECT 1 FROM moradores m
             WHERE m.id = "preferencias"."morador_id" AND m.papel = 'adulto' AND m.mostra_preferencias
          )
          OR EXISTS (
            SELECT 1 FROM ajustes_da_crianca a
             WHERE a.crianca_id = "preferencias"."morador_id" AND a.adultos_veem_preferencias
          )
        )
      )
    )
  );--> statement-breakpoint

-- Marcar e trocar: a criança também, agora (fatia 5). Continua sendo só a
-- própria linha, numa tarefa da própria casa.
DROP POLICY "adulto_marca_a_propria_preferencia" ON "preferencias";--> statement-breakpoint
CREATE POLICY "marca_a_propria_preferencia" ON "preferencias"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    AND "tarefa_id" IN (SELECT id FROM tarefas WHERE casa_id = casa_atual())
  );--> statement-breakpoint

DROP POLICY "adulto_troca_a_propria_preferencia" ON "preferencias";--> statement-breakpoint
CREATE POLICY "troca_a_propria_preferencia" ON "preferencias"
  FOR UPDATE TO casa_app
  USING (
    "casa_id" = casa_atual()
    AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
  )
  WITH CHECK (
    "casa_id" = casa_atual()
    AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
  );
