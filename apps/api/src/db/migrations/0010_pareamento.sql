CREATE TABLE "pareamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"casa_id" uuid NOT NULL,
	"crianca_id" uuid NOT NULL,
	"codigo_hash" text NOT NULL,
	"expira_em" timestamp with time zone DEFAULT now() + interval '15 minutes' NOT NULL,
	"usado_em" timestamp with time zone,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pareamentos" ADD CONSTRAINT "pareamentos_casa_id_casas_id_fk" FOREIGN KEY ("casa_id") REFERENCES "public"."casas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pareamentos" ADD CONSTRAINT "pareamentos_crianca_id_moradores_id_fk" FOREIGN KEY ("crianca_id") REFERENCES "public"."moradores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pareamentos" ADD CONSTRAINT "pareamentos_criado_por_moradores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."moradores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pareamentos_codigo_hash_idx" ON "pareamentos" USING btree ("codigo_hash");--> statement-breakpoint
-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0019 — o aparelho da criança entra na conta dela por um código de 6
-- caracteres que um adulto gera, válido por 15 minutos e de uso único. Sem
-- e-mail e sem senha: quem garante que é a criança certa é o adulto que está
-- ao lado dela segurando o próprio celular.

ALTER TABLE "pareamentos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pareamentos" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Gerar código: escrita de ADULTO, para uma CRIANÇA da própria casa, assinada
-- por ele mesmo. Cada cláusula fecha uma porta:
--   - `casa_id = casa_atual()`: não emite código em casa alheia;
--   - `papel_atual() = 'adulto'`: criança não liga aparelho de ninguém;
--   - `criado_por = identidade`: o código não sai em nome de outro adulto;
--   - `crianca_id` da casa e com papel criança: código para um adulto seria
--     login sem senha para a conta dele.
CREATE POLICY "adulto_gera_pareamento_da_crianca" ON "pareamentos"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND "criado_por" = nullif(current_setting('app.current_user_id', true), '')::uuid
    AND "crianca_id" IN (SELECT id FROM moradores WHERE casa_id = casa_atual() AND papel = 'crianca')
  );--> statement-breakpoint

-- Só INSERT, e só nestas colunas. Sem SELECT: nem o hash volta para a API
-- autenticada, e o adulto já tem o código na tela. Sem `expira_em`: a validade
-- é o default do banco. Sem UPDATE: marcar uso é `pareia_crianca()`.
GRANT INSERT ("casa_id", "crianca_id", "codigo_hash", "criado_por") ON "pareamentos" TO casa_app;--> statement-breakpoint

-- As duas policies do casa_owner existem pela armadilha do FORCE RLS, a mesma
-- de `convites` (0005): `pareia_crianca()` roda como casa_owner. O raio delas é
-- o corpo da função.
CREATE POLICY "pareia_crianca_le_o_codigo" ON "pareamentos"
  FOR SELECT TO casa_owner
  USING (true);--> statement-breakpoint

CREATE POLICY "pareia_crianca_consome_o_codigo" ON "pareamentos"
  FOR UPDATE TO casa_owner
  USING (true) WITH CHECK (true);--> statement-breakpoint

-- pareia_crianca() — troca o hash de um código vivo pelo id da criança, e
-- consome o código. Roda ANTES de existir identidade (rota sem login), por isso
-- o EXECUTE é do casa_auth, que em seguida abre a sessão da criança.
--
-- FOR UPDATE pelo mesmo motivo de `entra_na_casa()`: dois aparelhos com o mesmo
-- código ao mesmo tempo — o segundo reavalia o WHERE depois do lock, vê
-- `usado_em` preenchido e cai na recusa.
--
-- Inexistente, expirado e já usado dão a MESMA recusa, como no convite.
CREATE FUNCTION pareia_crianca(p_codigo_hash text) RETURNS uuid
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_pareamento uuid;
  v_crianca uuid;
BEGIN
  SELECT id, crianca_id INTO v_pareamento, v_crianca
    FROM pareamentos
   WHERE codigo_hash = p_codigo_hash
     AND usado_em IS NULL
     AND expira_em > now()
   ORDER BY criado_em DESC
   LIMIT 1
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'código de pareamento inválido' USING ERRCODE = 'C0005';
  END IF;

  UPDATE pareamentos SET usado_em = now() WHERE id = v_pareamento;

  RETURN v_crianca;
END;
$$;--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION pareia_crianca(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION pareia_crianca(text) TO casa_auth;--> statement-breakpoint

-- ── Desligar o aparelho da criança: um adulto da casa revoga as sessões dela
-- (perdeu o tablet, trocou de aparelho). Usa o grant que casa_app já tem em
-- `sessoes` desde 0004 — SELECT de jti/morador/família/revogada_em e UPDATE de
-- `revogada_em` — e acrescenta duas policies com o mesmo alvo: sessões de uma
-- CRIANÇA da casa, vistas por um ADULTO. A de SELECT é necessária porque o
-- UPDATE filtra por `morador_id`.
CREATE POLICY "adulto_le_sessoes_da_crianca" ON "sessoes"
  FOR SELECT TO casa_app
  USING (
    papel_atual() = 'adulto'
    AND "morador_id" IN (SELECT id FROM moradores WHERE casa_id = casa_atual() AND papel = 'crianca')
  );--> statement-breakpoint

CREATE POLICY "adulto_revoga_sessoes_da_crianca" ON "sessoes"
  FOR UPDATE TO casa_app
  USING (
    papel_atual() = 'adulto'
    AND "morador_id" IN (SELECT id FROM moradores WHERE casa_id = casa_atual() AND papel = 'crianca')
  )
  WITH CHECK (
    papel_atual() = 'adulto'
    AND "morador_id" IN (SELECT id FROM moradores WHERE casa_id = casa_atual() AND papel = 'crianca')
  );
