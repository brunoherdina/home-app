#!/usr/bin/env bash
# Casa — prova que a migration é reversível: up → down → up no banco local.
#
# O drizzle-kit não gera down (ADR-0005). A reversibilidade deixou de ser
# garantia da ferramenta e virou disciplina; este script é o que a torna
# cobrável. Roda depois de toda migration nova.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$RAIZ/infra"
[[ -f .env ]] && set -a && source .env && set +a

: "${POSTGRES_DB:?defina POSTGRES_DB}"
: "${CASA_OWNER_PASSWORD:?defina CASA_OWNER_PASSWORD}"

MIGRATIONS="$RAIZ/apps/api/src/db/migrations"
falhas=0

# Migration roda como casa_owner. Nunca como casa_app (que não altera schema) e
# nunca como superusuário.
como_owner() {
  docker compose exec -T -e PGPASSWORD="$CASA_OWNER_PASSWORD" postgres \
    psql -tAXq -v ON_ERROR_STOP=1 -U casa_owner -d "$POSTGRES_DB" "$@"
}

afirma() { # afirma <descrição> <esperado> <obtido>
  if [[ "$2" == "$3" ]]; then
    printf '  ok   %s\n' "$1"
  else
    printf '  FALHA %s (esperado %q, obtido %q)\n' "$1" "$2" "$3"
    falhas=$((falhas + 1))
  fi
}

aplica_up() {
  (cd "$RAIZ" && npm run --silent db:migrate -w @casa/api >/dev/null)
}

