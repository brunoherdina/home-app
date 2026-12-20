ALTER TABLE "casas" ADD COLUMN "bonus_ativo" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "casas" ADD COLUMN "bonus_pontos" smallint DEFAULT 2 NOT NULL;--> statement-breakpoint

-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0038 — o bônus da tarefa detestada vira ajuste da casa. O Bruno pediu
-- uma configuração para o valor do bônus e para ligar ou desligar. Até aqui
-- era o +2 fixo do ADR-0010; os padrões repetem isso (ligado, 2 pontos), então
-- nenhuma casa muda de comportamento com a migration.
--
-- Um ajuste só, da casa: o bônus vale igual para quem estiver da vez, e as
-- duas marcas (a manual e a automática do ADR-0036) usam o mesmo valor.
-- Qualquer adulto muda, como já muda tarefa; criança não.

ALTER TABLE "casas" ADD CONSTRAINT "bonus_de_1_a_5" CHECK ("bonus_pontos" BETWEEN 1 AND 5);--> statement-breakpoint

-- casa_app passa a escrever ESTAS duas colunas de casas, e só elas: nome,
-- tipo e id continuam fora do alcance dele.
GRANT UPDATE ("bonus_ativo", "bonus_pontos") ON "casas" TO casa_app;--> statement-breakpoint

CREATE POLICY "adulto_ajusta_o_bonus_da_casa" ON "casas"
  FOR UPDATE TO casa_app
  USING ("id" = casa_atual() AND papel_atual() = 'adulto')
  WITH CHECK ("id" = casa_atual() AND papel_atual() = 'adulto');
