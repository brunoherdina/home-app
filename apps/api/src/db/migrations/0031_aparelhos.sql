CREATE TABLE "aparelhos" (
	"token" text PRIMARY KEY NOT NULL,
	"morador_id" uuid NOT NULL,
	"hora" smallint,
	"pedidos" boolean DEFAULT false NOT NULL,
	"lembrado_em" date,
	"avisado_em" timestamp with time zone NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "aparelhos" ADD CONSTRAINT "aparelhos_morador_id_moradores_id_fk" FOREIGN KEY ("morador_id") REFERENCES "public"."moradores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "aparelhos_morador_id_idx" ON "aparelhos" USING btree ("morador_id");--> statement-breakpoint

-- Daqui para baixo é SQL escrito à mão (ADR-0005).
--
-- ADR-0043 — lembretes no celular. O banco decide QUANDO um aviso pode sair:
--   * só das 8h às 21h no relógio da casa (horário de silêncio);
--   * um lembrete do dia por aparelho, na hora que a pessoa escolheu;
--   * aviso de pedido no máximo a cada 30 minutos, com o que chegou junto.
-- As funções `reserva_*` marcam o aparelho ANTES do envio: o worker que cai no
-- meio perde um aviso, nunca manda dois.

ALTER TABLE "aparelhos" ADD CONSTRAINT "token_do_expo"
  CHECK ("token" ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,200}\]$');--> statement-breakpoint
ALTER TABLE "aparelhos" ADD CONSTRAINT "hora_fora_do_silencio"
  CHECK ("hora" IS NULL OR "hora" BETWEEN 8 AND 20);--> statement-breakpoint

ALTER TABLE "aparelhos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "aparelhos" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Cada um alcança os próprios aparelhos. O adulto alcança também os das
-- crianças da casa, para desligar o celular dela desligar os avisos junto.
CREATE POLICY "alcanca_os_proprios_aparelhos" ON "aparelhos"
  FOR SELECT TO casa_app
  USING (
    "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    OR (papel_atual() = 'adulto' AND EXISTS (
      SELECT 1 FROM moradores m
       WHERE m.id = "morador_id" AND m.papel = 'crianca' AND m.casa_id = casa_atual()
    ))
  );--> statement-breakpoint
CREATE POLICY "desliga_os_proprios_aparelhos" ON "aparelhos"
  FOR DELETE TO casa_app
  USING (
    "morador_id" = nullif(current_setting('app.current_user_id', true), '')::uuid
    OR (papel_atual() = 'adulto' AND EXISTS (
      SELECT 1 FROM moradores m
       WHERE m.id = "morador_id" AND m.papel = 'crianca' AND m.casa_id = casa_atual()
    ))
  );--> statement-breakpoint
GRANT SELECT, DELETE ON TABLE "aparelhos" TO casa_app;--> statement-breakpoint

-- As funções rodam como casa_owner, que o FORCE RLS sujeita às policies.
CREATE POLICY "funcoes_cuidam_dos_aparelhos" ON "aparelhos"
  FOR ALL TO casa_owner USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "funcoes_contam_os_pedidos" ON "pedidos"
  FOR SELECT TO casa_owner USING ("estado" = 'pendente');--> statement-breakpoint

-- Liga ou ajusta os avisos deste celular para quem está na transação. O mesmo
-- celular com outra conta passa a ser só da conta nova: sem isto, quem saiu
-- continuaria recebendo no aparelho de quem entrou.
CREATE FUNCTION guarda_aparelho(p_token text, p_hora smallint, p_pedidos boolean) RETURNS void
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_eu uuid := nullif(current_setting('app.current_user_id', true), '')::uuid;
  v_local timestamp := now() AT TIME ZONE 'America/Sao_Paulo';
  -- Escolher uma hora que já passou começa amanhã, e não com um aviso na hora.
  v_hoje date := CASE WHEN extract(hour FROM v_local) >= p_hora THEN v_local::date END;
  v_pedidos boolean := p_pedidos AND papel_atual() = 'adulto';
