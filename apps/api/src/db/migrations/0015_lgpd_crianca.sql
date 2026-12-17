ALTER TABLE "moradores" ADD COLUMN "responsavel_autorizou_em" timestamp with time zone;--> statement-breakpoint
-- Daqui para baixo é SQL escrito à mão: o drizzle-kit não gera policy, GRANT
-- nem função (ADR-0005).
--
-- ADR-0023 — LGPD da criança (C3b). Duas coisas:
--
-- 1. O adulto que cadastra declara que é pai, mãe ou responsável legal e
--    autoriza o cadastro (LGPD art. 14, §1). O banco recusa o cadastro sem a
--    declaração e guarda QUANDO ela foi feita, em `responsavel_autorizou_em`.
--    Quem fez já está em `criado_por`. Criança cadastrada antes desta
--    migration fica com NULL: não houve aviso, e o banco não inventa um.
--
-- 2. Um adulto da casa remove a criança, e com ela o que é só dela: a conta,
--    as sessões, os códigos de pareamento e os pedidos (de tarefa e de troca).
--    Tudo isso já sai pelas FKs `on delete cascade`. As conclusões ficam, com
--    `morador_id` NULL pela FK `set null` (0007): os pontos das tarefas feitas
--    continuam no total da casa, sem nome. A tarefa Fixa dela fica sem
--    responsável (`set null`, 0006).

-- ── cria_crianca() ganha a declaração do responsável. Assinatura nova (três
-- parâmetros) e a antiga sai: um cadastro sem a declaração não tem mais porta.
DROP FUNCTION "cria_crianca"(text, text);--> statement-breakpoint

CREATE FUNCTION cria_crianca(p_apelido text, p_cor text, p_responsavel_autoriza boolean) RETURNS uuid
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_morador uuid := nullif(current_setting('app.current_user_id', true), '')::uuid;
  v_casa uuid;
  v_papel papel_morador;
  v_crianca uuid := gen_random_uuid();
BEGIN
  IF v_morador IS NULL THEN
    RAISE EXCEPTION 'cria_crianca sem identidade na transação' USING ERRCODE = 'C0002';
  END IF;

  SELECT casa_id, papel INTO v_casa, v_papel FROM moradores WHERE id = v_morador;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'identidade não corresponde a morador' USING ERRCODE = 'C0002';
  END IF;

  IF v_papel IS DISTINCT FROM 'adulto' OR v_casa IS NULL THEN
    RAISE EXCEPTION 'só adulto com casa cadastra criança' USING ERRCODE = 'C0004';
  END IF;

  -- `IS NOT TRUE` pega false e NULL: só um sim explícito cadastra.
  IF p_responsavel_autoriza IS NOT TRUE THEN
    RAISE EXCEPTION 'cadastro de criança exige a autorização do responsável' USING ERRCODE = 'C0006';
  END IF;

  INSERT INTO moradores ("id", "apelido", "cor", "papel", "casa_id", "criado_por", "responsavel_autorizou_em")
  VALUES (v_crianca, p_apelido, p_cor, 'crianca', v_casa, v_morador, now());

  RETURN v_crianca;
END;
$$;--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION cria_crianca(text, text, boolean) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION cria_crianca(text, text, boolean) TO casa_app;--> statement-breakpoint

-- A policy de INSERT de 0009 exigia `criado_por` = identidade. Agora exige
-- também a data da autorização: nenhuma criança nova nasce sem ela.
DROP POLICY "cria_crianca_insere_a_crianca" ON "moradores";--> statement-breakpoint
CREATE POLICY "cria_crianca_insere_a_crianca" ON "moradores"
  FOR INSERT TO casa_owner
  WITH CHECK (
    "papel" = 'crianca'
    AND "criado_por" = nullif(current_setting('app.current_user_id', true), '')::uuid
    AND "responsavel_autorizou_em" IS NOT NULL
  );--> statement-breakpoint

-- ── remove_crianca() — a única porta para apagar um morador pelo app. Mesmo
-- molde de `cria_crianca()`: SECURITY DEFINER, search_path fixo, EXECUTE
-- revogado de PUBLIC. casa_app continua sem DELETE em `moradores`.
--
-- As duas policies do casa_owner existem pela armadilha do FORCE RLS, a mesma
-- de `convites` (0005) e `pareamentos` (0010): a função roda como casa_owner,
-- e as policies de leitura de `moradores` para os outros são `TO casa_app`.
-- O raio delas é só criança: nem a função alcança uma conta de adulto.
CREATE POLICY "remove_crianca_le_a_crianca" ON "moradores"
  FOR SELECT TO casa_owner
  USING ("papel" = 'crianca');--> statement-breakpoint

CREATE POLICY "remove_crianca_apaga_a_crianca" ON "moradores"
  FOR DELETE TO casa_owner
  USING ("papel" = 'crianca');--> statement-breakpoint

CREATE FUNCTION remove_crianca(p_crianca uuid) RETURNS void
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_morador uuid := nullif(current_setting('app.current_user_id', true), '')::uuid;
  v_casa uuid;
  v_papel papel_morador;
BEGIN
  IF v_morador IS NULL THEN
    RAISE EXCEPTION 'remove_crianca sem identidade na transação' USING ERRCODE = 'C0002';
  END IF;

  SELECT casa_id, papel INTO v_casa, v_papel FROM moradores WHERE id = v_morador;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'identidade não corresponde a morador' USING ERRCODE = 'C0002';
  END IF;

  IF v_papel IS DISTINCT FROM 'adulto' OR v_casa IS NULL THEN
    RAISE EXCEPTION 'só adulto com casa remove criança' USING ERRCODE = 'C0004';
  END IF;

  -- A mesma trava por criança das trocas (ADR-0022): uma liberação de troca
  -- que já começou termina antes de a criança sair, e nenhuma começa depois.
  PERFORM pg_advisory_xact_lock(hashtextextended('saldo:' || p_crianca::text, 0));

  -- Criança de outra casa, adulto e uuid inventado dão a mesma resposta.
  DELETE FROM moradores
   WHERE id = p_crianca AND papel = 'crianca' AND casa_id = v_casa;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'criança não encontrada nesta casa' USING ERRCODE = 'C0007';
  END IF;
END;
$$;--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION remove_crianca(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION remove_crianca(uuid) TO casa_app;
