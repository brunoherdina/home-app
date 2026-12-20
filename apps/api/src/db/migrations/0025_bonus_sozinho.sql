-- Migration escrita à mão (ADR-0005): só função e policies, nada no schema TS.
--
-- ADR-0036 — o bônus da tarefa detestada (ADR-0010) liga sozinho quando todos
-- os adultos da casa marcaram "Detesto" nela (ADR-0035). O resto do app só
-- fica sabendo de um sim ou não por tarefa: a função não devolve contagem,
-- nomes nem a marca de ninguém.
--
-- Por que SECURITY DEFINER: a policy de `preferencias` (0024) só mostra a
-- própria linha, e é isso que tem de continuar valendo para o casa_app. A
-- pergunta "todos detestam?" precisa olhar a linha dos outros, então quem olha
-- é a função, como casa_owner, e o que sai dela é só o booleano. Mesmo molde de
-- `casa_atual()`, `entra_na_casa()` e `remove_crianca()`: search_path fixo,
-- EXECUTE revogado de PUBLIC.
--
-- As duas policies TO casa_owner existem pela armadilha do FORCE RLS (a mesma
-- de 0005, 0010 e 0015): a função roda como casa_owner, que também está sujeito
-- às policies, e as de leitura dos outros são `TO casa_app`. O raio delas é o
-- corpo das funções definer; casa_owner não é role de runtime (ADR-0002).
--
-- Uma casa de um adulto só nunca liga o bônus: "todos detestam" ali seria um
-- bônus para si mesmo, e o rodízio de uma pessoa não tem injustiça a
-- compensar.

CREATE POLICY "funcoes_leem_as_preferencias" ON "preferencias"
  FOR SELECT TO casa_owner
  USING (true);--> statement-breakpoint

-- Só adulto: a de criança já existe (`remove_crianca_le_a_crianca`, 0015).
-- Nenhuma das duas chama função, então a leitura de `casa_atual()` (também
-- como casa_owner) não recursa.
CREATE POLICY "funcoes_leem_os_adultos" ON "moradores"
  FOR SELECT TO casa_owner
  USING ("papel" = 'adulto');--> statement-breakpoint

CREATE FUNCTION todos_os_adultos_detestam(p_tarefa uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    WITH adultos AS (
      SELECT m.id FROM moradores m
       WHERE m.casa_id = casa_atual() AND m.papel = 'adulto'
    )
    SELECT (SELECT count(*) FROM adultos) >= 2
       AND NOT EXISTS (
         SELECT 1 FROM adultos a
          WHERE NOT EXISTS (
            SELECT 1 FROM preferencias p
             WHERE p.tarefa_id = p_tarefa
               AND p.casa_id = casa_atual()
               AND p.morador_id = a.id
               AND p.valor = 'detesto'
          )
       )
  $$;--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION todos_os_adultos_detestam(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION todos_os_adultos_detestam(uuid) TO casa_app;
