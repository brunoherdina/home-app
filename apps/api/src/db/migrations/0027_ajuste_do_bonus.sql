ALTER TABLE "casas" ADD COLUMN "bonus_ativo" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "casas" ADD COLUMN "bonus_pontos" smallint DEFAULT 2 NOT NULL;--> statement-breakpoint
CREATE TABLE "mudancas_do_bonus" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"casa_id" uuid NOT NULL,
	"proposta_por" uuid,
	"de_ativo" boolean NOT NULL,
	"de_pontos" smallint NOT NULL,
	"ativo" boolean NOT NULL,
	"pontos" smallint NOT NULL,
	"estado" text DEFAULT 'pendente' NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	"decidida_em" timestamp with time zone,
	"decidida_por" uuid
);--> statement-breakpoint
CREATE TABLE "aprovacoes_do_bonus" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mudanca_id" uuid NOT NULL,
	"casa_id" uuid NOT NULL,
	"morador_id" uuid NOT NULL,
	"aprovada_em" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "mudancas_do_bonus" ADD CONSTRAINT "mudancas_do_bonus_casa_id_casas_id_fk" FOREIGN KEY ("casa_id") REFERENCES "public"."casas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mudancas_do_bonus" ADD CONSTRAINT "mudancas_do_bonus_proposta_por_moradores_id_fk" FOREIGN KEY ("proposta_por") REFERENCES "public"."moradores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mudancas_do_bonus" ADD CONSTRAINT "mudancas_do_bonus_decidida_por_moradores_id_fk" FOREIGN KEY ("decidida_por") REFERENCES "public"."moradores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aprovacoes_do_bonus" ADD CONSTRAINT "aprovacoes_do_bonus_mudanca_id_mudancas_do_bonus_id_fk" FOREIGN KEY ("mudanca_id") REFERENCES "public"."mudancas_do_bonus"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aprovacoes_do_bonus" ADD CONSTRAINT "aprovacoes_do_bonus_casa_id_casas_id_fk" FOREIGN KEY ("casa_id") REFERENCES "public"."casas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aprovacoes_do_bonus" ADD CONSTRAINT "aprovacoes_do_bonus_morador_id_moradores_id_fk" FOREIGN KEY ("morador_id") REFERENCES "public"."moradores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "aprovacoes_do_bonus_uma_por_adulto" ON "aprovacoes_do_bonus" USING btree ("mudanca_id","morador_id");--> statement-breakpoint
CREATE INDEX "mudancas_do_bonus_casa_id_idx" ON "mudancas_do_bonus" USING btree ("casa_id");--> statement-breakpoint

-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0038 — o bônus da tarefa detestada vira ajuste da casa: ligado ou não,
-- e quanto vale. Os padrões repetem o +2 fixo do ADR-0010, então nenhuma casa
-- muda com a migration.
--
-- O Bruno pediu que mudar o bônus seja aprovado por TODOS os adultos, e que
-- fique o registro de quando mudou. Por isso o casa_app não tem UPDATE em
-- `casas`: o valor só muda dentro de `confere_mudanca_do_bonus()`, quando a
-- proposta tem a aprovação de todos os adultos que moram na casa naquele
-- momento. Cada proposta fica em `mudancas_do_bonus`, com o antes e o depois,
-- e cada sim em `aprovacoes_do_bonus`.
--
-- Regras (ADR-0038):
--   * qualquer adulto propõe; quem propõe já conta como aprovado;
--   * vale quando todos os adultos da casa aprovaram — numa casa de um adulto
--     só, vale na hora, e fica no registro do mesmo jeito;
--   * um adulto que recusa encerra a proposta; quem propôs pode cancelar;
--   * uma proposta por vez, e ela expira em 7 dias sem decisão;
--   * adulto que entra enquanto a proposta espera também precisa aprovar;
--     adulto que sai deixa de ser esperado.
-- Criança não propõe, não aprova e não lê o registro.

