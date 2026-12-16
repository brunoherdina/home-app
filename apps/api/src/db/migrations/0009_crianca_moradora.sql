CREATE TYPE "public"."papel_morador" AS ENUM('adulto', 'crianca');--> statement-breakpoint
ALTER TABLE "moradores" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "moradores" ADD COLUMN "papel" "papel_morador" DEFAULT 'adulto' NOT NULL;--> statement-breakpoint
ALTER TABLE "moradores" ADD COLUMN "criado_por" uuid;--> statement-breakpoint
ALTER TABLE "moradores" ADD CONSTRAINT "moradores_criado_por_moradores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."moradores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Daqui para baixo é SQL escrito à mão: o drizzle-kit não gera CHECK, policy,
-- GRANT nem função (ADR-0005).
--
-- ADR-0019 — a criança é moradora da casa, com um papel próprio. Esta migration
-- traz o papel e o que muda nas tabelas que já existem: e-mail opcional só para
-- criança, `papel_atual()` e as escritas que passam a ser só de adulto.
-- Pareamento (0010) e pedidos (0011) vêm nas próximas.

-- E-mail só pode faltar em conta de criança. Adulto continua entrando por
-- e-mail e senha (ou Google), e um adulto sem e-mail seria conta sem caminho
-- de volta.
ALTER TABLE "moradores" ADD CONSTRAINT "email_so_falta_para_crianca"
  CHECK ("papel" = 'crianca' OR "email" IS NOT NULL);--> statement-breakpoint

-- papel_atual() — o papel de quem está na transação, no mesmo molde de
-- `casa_atual()` (ADR-0012): SECURITY DEFINER, sem parâmetro, search_path fixo,
-- EXECUTE revogado de PUBLIC. Lê UMA linha, a da identidade, pela policy
-- "a si mesmo" (TO PUBLIC); nenhuma policy de `moradores` chama esta função,
-- então a leitura interna não recursa.
--
-- Sem identidade devolve NULL, e `NULL = 'adulto'` é NULL: toda policy que pede
-- adulto nega por padrão.
CREATE FUNCTION papel_atual() RETURNS papel_morador
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT papel FROM moradores
     WHERE id = nullif(current_setting('app.current_user_id', true), '')::uuid
  $$;--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION papel_atual() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION papel_atual() TO casa_app;--> statement-breakpoint

-- O app precisa saber quem é criança para mostrar o selo e esconder o que ela
-- não pode fazer. `criado_por` fica de fora: não há tela que o leia.
GRANT SELECT ("papel") ON "moradores" TO casa_app;--> statement-breakpoint

-- ── Tarefas: ler continua de todo mundo da casa; criar, editar e apagar passam
-- a ser de adulto (decisão 2 do plano). As três policies são recriadas com a
-- mesma regra de antes MAIS `papel_atual() = 'adulto'`. E criança não entra no
-- rodízio (decisão 3): no modo rodízio o responsável tem de ser adulto.
DROP POLICY "morador_cria_tarefa_na_propria_casa" ON "tarefas";--> statement-breakpoint
CREATE POLICY "morador_cria_tarefa_na_propria_casa" ON "tarefas"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND (
      "responsavel_id" IS NULL
      OR "responsavel_id" IN (
        SELECT id FROM moradores
        WHERE casa_id = casa_atual()
          AND ("tarefas"."modo" <> 'rodizio' OR papel = 'adulto')
      )
    )
  );--> statement-breakpoint

DROP POLICY "morador_edita_as_tarefas_da_casa" ON "tarefas";--> statement-breakpoint
CREATE POLICY "morador_edita_as_tarefas_da_casa" ON "tarefas"
  FOR UPDATE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto')
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND (
      "responsavel_id" IS NULL
      OR "responsavel_id" IN (
        SELECT id FROM moradores
        WHERE casa_id = casa_atual()
          AND ("tarefas"."modo" <> 'rodizio' OR papel = 'adulto')
      )
    )
  );--> statement-breakpoint

DROP POLICY "morador_apaga_as_tarefas_da_casa" ON "tarefas";--> statement-breakpoint
CREATE POLICY "morador_apaga_as_tarefas_da_casa" ON "tarefas"
  FOR DELETE TO casa_app
  USING ("casa_id" = casa_atual() AND papel_atual() = 'adulto');--> statement-breakpoint

-- ── Convites: só adulto convida. Cancelar (0008) não muda: só quem emitiu
-- cancela, e criança não emite.
DROP POLICY "morador_convida_para_a_propria_casa" ON "convites";--> statement-breakpoint
CREATE POLICY "morador_convida_para_a_propria_casa" ON "convites"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND "criado_por" = nullif(current_setting('app.current_user_id', true), '')::uuid
    AND papel_atual() = 'adulto'
  );--> statement-breakpoint

-- ── Conclusões: a criança não registra conclusão direto — o que ela fez vira
-- pedido (0011), e quem grava a conclusão é o adulto que aprovou. A policy de
-- INSERT da 0007 ganha o papel aqui; a 0011 acrescenta o ramo do pedido.
DROP POLICY "morador_conclui_na_propria_casa" ON "conclusoes";--> statement-breakpoint
CREATE POLICY "morador_conclui_na_propria_casa" ON "conclusoes"
  FOR INSERT TO casa_app
  WITH CHECK (
    "casa_id" = casa_atual()
    AND papel_atual() = 'adulto'
    AND "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    AND "tarefa_id" IN (SELECT id FROM tarefas WHERE casa_id = casa_atual())
  );--> statement-breakpoint

-- ── cria_crianca() — a TERCEIRA porta para um morador ter casa, depois de
-- `cria_casa()` (0003) e `entra_na_casa()` (0005). Aqui quem ganha a casa não é
-- a identidade, é uma conta nova de criança que nasce já dentro da casa do
-- adulto. casa_app continua sem INSERT em `moradores`: cadastrar criança é esta
-- operação nomeada, com a prova dentro dela (quem chama é adulto e tem casa).
--
-- O id é gerado aqui e não lido com RETURNING, pelo mesmo motivo de
-- `cria_casa()`: RETURNING exigiria policy de SELECT para casa_owner sobre a
-- linha nova.
CREATE POLICY "cria_crianca_insere_a_crianca" ON "moradores"
  FOR INSERT TO casa_owner
  WITH CHECK (
    "papel" = 'crianca'
    AND "criado_por" = nullif(current_setting('app.current_user_id', true), '')::uuid
  );--> statement-breakpoint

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

  -- Mesma recusa para "não é adulto" e "não tem casa": nos dois casos não há
  -- casa em que a criança possa nascer pelas mãos de quem chamou.
  IF v_papel IS DISTINCT FROM 'adulto' OR v_casa IS NULL THEN
    RAISE EXCEPTION 'só adulto com casa cadastra criança' USING ERRCODE = 'C0004';
  END IF;

  INSERT INTO moradores ("id", "apelido", "cor", "papel", "casa_id", "criado_por")
  VALUES (v_crianca, p_apelido, p_cor, 'crianca', v_casa, v_morador);

  RETURN v_crianca;
END;
$$;--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION cria_crianca(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION cria_crianca(text, text) TO casa_app;
