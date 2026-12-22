-- SQL escrito à mão: o drizzle-kit não gera função nem policy (ADR-0005).
-- Esta migration não muda nenhuma tabela.
--
-- ADR-0040 — excluir a conta do adulto (conformidade com o Google Play e LGPD).
--
-- `exclui_conta()` é a única porta para apagar a conta de um adulto. Mesmo
-- molde de `remove_crianca()` (0015): SECURITY DEFINER, search_path fixo,
-- EXECUTE só do casa_app. Quem chama é a identidade da transação, nunca um id
-- passado à mão: ninguém apaga a conta de outra pessoa.
--
-- Duas saídas:
--
-- 1. A casa tem outro adulto: sai só a conta. O que é só dela vai junto pelas
--    FKs `on delete cascade` (sessões, códigos, marcas, aprovações). O que é
--    da casa fica sem nome pelas FKs `set null`: as conclusões continuam no
--    total da casa, a tarefa Fixa fica sem responsável, e quem criou a criança
--    vira NULL (ADR-0019). Do mesmo jeito que a remoção da criança (ADR-0023).
--
-- 2. É o último adulto da casa: sai a casa inteira. Sem adulto, as crianças
--    ficariam sem responsável e sem ninguém para remover os dados delas, então
--    elas saem antes, e a casa leva o resto pelas FKs `on delete cascade`.
--
-- Os deletes em cascata e os `set null` rodam como dono da tabela e não passam
-- pela RLS; as policies abaixo só abrem para a função o que ela apaga
-- diretamente. A trava na linha da casa serializa dois adultos excluindo a
-- conta ao mesmo tempo: sem ela, cada um veria o outro e os dois sairiam,
-- deixando a casa sem adulto.

-- A própria linha, e só ela. As de leitura já existem: `funcoes_leem_os_adultos`
-- (0025) e `remove_crianca_le_a_crianca` (0015).
CREATE POLICY "exclui_conta_apaga_o_proprio" ON "moradores"
  FOR DELETE TO casa_owner
  USING (
    "papel" = 'adulto'
    AND "id" = nullif(current_setting('app.current_user_id', true), '')::uuid
  );--> statement-breakpoint

-- Uma casa só sai quando não tem mais nenhum morador: a policy confere de
-- novo o que a função já garantiu.
CREATE POLICY "exclui_conta_apaga_a_casa_vazia" ON "casas"
  FOR DELETE TO casa_owner
  USING (NOT EXISTS (SELECT 1 FROM "moradores" m WHERE m."casa_id" = "casas"."id"));--> statement-breakpoint

CREATE FUNCTION exclui_conta() RETURNS text
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_morador uuid := nullif(current_setting('app.current_user_id', true), '')::uuid;
  v_casa uuid;
  v_papel papel_morador;
  v_crianca uuid;
BEGIN
  IF v_morador IS NULL THEN
    RAISE EXCEPTION 'exclui_conta sem identidade na transação' USING ERRCODE = 'C0002';
  END IF;

  SELECT casa_id, papel INTO v_casa, v_papel FROM moradores WHERE id = v_morador;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'identidade não corresponde a morador' USING ERRCODE = 'C0002';
  END IF;

  -- Criança não tem conta para excluir: quem a remove é um adulto da casa.
  IF v_papel IS DISTINCT FROM 'adulto' THEN
    RAISE EXCEPTION 'só adulto exclui a própria conta' USING ERRCODE = 'C0013';
  END IF;

  IF v_casa IS NULL THEN
    DELETE FROM moradores WHERE id = v_morador;
    RETURN 'conta';
  END IF;

  PERFORM 1 FROM casas WHERE id = v_casa FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM moradores
     WHERE casa_id = v_casa AND papel = 'adulto' AND id <> v_morador
  ) THEN
    DELETE FROM moradores WHERE id = v_morador;
    RETURN 'conta';
  END IF;

  -- Último adulto. Cada criança pega a trava do saldo (ADR-0022), como na
  -- remoção, para não cruzar com uma troca sendo liberada agora.
  FOR v_crianca IN
    SELECT id FROM moradores WHERE casa_id = v_casa AND papel = 'crianca' ORDER BY id
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('saldo:' || v_crianca::text, 0));
    DELETE FROM moradores WHERE id = v_crianca;
  END LOOP;

  DELETE FROM moradores WHERE id = v_morador;
  DELETE FROM casas WHERE id = v_casa;
  RETURN 'casa';
END;
$$;--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION exclui_conta() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION exclui_conta() TO casa_app;