ALTER TABLE "casas" ADD CONSTRAINT "bonus_de_1_a_5" CHECK ("bonus_pontos" BETWEEN 1 AND 5);--> statement-breakpoint
ALTER TABLE "mudancas_do_bonus" ADD CONSTRAINT "mudanca_de_1_a_5" CHECK ("pontos" BETWEEN 1 AND 5 AND "de_pontos" BETWEEN 1 AND 5);--> statement-breakpoint
ALTER TABLE "mudancas_do_bonus" ADD CONSTRAINT "estado_da_mudanca" CHECK ("estado" IN ('pendente', 'aprovada', 'recusada', 'cancelada', 'expirada'));--> statement-breakpoint
CREATE UNIQUE INDEX "uma_mudanca_pendente_por_casa" ON "mudancas_do_bonus" ("casa_id") WHERE "estado" = 'pendente';--> statement-breakpoint

ALTER TABLE "mudancas_do_bonus" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "mudancas_do_bonus" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "aprovacoes_do_bonus" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "aprovacoes_do_bonus" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- O registro é dos adultos da casa: todos leem, ninguém escreve direto.
CREATE POLICY "adulto_le_as_mudancas_do_bonus" ON "mudancas_do_bonus"
  FOR SELECT TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto');--> statement-breakpoint
CREATE POLICY "adulto_le_as_aprovacoes_do_bonus" ON "aprovacoes_do_bonus"
  FOR SELECT TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto');--> statement-breakpoint
GRANT SELECT ON TABLE "mudancas_do_bonus" TO casa_app;--> statement-breakpoint
GRANT SELECT ON TABLE "aprovacoes_do_bonus" TO casa_app;--> statement-breakpoint

-- As funções abaixo são do casa_owner, e o FORCE RLS sujeita o dono às
-- policies: estas deixam as funções (e só elas) escrever.
CREATE POLICY "funcoes_mudam_o_bonus" ON "mudancas_do_bonus"
  FOR ALL TO casa_owner USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "funcoes_aprovam_o_bonus" ON "aprovacoes_do_bonus"
  FOR ALL TO casa_owner USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "funcoes_leem_as_casas" ON "casas"
  FOR SELECT TO casa_owner USING (true);--> statement-breakpoint
CREATE POLICY "funcoes_ajustam_o_bonus" ON "casas"
  FOR UPDATE TO casa_owner USING (true) WITH CHECK (true);--> statement-breakpoint

-- Vale a proposta pendente da casa se todos os adultos aprovaram, ou expira
-- se passou de 7 dias. Chamada pelas outras três e pela leitura do registro,
-- que é onde um adulto que saiu da casa deixa de ser esperado.
CREATE FUNCTION confere_mudanca_do_bonus() RETURNS void
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  m mudancas_do_bonus%ROWTYPE;
BEGIN
  SELECT * INTO m FROM mudancas_do_bonus
   WHERE casa_id = casa_atual() AND estado = 'pendente'
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF m.criada_em < now() - interval '7 days' THEN
    UPDATE mudancas_do_bonus SET estado = 'expirada', decidida_em = now() WHERE id = m.id;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM moradores a
     WHERE a.casa_id = m.casa_id AND a.papel = 'adulto'
       AND NOT EXISTS (
         SELECT 1 FROM aprovacoes_do_bonus ap WHERE ap.mudanca_id = m.id AND ap.morador_id = a.id
       )
  ) THEN
    UPDATE casas SET bonus_ativo = m.ativo, bonus_pontos = m.pontos WHERE id = m.casa_id;
    UPDATE mudancas_do_bonus SET estado = 'aprovada', decidida_em = now() WHERE id = m.id;
  END IF;
END
$$;--> statement-breakpoint

CREATE FUNCTION propoe_mudanca_do_bonus(p_ativo boolean, p_pontos smallint) RETURNS uuid
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_eu uuid := nullif(current_setting('app.current_user_id', true), '')::uuid;
  v_casa uuid := casa_atual();
  v_atual casas%ROWTYPE;
  v_id uuid;