BEGIN
  IF v_eu IS NULL OR papel_atual() IS NULL THEN
    RAISE EXCEPTION 'guarda_aparelho sem identidade na transação' USING ERRCODE = 'C0002';
  END IF;

  INSERT INTO aparelhos AS a (token, morador_id, hora, pedidos, lembrado_em, avisado_em)
  VALUES (p_token, v_eu, p_hora, v_pedidos, v_hoje, now() - interval '30 minutes')
  ON CONFLICT (token) DO UPDATE SET
    morador_id = v_eu,
    hora = p_hora,
    pedidos = v_pedidos,
    -- O app grava de novo a cada abertura: sem mudança, o que já foi avisado fica.
    lembrado_em = CASE
      WHEN a.morador_id = v_eu AND a.hora IS NOT DISTINCT FROM p_hora THEN a.lembrado_em
      WHEN a.morador_id = v_eu THEN greatest(a.lembrado_em, v_hoje)
      ELSE v_hoje END,
    avisado_em = CASE
      WHEN a.morador_id = v_eu AND a.pedidos THEN a.avisado_em
      ELSE now() - interval '30 minutes' END,
    atualizado_em = now();

  -- Teto de folga: ninguém tem mais de dez celulares; sai o mais antigo.
  DELETE FROM aparelhos WHERE token IN (
    SELECT token FROM aparelhos WHERE morador_id = v_eu ORDER BY atualizado_em DESC, token OFFSET 10
  );
END
$$;--> statement-breakpoint

-- Os aparelhos com lembrete para agora, já marcados. A janela é de três horas:
-- worker que ficou fora do ar não manda à noite o lembrete da manhã.
CREATE FUNCTION reserva_lembretes_do_dia(p_agora timestamptz)
  RETURNS TABLE (token text, morador_id uuid)
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    WITH relogio AS (
      SELECT (p_agora AT TIME ZONE 'America/Sao_Paulo')::date AS hoje,
             extract(hour FROM p_agora AT TIME ZONE 'America/Sao_Paulo')::int AS hora
    )
    UPDATE aparelhos a SET lembrado_em = r.hoje
      FROM relogio r
     WHERE r.hora BETWEEN 8 AND 20
       AND r.hora >= a.hora AND r.hora < a.hora + 3
       AND a.lembrado_em IS DISTINCT FROM r.hoje
    RETURNING a.token, a.morador_id
$$;--> statement-breakpoint

-- Os aparelhos de adulto com pedido de criança que ainda não foi avisado, já
-- marcados, com quantos pedidos esperam na casa. Pedido da noite sai às 8h, se
-- ninguém respondeu antes.
CREATE FUNCTION reserva_avisos_de_pedido(p_agora timestamptz)
  RETURNS TABLE (token text, quantos int)
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    WITH esperando AS (
      SELECT m.id AS morador_id, count(*)::int AS quantos, max(p.criado_em) AS ultimo
        FROM moradores m
        JOIN pedidos p ON p.casa_id = m.casa_id AND p.estado = 'pendente'
       WHERE m.papel = 'adulto'
       GROUP BY m.id
    )
    UPDATE aparelhos a SET avisado_em = p_agora
      FROM esperando e
     WHERE a.morador_id = e.morador_id
       AND a.pedidos
       AND e.ultimo > a.avisado_em
       AND a.avisado_em <= p_agora - interval '30 minutes'
       AND extract(hour FROM p_agora AT TIME ZONE 'America/Sao_Paulo') BETWEEN 8 AND 20
    RETURNING a.token, e.quantos
$$;--> statement-breakpoint

-- Endereço que o Google ou a Apple disse que não existe mais (app apagado).
CREATE FUNCTION esquece_aparelhos(p_tokens text[]) RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DELETE FROM aparelhos WHERE token = ANY (p_tokens)
$$;--> statement-breakpoint

-- O casa_app guarda o próprio aparelho. Quem olha a casa dos outros é só o
-- casa_auth, o role que já trabalha sem identidade (ADR-0013), no worker.
REVOKE EXECUTE ON FUNCTION guarda_aparelho(text, smallint, boolean) FROM PUBLIC;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION reserva_lembretes_do_dia(timestamptz) FROM PUBLIC;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION reserva_avisos_de_pedido(timestamptz) FROM PUBLIC;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION esquece_aparelhos(text[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION guarda_aparelho(text, smallint, boolean) TO casa_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION reserva_lembretes_do_dia(timestamptz) TO casa_auth;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION reserva_avisos_de_pedido(timestamptz) TO casa_auth;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION esquece_aparelhos(text[]) TO casa_auth;