aplica_down() {
  # Ordem inversa dos arquivos: o down mais novo primeiro.
  local arquivo
  for arquivo in $(ls -r "$MIGRATIONS"/*.down.sql); do
    como_owner -f - < "$arquivo" >/dev/null
  done
  # O migrator do drizzle registra o que já aplicou; sem limpar, o próximo up
  # acha que não há nada a fazer e o teste passaria sem testar nada.
  como_owner -c "truncate table drizzle.__drizzle_migrations" >/dev/null
}

estrutura() { # asserções que valem depois de todo up
  # ── 0000 + 0001: toda tabela nasce com RLS, FORCE e dono casa_owner.
  local tabela
  for tabela in moradores casas sessoes revoked_tokens tarefas convites conclusoes pareamentos pedidos recuperacoes_senha listas_de_compra itens_de_compra recompensas verificacoes_email usos_da_troca preferencias mudancas_do_bonus aprovacoes_do_bonus; do
    afirma "tabela $tabela existe" "1" \
      "$(como_owner -c "select count(*) from pg_tables where schemaname='public' and tablename='$tabela'")"
    afirma "$tabela com RLS habilitada" "t" \
      "$(como_owner -c "select relrowsecurity from pg_class where relname='$tabela'")"
    afirma "$tabela com FORCE RLS" "t" \
      "$(como_owner -c "select relforcerowsecurity from pg_class where relname='$tabela'")"
    afirma "$tabela não é do casa_app" "casa_owner" \
      "$(como_owner -c "select tableowner from pg_tables where tablename='$tabela'")"
  done

  # ── moradores (0000 + as policies novas de 0001)
  afirma "nove policies em moradores (2 de 0000 + mesma_casa + casa_auth + cria_crianca + as 2 de remove_crianca + a de 0025 + a de exclui_conta)" "9" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='moradores'")"
  afirma "as policies de identidade leem com nullif (a de exclui_conta também)" "3" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='moradores' and qual ilike '%nullif%'")"
  # O grant de 0001 é POR COLUNA: convivência para casa_app, credencial para
  # casa_auth. has_table_privilege não enxerga grant de coluna — as asserções
  # descem ao nível certo.
  afirma "casa_app lê apelido" "t" \
    "$(como_owner -c "select has_column_privilege('casa_app','moradores','apelido','SELECT')")"
  afirma "casa_app NÃO lê hash_senha" "f" \
    "$(como_owner -c "select has_column_privilege('casa_app','moradores','hash_senha','SELECT')")"
  afirma "casa_auth lê hash_senha" "t" \
    "$(como_owner -c "select has_column_privilege('casa_auth','moradores','hash_senha','SELECT')")"
  afirma "casa_auth NÃO lê apelido" "f" \
    "$(como_owner -c "select has_column_privilege('casa_auth','moradores','apelido','SELECT')")"
  # ── 0002: o register (story 4) concede INSERT ao casa_auth, por coluna.
  afirma "casa_auth insere email em moradores" "t" \
    "$(como_owner -c "select has_column_privilege('casa_auth','moradores','email','INSERT')")"
  # A assimetria que o grant de coluna torna possível: escrever a primeira
  # versão do próprio perfil sem poder ler o perfil dos outros.
  afirma "casa_auth escreve apelido mas não o lê" "t" \
    "$(como_owner -c "select has_column_privilege('casa_auth','moradores','apelido','INSERT') and not has_column_privilege('casa_auth','moradores','apelido','SELECT')")"
  # casa_id fora do grant: entrar numa casa é a story 6, e um bug em /api/auth
  # não consegue enfiar ninguém numa casa alheia se o privilégio não existe.
  afirma "casa_auth NÃO insere casa_id" "f" \
    "$(como_owner -c "select has_column_privilege('casa_auth','moradores','casa_id','INSERT')")"
  afirma "casa_app não insere em moradores" "f" \
    "$(como_owner -c "select has_table_privilege('casa_app','moradores','INSERT') or has_any_column_privilege('casa_app','moradores','INSERT')")"

  # ── casa_atual() (ADR-0012)
  afirma "casa_atual() existe" "1" \
    "$(como_owner -c "select count(*) from pg_proc where proname='casa_atual'")"
  afirma "casa_atual() é security definer" "t" \
    "$(como_owner -c "select prosecdef from pg_proc where proname='casa_atual'")"
  afirma "casa_atual() com search_path fixo" "t" \
    "$(como_owner -c "select coalesce(array_to_string(proconfig, ',') like '%search_path=public, pg_temp%', false) from pg_proc where proname='casa_atual'")"
  afirma "casa_app executa casa_atual()" "t" \
    "$(como_owner -c "select has_function_privilege('casa_app','casa_atual()','EXECUTE')")"

  # ── casas: casa_app lê. A segunda policy é a de INSERT do casa_owner, que
  # existe só para o INSERT de dentro de cria_casa() passar pelo FORCE RLS
  # (0003) — casa_app continua sem INSERT, que é o ponto. As outras duas
  # (0027) deixam as funções do bônus lerem e mudarem a casa; o casa_app
  # continua só lendo.
  afirma "cinco policies em casas (a quinta só apaga casa vazia, 0028)" "5" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='casas'")"
  afirma "casa_app lê casas" "t" \
    "$(como_owner -c "select has_table_privilege('casa_app','casas','SELECT')")"
  afirma "casa_app não insere casas" "f" \
    "$(como_owner -c "select has_table_privilege('casa_app','casas','INSERT')")"

  # ── story 6: entrar numa casa não é UPDATE, é cria_casa(). O privilégio que
  # NÃO existe é a asserção mais importante daqui: com UPDATE em casa_id, a
  # policy "atualiza a si mesmo" viraria porta para entrar em casa alheia.
  afirma "casa_app NÃO escreve casa_id" "f" \
    "$(como_owner -c "select has_column_privilege('casa_app','moradores','casa_id','UPDATE')")"
  afirma "cria_casa() existe" "1" \
    "$(como_owner -c "select count(*) from pg_proc where proname='cria_casa'")"
  afirma "cria_casa() é security definer" "t" \
    "$(como_owner -c "select prosecdef from pg_proc where proname='cria_casa'")"
  afirma "cria_casa() com search_path fixo" "t" \
    "$(como_owner -c "select coalesce(array_to_string(proconfig, ',') like '%search_path=public, pg_temp%', false) from pg_proc where proname='cria_casa'")"
  afirma "cria_casa() não é executável por PUBLIC" "f" \
    "$(como_owner -c "select has_function_privilege('public','cria_casa(text,tipo_de_casa)','EXECUTE')")"
  afirma "casa_app executa cria_casa()" "t" \
    "$(como_owner -c "select has_function_privilege('casa_app','cria_casa(text,tipo_de_casa)','EXECUTE')")"

  # ── tarefas: dado da casa, escopado pelo mesmo casa_atual(). Quatro
  # policies: SELECT (0003) + INSERT/UPDATE/DELETE (0006, Épico 2).
  afirma "quatro policies em tarefas" "4" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='tarefas'")"
  afirma "casa_app lê, cria, edita e apaga tarefas" "t" \
    "$(como_owner -c "select has_table_privilege('casa_app','tarefas','SELECT') and has_table_privilege('casa_app','tarefas','INSERT') and has_table_privilege('casa_app','tarefas','UPDATE') and has_table_privilege('casa_app','tarefas','DELETE')")"
  afirma "casa_auth não alcança tarefas" "f" \
    "$(como_owner -c "select has_table_privilege('casa_auth','tarefas','SELECT')")"
  # ── 0006: as duas formas em que a linha NÃO pode existir são constraint, não
  # regra de handler — handler é onde seriam esquecidas no PATCH seguinte.
  afirma "tarefa aberta não tem responsável (CHECK)" "1" \
    "$(como_owner -c "select count(*) from pg_constraint where conname='tarefa_aberta_sem_responsavel'")"
  afirma "bônus só em rodízio (CHECK, ADR-0010)" "1" \
    "$(como_owner -c "select count(*) from pg_constraint where conname='bonus_so_em_rodizio'")"
  # As policies de escrita recusam responsável de outra casa — está no WITH CHECK.
  afirma "INSERT e UPDATE de tarefas checam o responsável contra moradores" "2" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='tarefas' and with_check ilike '%from moradores%'")"

  # ── 0007: conclusoes é append-only POR PRIVILÉGIO. SELECT e INSERT; a
  # ausência de UPDATE/DELETE é a asserção que segura o desenho — editar o
  # passado é o que faria os pontos virarem negociação.
  afirma "duas policies em conclusoes" "2" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='conclusoes'")"
  afirma "casa_app lê e registra conclusoes" "t" \
    "$(como_owner -c "select has_table_privilege('casa_app','conclusoes','SELECT') and has_table_privilege('casa_app','conclusoes','INSERT')")"
  afirma "casa_app NÃO edita nem apaga conclusoes" "f" \
    "$(como_owner -c "select has_table_privilege('casa_app','conclusoes','UPDATE') or has_table_privilege('casa_app','conclusoes','DELETE')")"
  afirma "casa_auth não alcança conclusoes" "f" \
    "$(como_owner -c "select has_table_privilege('casa_auth','conclusoes','SELECT')")"
  afirma "a policy de INSERT de conclusoes lê a identidade com nullif" "1" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='conclusoes' and with_check ilike '%nullif%'")"
  afirma "pontos positivos (CHECK)" "1" \
    "$(como_owner -c "select count(*) from pg_constraint where conname='pontos_positivos'")"

  # ── 0005: convites. Duas policies para casa_app (ler os da casa, criar para a
  # própria casa) e duas para casa_owner — estas últimas existem só porque o
  # FORCE RLS sujeita o definer de entra_na_casa() às policies da tabela.
  # 0008 acrescenta a quinta: cancelar (DELETE) o próprio convite não usado.
  afirma "cinco policies em convites" "5" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='convites'")"
  afirma "casa_app lê, cria e cancela convites" "t" \
    "$(como_owner -c "select has_table_privilege('casa_app','convites','SELECT') and has_table_privilege('casa_app','convites','INSERT') and has_table_privilege('casa_app','convites','DELETE')")"
  # A ausência é o ponto: sem UPDATE, marcar (ou desmarcar) um convite como
  # usado só acontece dentro de entra_na_casa().
  afirma "casa_app não consome convite direto" "f" \
    "$(como_owner -c "select has_table_privilege('casa_app','convites','UPDATE')")"
  # O DELETE de 0008 só alcança convite vivo de quem o emitiu — as três
  # cláusulas estão na policy, não no handler.
  afirma "cancelar exige ser quem emitiu e convite não usado" "t" \
    "$(como_owner -c "select qual ilike '%criado_por%nullif%' and qual ilike '%usado_em IS NULL%' from pg_policies where policyname='morador_cancela_o_proprio_convite'")"
  afirma "casa_auth não alcança convites" "f" \
    "$(como_owner -c "select has_table_privilege('casa_auth','convites','SELECT')")"

  # ── entra_na_casa(): a SEGUNDA porta para um morador passar a ter casa, com
  # as mesmas defesas de cria_casa() — e o mesmo privilégio ausente no casa_app.
  afirma "entra_na_casa() existe" "1" \
    "$(como_owner -c "select count(*) from pg_proc where proname='entra_na_casa'")"
  afirma "entra_na_casa() é security definer" "t" \
    "$(como_owner -c "select prosecdef from pg_proc where proname='entra_na_casa'")"
  afirma "entra_na_casa() com search_path fixo" "t" \
    "$(como_owner -c "select coalesce(array_to_string(proconfig, ',') like '%search_path=public, pg_temp%', false) from pg_proc where proname='entra_na_casa'")"
  afirma "entra_na_casa() não é executável por PUBLIC" "f" \
    "$(como_owner -c "select has_function_privilege('public','entra_na_casa(text)','EXECUTE')")"
  afirma "casa_app executa entra_na_casa()" "t" \
    "$(como_owner -c "select has_function_privilege('casa_app','entra_na_casa(text)','EXECUTE')")"
  # O lock que faz o convite ser de uso único quando duas pessoas chegam juntas.
  afirma "entra_na_casa() trava o convite antes de consumir" "t" \
    "$(como_owner -c "select prosrc like '%FROM convites%FOR UPDATE%' from pg_proc where proname='entra_na_casa'")"

  # ── sessoes e revoked_tokens: assunto do casa_auth (ADR-0013).
  # Cinco policies: a do casa_auth (0001), as duas do logout (0004) e as duas
  # de adulto desligando o aparelho da criança (0010).
  afirma "cinco policies em sessoes" "5" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='sessoes'")"
  afirma "casa_auth lê e escreve sessoes" "t" \
    "$(como_owner -c "select has_table_privilege('casa_auth','sessoes','SELECT') and has_table_privilege('casa_auth','sessoes','INSERT') and has_table_privilege('casa_auth','sessoes','UPDATE')")"
  # DELETE é do worker de limpeza (época futura concede, com o role do job).
  afirma "casa_auth não deleta sessoes" "f" \
    "$(como_owner -c "select has_table_privilege('casa_auth','sessoes','DELETE')")"
  # ── 0004: o logout dá a casa_app o raio mínimo em sessoes — e nada além.
  afirma "casa_app lê familia_id (acha a família pelo jti)" "t" \
    "$(como_owner -c "select has_column_privilege('casa_app','sessoes','familia_id','SELECT')")"
  afirma "casa_app escreve revogada_em (sair da conta)" "t" \
    "$(como_owner -c "select has_column_privilege('casa_app','sessoes','revogada_em','UPDATE')")"
  # O que NÃO existe é a asserção que segura o desenho: com UPDATE em
  # consumida_em, uma rota autenticada desfaria a rotação e revalidaria um
  # refresh já gasto; com SELECT em substituida_por, mapearia a cadeia inteira.
  afirma "casa_app NÃO desfaz a rotação" "f" \
    "$(como_owner -c "select has_column_privilege('casa_app','sessoes','consumida_em','UPDATE')")"
  afirma "casa_app NÃO lê a cadeia de sucessores" "f" \
    "$(como_owner -c "select has_column_privilege('casa_app','sessoes','substituida_por','SELECT')")"
  afirma "casa_app não insere nem deleta sessoes" "f" \
    "$(como_owner -c "select has_any_column_privilege('casa_app','sessoes','INSERT') or has_table_privilege('casa_app','sessoes','DELETE')")"
  afirma "uma policy em revoked_tokens" "1" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='revoked_tokens'")"
  afirma "casa_auth lê e insere revoked_tokens" "t" \
    "$(como_owner -c "select has_table_privilege('casa_auth','revoked_tokens','SELECT') and has_table_privilege('casa_auth','revoked_tokens','INSERT')")"
  afirma "casa_auth não atualiza revoked_tokens" "f" \
    "$(como_owner -c "select has_table_privilege('casa_auth','revoked_tokens','UPDATE')")"

  # ── 0009 (ADR-0019): criança é moradora com papel próprio.
  afirma "e-mail só falta para criança (CHECK)" "1" \
    "$(como_owner -c "select count(*) from pg_constraint where conname='email_so_falta_para_crianca'")"
  afirma "papel_atual() é security definer com search_path fixo" "t" \
    "$(como_owner -c "select prosecdef and coalesce(array_to_string(proconfig, ',') like '%search_path=public, pg_temp%', false) from pg_proc where proname='papel_atual'")"
  afirma "casa_app executa papel_atual()" "t" \
    "$(como_owner -c "select has_function_privilege('casa_app','papel_atual()','EXECUTE')")"
  afirma "casa_app lê o papel" "t" \
    "$(como_owner -c "select has_column_privilege('casa_app','moradores','papel','SELECT')")"
  afirma "casa_app NÃO escreve o papel" "f" \
    "$(como_owner -c "select has_column_privilege('casa_app','moradores','papel','UPDATE')")"
  # Criar, editar e apagar tarefa, convidar e concluir por si são de adulto: a
  # cláusula está em cada policy, não no handler.
  afirma "as escritas de tarefas pedem adulto" "3" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='tarefas' and cmd <> 'SELECT' and coalesce(with_check, qual) ilike '%papel_atual()%'")"
  afirma "convidar pede adulto" "t" \
    "$(como_owner -c "select with_check ilike '%papel_atual()%' from pg_policies where policyname='morador_convida_para_a_propria_casa'")"
  afirma "cria_crianca() é security definer com search_path fixo" "t" \
    "$(como_owner -c "select prosecdef and coalesce(array_to_string(proconfig, ',') like '%search_path=public, pg_temp%', false) from pg_proc where proname='cria_crianca'")"
  afirma "casa_app executa cria_crianca(), sem INSERT em moradores" "t" \
    "$(como_owner -c "select has_function_privilege('casa_app','cria_crianca(text,text,boolean)','EXECUTE') and not has_any_column_privilege('casa_app','moradores','INSERT')")"

  # ── 0010: pareamento. casa_app só insere, nunca lê o hash; quem consome é a
  # função do casa_auth.
  afirma "casa_app insere pareamento" "t" \
    "$(como_owner -c "select has_column_privilege('casa_app','pareamentos','codigo_hash','INSERT')")"
  afirma "casa_app NÃO lê nem consome pareamento" "f" \
    "$(como_owner -c "select has_any_column_privilege('casa_app','pareamentos','SELECT') or has_any_column_privilege('casa_app','pareamentos','UPDATE') or has_table_privilege('casa_app','pareamentos','DELETE')")"
  afirma "casa_app NÃO escolhe a validade do código" "f" \
    "$(como_owner -c "select has_column_privilege('casa_app','pareamentos','expira_em','INSERT')")"
  afirma "casa_auth não alcança pareamentos direto" "f" \
    "$(como_owner -c "select has_any_column_privilege('casa_auth','pareamentos','SELECT')")"
  afirma "casa_auth executa pareia_crianca()" "t" \
    "$(como_owner -c "select has_function_privilege('casa_auth','pareia_crianca(text)','EXECUTE')")"
  afirma "casa_app NÃO executa pareia_crianca()" "f" \
    "$(como_owner -c "select has_function_privilege('casa_app','pareia_crianca(text)','EXECUTE')")"
  afirma "pareia_crianca() trava o código antes de consumir" "t" \
    "$(como_owner -c "select prosrc like '%FROM pareamentos%FOR UPDATE%' from pg_proc where proname='pareia_crianca'")"

  # ── 0011: pedidos. Sem DELETE; a criança escreve o pedido e o adulto a decisão.
  afirma "três policies do casa_app em pedidos, e a leitura das funções (0031)" "3|1" \
    "$(como_owner -c "select count(*) filter (where 'casa_app' = any(roles)), count(*) filter (where 'casa_owner' = any(roles) and cmd = 'SELECT') from pg_policies where tablename='pedidos'")"
  afirma "casa_app NÃO apaga pedido" "f" \
    "$(como_owner -c "select has_table_privilege('casa_app','pedidos','DELETE')")"
  afirma "casa_app NÃO reescreve tarefa nem criança do pedido" "f" \
    "$(como_owner -c "select has_column_privilege('casa_app','pedidos','tarefa_id','UPDATE') or has_column_privilege('casa_app','pedidos','crianca_id','UPDATE')")"
  afirma "um pedido de conclusão por tarefa por dia (índice único)" "1" \
    "$(como_owner -c "select count(*) from pg_indexes where indexname='pedidos_uma_conclusao_por_dia'")"
  afirma "um pedido vira no máximo uma conclusão" "1" \
    "$(como_owner -c "select count(*) from pg_constraint where conname='conclusoes_pedido_id_unique'")"
  afirma "a conclusão de criança exige pedido aprovado por quem grava" "t" \
    "$(como_owner -c "select with_check ilike '%aprovado%' and with_check ilike '%decidido_por%' from pg_policies where policyname='morador_conclui_na_propria_casa'")"
  # ── 0012 (ADR-0020): recuperar senha. A tabela é credencial, do casa_auth; o
  # casa_app não a alcança. O auth troca a senha (uma coluna) e nada mais.
  afirma "uma policy em recuperacoes_senha (casa_auth)" "1" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='recuperacoes_senha'")"
  afirma "casa_app não alcança recuperacoes_senha" "f" \
    "$(como_owner -c "select has_any_column_privilege('casa_app','recuperacoes_senha','SELECT') or has_any_column_privilege('casa_app','recuperacoes_senha','INSERT') or has_any_column_privilege('casa_app','recuperacoes_senha','UPDATE')")"
  afirma "casa_auth NÃO escolhe a validade do código" "f" \
    "$(como_owner -c "select has_column_privilege('casa_auth','recuperacoes_senha','expira_em','INSERT') or has_column_privilege('casa_auth','recuperacoes_senha','expira_em','UPDATE')")"
  afirma "casa_auth NÃO apaga código" "f" \
    "$(como_owner -c "select has_table_privilege('casa_auth','recuperacoes_senha','DELETE')")"
  afirma "casa_auth troca hash_senha" "t" \
    "$(como_owner -c "select has_column_privilege('casa_auth','moradores','hash_senha','UPDATE')")"
  afirma "casa_auth NÃO troca e-mail nem casa" "f" \
    "$(como_owner -c "select has_column_privilege('casa_auth','moradores','email','UPDATE') or has_column_privilege('casa_auth','moradores','casa_id','UPDATE')")"
  # ── 0013 (ADR-0021): lista de compras. Sem autoria: nenhuma coluna aponta
  # para moradores, então não há item contado por pessoa (§2, regra 1).
  afirma "listas e itens não têm FK para moradores" "0" \
    "$(como_owner -c "select count(*) from pg_constraint where contype='f' and conrelid in ('listas_de_compra'::regclass,'itens_de_compra'::regclass) and confrelid='moradores'::regclass")"
  afirma "quatro policies em listas_de_compra" "4" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='listas_de_compra'")"
  afirma "quatro policies em itens_de_compra" "4" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='itens_de_compra'")"
  afirma "só adulto cria, edita e apaga lista" "3" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='listas_de_compra' and cmd in ('INSERT','UPDATE','DELETE') and coalesce(with_check,qual) ilike '%adulto%'")"
  afirma "só adulto marca e apaga item" "2" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='itens_de_compra' and cmd in ('UPDATE','DELETE') and qual ilike '%adulto%'")"
  afirma "item novo não nasce comprado" "t" \
    "$(como_owner -c "select with_check ilike '%comprado_em IS NULL%' from pg_policies where policyname='morador_adiciona_item'")"
  afirma "casa_app NÃO muda a casa nem a lista de um item" "f" \
    "$(como_owner -c "select has_column_privilege('casa_app','itens_de_compra','casa_id','UPDATE') or has_column_privilege('casa_app','itens_de_compra','lista_id','UPDATE') or has_column_privilege('casa_app','listas_de_compra','casa_id','UPDATE')")"
  afirma "casa_app NÃO escreve comprado_em ao criar o item" "f" \
    "$(como_owner -c "select has_column_privilege('casa_app','itens_de_compra','comprado_em','INSERT')")"
  afirma "um nome de lista por casa (índice único)" "1" \
    "$(como_owner -c "select count(*) from pg_indexes where indexname='listas_de_compra_nome_por_casa'")"
  # ── 0014 (ADR-0022): recompensas e trocas. Sem tabela de saldo; a recompensa
  # não tem autor nem se apaga; o saldo que cobre a troca é conferido no banco.
  afirma "recompensas não têm FK para moradores" "0" \
    "$(como_owner -c "select count(*) from pg_constraint where contype='f' and conrelid='recompensas'::regclass and confrelid='moradores'::regclass")"
  afirma "três policies em recompensas" "3" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='recompensas'")"
  afirma "só adulto cria e edita recompensa" "2" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='recompensas' and cmd in ('INSERT','UPDATE') and with_check ilike '%adulto%'")"
  afirma "casa_app NÃO apaga recompensa" "f" \
    "$(como_owner -c "select has_table_privilege('casa_app','recompensas','DELETE')")"
  afirma "casa_app NÃO reescreve custo nem recompensa de um pedido" "f" \
    "$(como_owner -c "select has_column_privilege('casa_app','pedidos','custo','UPDATE') or has_column_privilege('casa_app','pedidos','recompensa_id','UPDATE') or has_column_privilege('casa_app','pedidos','minutos','UPDATE')")"
  afirma "o banco confere o saldo da troca (trigger)" "1" \
    "$(como_owner -c "select count(*) from pg_trigger where tgname='saldo_cobre_a_troca' and tgrelid='pedidos'::regclass")"
  afirma "nenhuma tabela de saldo" "0" \
    "$(como_owner -c "select count(*) from pg_tables where schemaname='public' and tablename ilike '%saldo%'")"
  # ── 0015 (ADR-0023): LGPD da criança. O cadastro exige a declaração do
  # responsável e guarda quando; remover criança é uma função, e o casa_app
  # continua sem DELETE em moradores.
  afirma "uma só cria_crianca(), a de três parâmetros" "1" \
    "$(como_owner -c "select count(*) from pg_proc where proname='cria_crianca'")"
  afirma "cria_crianca() recusa sem a autorização do responsável" "t" \
    "$(como_owner -c "select prosrc like '%p_responsavel_autoriza IS NOT TRUE%' from pg_proc where proname='cria_crianca'")"
  afirma "a criança nova nasce com a data da autorização (policy)" "t" \
    "$(como_owner -c "select with_check ilike '%responsavel_autorizou_em IS NOT NULL%' from pg_policies where policyname='cria_crianca_insere_a_crianca'")"
  afirma "casa_app NÃO escreve a data da autorização" "f" \
    "$(como_owner -c "select has_column_privilege('casa_app','moradores','responsavel_autorizou_em','UPDATE')")"
  afirma "remove_crianca() é security definer com search_path fixo" "t" \
    "$(como_owner -c "select prosecdef and coalesce(array_to_string(proconfig, ',') like '%search_path=public, pg_temp%', false) from pg_proc where proname='remove_crianca'")"
  afirma "remove_crianca() não é executável por PUBLIC" "f" \
    "$(como_owner -c "select has_function_privilege('public','remove_crianca(uuid)','EXECUTE')")"
  afirma "casa_app executa remove_crianca(), sem DELETE em moradores" "t" \
    "$(como_owner -c "select has_function_privilege('casa_app','remove_crianca(uuid)','EXECUTE') and not has_table_privilege('casa_app','moradores','DELETE')")"
  afirma "as policies do casa_owner para remover só alcançam criança" "2" \
    "$(como_owner -c "select count(*) from pg_policies where policyname like 'remove_crianca_%' and qual ilike '%crianca%'")"
  # ── 0018 (ADR-0025): confirmar o e-mail. Mesma forma da recuperação: a tabela
  # é credencial, do casa_auth; o casa_app não a alcança. O auth marca
  # email_verificado_em (uma coluna) e nada mais.
  afirma "uma policy em verificacoes_email (casa_auth)" "1" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='verificacoes_email'")"
  afirma "casa_app não alcança verificacoes_email" "f" \
    "$(como_owner -c "select has_any_column_privilege('casa_app','verificacoes_email','SELECT') or has_any_column_privilege('casa_app','verificacoes_email','INSERT') or has_any_column_privilege('casa_app','verificacoes_email','UPDATE')")"
  afirma "casa_auth NÃO escolhe a validade do código de confirmação" "f" \
    "$(como_owner -c "select has_column_privilege('casa_auth','verificacoes_email','expira_em','INSERT') or has_column_privilege('casa_auth','verificacoes_email','expira_em','UPDATE')")"
  afirma "casa_auth NÃO apaga código de confirmação" "f" \
    "$(como_owner -c "select has_table_privilege('casa_auth','verificacoes_email','DELETE')")"
  afirma "casa_auth marca email_verificado_em" "t" \
    "$(como_owner -c "select has_column_privilege('casa_auth','moradores','email_verificado_em','UPDATE')")"
  afirma "casa_app NÃO marca email_verificado_em" "f" \
    "$(como_owner -c "select has_column_privilege('casa_app','moradores','email_verificado_em','UPDATE')")"
  # ── 0019 (ADR-0029): tempo opcional e remover sem apagar. Continua sem
  # DELETE; removida é inativa e sai do alcance da policy de UPDATE.
  afirma "recompensa pode não ter tempo" "f" \
    "$(como_owner -c "select attnotnull from pg_attribute where attrelid='recompensas'::regclass and attname='minutos'")"
  afirma "removida é sempre inativa (CHECK)" "1" \
    "$(como_owner -c "select count(*) from pg_constraint where conname='recompensa_removida_fica_inativa'")"
  afirma "removida não se edita (policy de UPDATE)" "t" \
    "$(como_owner -c "select qual ilike '%removida_em IS NULL%' from pg_policies where policyname='adulto_edita_recompensa'")"
  afirma "a criança não pede recompensa removida (policy)" "t" \
    "$(como_owner -c "select with_check ilike '%removida_em IS NULL%' from pg_policies where policyname='crianca_pede_por_si'")"
  afirma "casa_app marca removida_em e continua sem DELETE" "t" \
    "$(como_owner -c "select has_column_privilege('casa_app','recompensas','removida_em','UPDATE') and not has_table_privilege('casa_app','recompensas','DELETE')")"
  # ── 0020 (ADR-0030): obrigatória da criança, com dias e período. A forma é
  # CHECK; ser de criança é policy, nas duas de escrita.
  afirma "obrigatória tem os três CHECKs" "3" \
    "$(como_owner -c "select count(*) from pg_constraint where conname like 'obrigatoria\_%'")"
  afirma "obrigatória só de criança ao criar (policy)" "t" \
    "$(como_owner -c "select with_check ilike '%obrigatoria%crianca%' from pg_policies where policyname='morador_cria_tarefa_na_propria_casa'")"
  afirma "obrigatória só de criança ao editar (policy)" "t" \
    "$(como_owner -c "select with_check ilike '%obrigatoria%crianca%' from pg_policies where policyname='morador_edita_as_tarefas_da_casa'")"
  # ── 0029 (ADR-0041): os dias da semana são de qualquer tarefa que volta; o
  # período continua só da obrigatória.
  afirma "dias só em recorrente e período só na obrigatória (CHECKs)" "2" \
    "$(como_owner -c "select count(*) from pg_constraint where conname in ('dias_so_em_recorrente','periodo_so_em_obrigatoria')")"
  # ── 0021 (ADR-0031): ajustes de cada criança e as regras novas da troca.
  afirma "ajustes_da_crianca com RLS forçada" "t|t" \
    "$(como_owner -c "select relrowsecurity, relforcerowsecurity from pg_class where relname='ajustes_da_crianca'")"
  afirma "ajustes_da_crianca: três policies (ler, criar, editar)" "3" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='ajustes_da_crianca'")"
  afirma "casa_app não apaga ajustes (sem limite é nulo)" "f" \
    "$(como_owner -c "select has_table_privilege('casa_app','ajustes_da_crianca','DELETE')")"
  afirma "a troca confere o limite do dia e as obrigatórias" "t" \
    "$(como_owner -c "select prosrc ilike '%limite_do_dia%' and prosrc ilike '%obrigatorias_antes_da_troca%' from pg_proc where proname='confere_saldo_da_troca'")"
  # ── 0022 (ADR-0032): o saldo zera num dia fixo.
  afirma "dia de zerar combina com mês, semana ou nunca (CHECK)" "1" \
    "$(como_owner -c "select count(*) from pg_constraint where conname='zera_no_dia_combina'")"
  afirma "padrão: zera todo dia 1º" "'mes'::text|1" \
    "$(como_owner -c "select (select column_default from information_schema.columns where table_name='ajustes_da_crianca' and column_name='zera_em'), (select column_default from information_schema.columns where table_name='ajustes_da_crianca' and column_name='zera_no_dia')")"
  afirma "dia 31 em fevereiro zera no último dia" "2027-02-28|2027-01-31" \
    "$(como_owner -c "select proxima_virada('2027-02-10', 'mes', 31::smallint), inicio_do_periodo('2027-02-10', 'mes', 31::smallint)")"
  afirma "a troca confere o saldo do período" "t" \
    "$(como_owner -c "select prosrc ilike '%periodo_dos_pontos%' and prosrc ilike '%limite_do_dia%' from pg_proc where proname='confere_saldo_da_troca'")"

  # ── 0023 (ADR-0034): o tempo da troca, contado pelo relógio do banco.
  afirma "usos_da_troca com RLS forçada" "t|t" \
    "$(como_owner -c "select relrowsecurity, relforcerowsecurity from pg_class where relname='usos_da_troca'")"
  afirma "usos_da_troca: três policies (ler, começar, pausar)" "3" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='usos_da_troca'")"
  afirma "casa_app não escreve as horas do começo" "f|f" \
    "$(como_owner -c "select has_column_privilege('casa_app','usos_da_troca','inicio','INSERT'), has_column_privilege('casa_app','usos_da_troca','ate','UPDATE')")"
  afirma "casa_app não apaga pedaço usado" "f" \
    "$(como_owner -c "select has_table_privilege('casa_app','usos_da_troca','DELETE')")"
  afirma "começar e pausar passam pelos triggers" "2" \
    "$(como_owner -c "select count(*) from pg_trigger where tgrelid='usos_da_troca'::regclass and tgname in ('comeca_uso_da_troca','pausa_uso_da_troca')")"

  # ── 0024 (ADR-0035): curto e detesto, cada um só com a própria marca.
  afirma "preferencias: quatro policies do casa_app (ler, marcar, trocar, apagar)" "4" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='preferencias' and roles = '{casa_app}'")"
  afirma "uma marca por pessoa e tarefa" "1" \
    "$(como_owner -c "select count(*) from pg_indexes where indexname='preferencias_uma_por_tarefa'")"
  afirma "só curto ou detesto (CHECK)" "1" \
    "$(como_owner -c "select count(*) from pg_constraint where conname='valor_curto_ou_detesto'")"
  afirma "casa_app não troca de quem é a marca" "f|f" \
    "$(como_owner -c "select has_column_privilege('casa_app','preferencias','morador_id','UPDATE'), has_column_privilege('casa_app','preferencias','tarefa_id','UPDATE')")"

  # ── 0025 (ADR-0036): o bônus liga sozinho, e só um sim ou não sai da função.
  afirma "todos_os_adultos_detestam é SECURITY DEFINER e devolve boolean" "t|boolean" \
    "$(como_owner -c "select prosecdef, prorettype::regtype from pg_proc where proname='todos_os_adultos_detestam'")"
  afirma "e só o casa_app a executa" "t|f|f" \
    "$(como_owner -c "select has_function_privilege('casa_app','todos_os_adultos_detestam(uuid)','EXECUTE'), has_function_privilege('casa_auth','todos_os_adultos_detestam(uuid)','EXECUTE'), has_function_privilege('public','todos_os_adultos_detestam(uuid)','EXECUTE')")"
  afirma "as leituras da função são do casa_owner" "2" \
    "$(como_owner -c "select count(*) from pg_policies where policyname in ('funcoes_leem_as_preferencias','funcoes_leem_os_adultos') and roles = '{casa_owner}'")"

  # ── 0026 (ADR-0037): as duas chaves de quem vê as marcas nascem desligadas.
  afirma "chave do adulto e da criança, desligadas por padrão" "false|false" \
    "$(como_owner -c "select (select column_default from information_schema.columns where table_name='moradores' and column_name='mostra_preferencias'), (select column_default from information_schema.columns where table_name='ajustes_da_crianca' and column_name='adultos_veem_preferencias')")"
  afirma "casa_app muda a própria chave (UPDATE na coluna)" "t" \
    "$(como_owner -c "select has_column_privilege('casa_app','moradores','mostra_preferencias','UPDATE')")"
  afirma "a leitura de preferencias olha as duas chaves" "t" \
    "$(como_owner -c "select qual ilike '%mostra_preferencias%' and qual ilike '%adultos_veem_preferencias%' from pg_policies where policyname='le_a_propria_preferencia'")"
  afirma "o bônus automático conta só quem deixa ver" "t|t" \
    "$(como_owner -c "select prosrc ilike '%mostra_preferencias%', prosecdef from pg_proc where proname='todos_os_adultos_detestam'")"

  # ── 0027 (ADR-0038): o bônus é ajuste da casa e só muda com todos os adultos.
  afirma "bônus nasce ligado e valendo 2" "true|2" \
    "$(como_owner -c "select (select column_default from information_schema.columns where table_name='casas' and column_name='bonus_ativo'), (select column_default from information_schema.columns where table_name='casas' and column_name='bonus_pontos')")"
  afirma "casa_app não muda casas, nem o bônus" "f|f|f" \
    "$(como_owner -c "select has_column_privilege('casa_app','casas','bonus_ativo','UPDATE'), has_column_privilege('casa_app','casas','bonus_pontos','UPDATE'), has_column_privilege('casa_app','casas','nome','UPDATE')")"
  afirma "casa_app só lê o registro" "t|f|f|f" \
    "$(como_owner -c "select has_table_privilege('casa_app','mudancas_do_bonus','SELECT'), has_table_privilege('casa_app','mudancas_do_bonus','INSERT'), has_table_privilege('casa_app','mudancas_do_bonus','UPDATE'), has_table_privilege('casa_app','aprovacoes_do_bonus','INSERT')")"
  afirma "bônus de 1 a 5 (CHECKs)" "2" \
    "$(como_owner -c "select count(*) from pg_constraint where conname in ('bonus_de_1_a_5','mudanca_de_1_a_5')")"
  afirma "uma proposta pendente por casa" "1" \
    "$(como_owner -c "select count(*) from pg_indexes where indexname='uma_mudanca_pendente_por_casa'")"
  afirma "as quatro funções do bônus são SECURITY DEFINER" "4" \
    "$(como_owner -c "select count(*) from pg_proc where prosecdef and proname in ('confere_mudanca_do_bonus','propoe_mudanca_do_bonus','aprova_mudanca_do_bonus','recusa_mudanca_do_bonus')")"
  afirma "e só o casa_app propõe (nem auth, nem public)" "t|f|f" \
    "$(como_owner -c "select has_function_privilege('casa_app','propoe_mudanca_do_bonus(boolean,smallint)','EXECUTE'), has_function_privilege('casa_auth','propoe_mudanca_do_bonus(boolean,smallint)','EXECUTE'), has_function_privilege('public','propoe_mudanca_do_bonus(boolean,smallint)','EXECUTE')")"
  afirma "só adulto lê o registro (policy)" "t" \
    "$(como_owner -c "select qual ilike '%papel_atual()%adulto%' from pg_policies where policyname='adulto_le_as_mudancas_do_bonus'")"

  # ── 0028 (ADR-0040): excluir a conta do adulto, e a casa com o último adulto.
  afirma "exclui_conta é SECURITY DEFINER" "t" \
    "$(como_owner -c "select prosecdef from pg_proc where proname='exclui_conta'")"
  afirma "e só o casa_app exclui (nem auth, nem public)" "t|f|f" \
    "$(como_owner -c "select has_function_privilege('casa_app','exclui_conta()','EXECUTE'), has_function_privilege('casa_auth','exclui_conta()','EXECUTE'), has_function_privilege('public','exclui_conta()','EXECUTE')")"
  afirma "a função apaga só o próprio adulto (policy)" "t" \
    "$(como_owner -c "select qual ilike '%adulto%' and qual ilike '%app.current_user_id%' from pg_policies where policyname='exclui_conta_apaga_o_proprio'")"
  afirma "casa só sai vazia (policy)" "1" \
    "$(como_owner -c "select count(*) from pg_policies where policyname='exclui_conta_apaga_a_casa_vazia' and cmd='DELETE'")"
  afirma "casa_app continua sem DELETE em moradores e casas" "f|f" \
    "$(como_owner -c "select has_table_privilege('casa_app','moradores','DELETE'), has_table_privilege('casa_app','casas','DELETE')")"

  # ── 0030 (ADR-0042): a meta da casa, sem coluna de pessoa.
  afirma "metas_da_casa: RLS ENABLE + FORCE" "t|t" \
    "$(como_owner -c "select relrowsecurity, relforcerowsecurity from pg_class where relname='metas_da_casa'")"
  afirma "a meta não guarda morador nenhum" "atualizada_em,casa_id,pontos,recompensa" \
    "$(como_owner -c "select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_name='metas_da_casa'")"
  afirma "só adulto escreve a meta (policies)" "3" \
    "$(como_owner -c "select count(*) from pg_policies where tablename='metas_da_casa' and cmd <> 'SELECT' and coalesce(qual, with_check) ilike '%papel_atual()%adulto%'")"
  afirma "casa_app não muda a casa da meta" "t|f" \
    "$(como_owner -c "select has_column_privilege('casa_app','metas_da_casa','pontos','UPDATE'), has_column_privilege('casa_app','metas_da_casa','casa_id','UPDATE')")"

  # ── 0031 (ADR-0043): lembretes. Só o casa_auth olha os aparelhos de todos.
  afirma "aparelhos: RLS ENABLE + FORCE" "t|t" \
    "$(como_owner -c "select relrowsecurity, relforcerowsecurity from pg_class where relname='aparelhos'")"
  afirma "casa_app não escreve direto em aparelhos" "f|f" \
    "$(como_owner -c "select has_table_privilege('casa_app','aparelhos','INSERT'), has_table_privilege('casa_app','aparelhos','UPDATE')")"
  afirma "casa_auth não lê a tabela, só executa as funções" "f|3" \
    "$(como_owner -c "select has_table_privilege('casa_auth','aparelhos','SELECT'), (select count(*) from pg_proc where proname in ('reserva_lembretes_do_dia','reserva_avisos_de_pedido','esquece_aparelhos') and prosecdef and has_function_privilege('casa_auth', oid, 'EXECUTE') and not has_function_privilege('casa_app', oid, 'EXECUTE') and not has_function_privilege('public', oid, 'EXECUTE'))")"
  afirma "e só o casa_app guarda o próprio aparelho" "t|f|f" \
    "$(como_owner -c "select has_function_privilege('casa_app','guarda_aparelho(text,smallint,boolean)','EXECUTE'), has_function_privilege('casa_auth','guarda_aparelho(text,smallint,boolean)','EXECUTE'), has_function_privilege('public','guarda_aparelho(text,smallint,boolean)','EXECUTE')")"
}

echo "ADR-0005 — migration reversível (up → down → up)"

echo "up (1/2)"
aplica_up
estrutura

echo "down"
aplica_down
afirma "moradores não existe mais" "0" \
  "$(como_owner -c "select count(*) from pg_tables where schemaname='public' and tablename='moradores'")"
afirma "nenhuma policy órfã" "0" \
  "$(como_owner -c "select count(*) from pg_policies where tablename='moradores'")"

echo "up (2/2)"
aplica_up
estrutura

if ((falhas > 0)); then
  echo
  echo "$falhas asserção(ões) falharam — a migration não é reversível."
  exit 1
fi

echo
echo "up → down → up limpo. O down.sql não é decorativo."
