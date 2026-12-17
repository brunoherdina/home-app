-- Inverso de 0015_lgpd_crianca.sql.
--
-- Criança removida não volta: o down só tira a porta de remover e devolve o
-- cadastro à forma de 0009. A data da autorização sai com a coluna; quem
-- desce aceita perder esse registro.

DROP FUNCTION IF EXISTS remove_crianca(uuid);--> statement-breakpoint
DROP POLICY IF EXISTS "remove_crianca_apaga_a_crianca" ON "moradores";--> statement-breakpoint
DROP POLICY IF EXISTS "remove_crianca_le_a_crianca" ON "moradores";--> statement-breakpoint

DROP POLICY IF EXISTS "cria_crianca_insere_a_crianca" ON "moradores";--> statement-breakpoint
CREATE POLICY "cria_crianca_insere_a_crianca" ON "moradores"
  FOR INSERT TO casa_owner
  WITH CHECK (
    "papel" = 'crianca'
    AND "criado_por" = nullif(current_setting('app.current_user_id', true), '')::uuid
  );--> statement-breakpoint

DROP FUNCTION IF EXISTS cria_crianca(text, text, boolean);--> statement-breakpoint

CREATE FUNCTION cria_crianca(p_apelido text, p_cor text) RETURNS uuid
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

  INSERT INTO moradores ("id", "apelido", "cor", "papel", "casa_id", "criado_por")
  VALUES (v_crianca, p_apelido, p_cor, 'crianca', v_casa, v_morador);

  RETURN v_crianca;
END;
$$;--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION cria_crianca(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION cria_crianca(text, text) TO casa_app;--> statement-breakpoint

ALTER TABLE "moradores" DROP COLUMN IF EXISTS "responsavel_autorizou_em";