BEGIN
  IF v_casa IS NULL OR papel_atual() IS DISTINCT FROM 'adulto' THEN
    RAISE EXCEPTION 'só um adulto da casa propõe mudar o bônus' USING ERRCODE = 'C0008';
  END IF;

  PERFORM confere_mudanca_do_bonus();
  IF EXISTS (SELECT 1 FROM mudancas_do_bonus WHERE casa_id = v_casa AND estado = 'pendente') THEN
    RAISE EXCEPTION 'já tem uma mudança do bônus esperando' USING ERRCODE = 'C0009';
  END IF;

  SELECT * INTO v_atual FROM casas WHERE id = v_casa;
  IF v_atual.bonus_ativo = p_ativo AND v_atual.bonus_pontos = p_pontos THEN
    RAISE EXCEPTION 'o bônus já está assim' USING ERRCODE = 'C0010';
  END IF;

  INSERT INTO mudancas_do_bonus (casa_id, proposta_por, de_ativo, de_pontos, ativo, pontos)
  VALUES (v_casa, v_eu, v_atual.bonus_ativo, v_atual.bonus_pontos, p_ativo, p_pontos)
  RETURNING id INTO v_id;
  INSERT INTO aprovacoes_do_bonus (mudanca_id, casa_id, morador_id) VALUES (v_id, v_casa, v_eu);

  -- Casa de um adulto só: a aprovação de quem propôs já é a de todos.
  PERFORM confere_mudanca_do_bonus();
  RETURN v_id;
END
$$;--> statement-breakpoint

CREATE FUNCTION aprova_mudanca_do_bonus(p_mudanca uuid) RETURNS text
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_eu uuid := nullif(current_setting('app.current_user_id', true), '')::uuid;
  v_casa uuid := casa_atual();
  v_estado text;
BEGIN
  IF v_casa IS NULL OR papel_atual() IS DISTINCT FROM 'adulto' THEN
    RAISE EXCEPTION 'só um adulto da casa aprova' USING ERRCODE = 'C0008';
  END IF;

  PERFORM confere_mudanca_do_bonus();
  SELECT estado INTO v_estado FROM mudancas_do_bonus WHERE id = p_mudanca AND casa_id = v_casa;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'mudança do bônus não encontrada' USING ERRCODE = 'C0012';
  END IF;
  IF v_estado <> 'pendente' THEN
    RAISE EXCEPTION 'essa mudança já foi decidida' USING ERRCODE = 'C0011';
  END IF;

  INSERT INTO aprovacoes_do_bonus (mudanca_id, casa_id, morador_id)
  VALUES (p_mudanca, v_casa, v_eu)
  ON CONFLICT (mudanca_id, morador_id) DO NOTHING;

  PERFORM confere_mudanca_do_bonus();
  SELECT estado INTO v_estado FROM mudancas_do_bonus WHERE id = p_mudanca;
  RETURN v_estado;
END
$$;--> statement-breakpoint

-- Recusar encerra a proposta. Quem propôs, ao recusar, cancela.
CREATE FUNCTION recusa_mudanca_do_bonus(p_mudanca uuid) RETURNS text
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_eu uuid := nullif(current_setting('app.current_user_id', true), '')::uuid;
  v_casa uuid := casa_atual();
  m mudancas_do_bonus%ROWTYPE;
  v_estado text;
BEGIN
  IF v_casa IS NULL OR papel_atual() IS DISTINCT FROM 'adulto' THEN
    RAISE EXCEPTION 'só um adulto da casa recusa' USING ERRCODE = 'C0008';
  END IF;

  PERFORM confere_mudanca_do_bonus();
  SELECT * INTO m FROM mudancas_do_bonus WHERE id = p_mudanca AND casa_id = v_casa FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'mudança do bônus não encontrada' USING ERRCODE = 'C0012';
  END IF;
  IF m.estado <> 'pendente' THEN
    RAISE EXCEPTION 'essa mudança já foi decidida' USING ERRCODE = 'C0011';
  END IF;

  v_estado := CASE WHEN m.proposta_por = v_eu THEN 'cancelada' ELSE 'recusada' END;
  UPDATE mudancas_do_bonus
     SET estado = v_estado, decidida_em = now(), decidida_por = v_eu
   WHERE id = p_mudanca;
  RETURN v_estado;
END
$$;--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION confere_mudanca_do_bonus() FROM PUBLIC;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION propoe_mudanca_do_bonus(boolean, smallint) FROM PUBLIC;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION aprova_mudanca_do_bonus(uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION recusa_mudanca_do_bonus(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION confere_mudanca_do_bonus() TO casa_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION propoe_mudanca_do_bonus(boolean, smallint) TO casa_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION aprova_mudanca_do_bonus(uuid) TO casa_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION recusa_mudanca_do_bonus(uuid) TO casa_app;
