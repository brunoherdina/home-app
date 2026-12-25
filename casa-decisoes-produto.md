---
title: "Casa — Decisões de Arquitetura e Produto"
tipo: adr
projeto: Casa
status: ativo
data: 2026-08-28
tags:
  - casa
  - adr
  - decisoes
relacionados:
  - "[[casa-manifesto-projeto]]"
  - "[[casa-handoff-stack-expo]]"
  - "[[casa-roadmap-implementacao]]"
---

# Casa — Decisões

Registro das decisões que travam a arquitetura. Cada ADR tem **contexto → decisão → consequências**.
Skills `casa-*` referenciam este arquivo; se um ADR mudar, as skills afetadas mudam junto.

Índice:

| # | Decisão | Status |
|---|---|---|
| [0001](#adr-0001--postgres-auto-hospedado-em-container-vps-em-vez-de-supabase) | Postgres auto-hospedado em container (VPS) em vez de Supabase | ✅ Aceito |
| [0002](#adr-0002--rls-continua-sendo-a-camada-de-enforcement) | RLS continua sendo a camada de enforcement | ✅ Aceito |
| [0003](#adr-0003--auth-jwt-próprio-herdado-do-improvisa-ai) | Auth: JWT próprio, herdado do padrão do `improvisa-ai` | ✅ Aceito |
| [0004](#adr-0004--realtime-por-listennotify--websocket) | Realtime por LISTEN/NOTIFY + WebSocket | ✅ Aceito |
| [0005](#adr-0005--drizzle--drizzle-kit-para-schema-e-client-tipado) | Drizzle + drizzle-kit para schema e client tipado | ✅ Aceito |
| [0006](#adr-0006--estado-e-data-fetching-no-app) | Estado e data fetching no app | ✅ Aceito |
| [0007](#adr-0007--ota-instalado-no-bootstrap) | OTA instalado no bootstrap, publicação adiada | ✅ Aceito |
| [0008](#adr-0008--refresh-token-no-épico-1) | Refresh token antecipado para o Épico 1 | ✅ Aceito |
| [0009](#adr-0009--formulários-com-react-hook-form-e-zod) | Formulários com React Hook Form + zod | ✅ Aceito |
| [0010](#adr-0010--rodízio-com-bônus-de-pontos-para-tarefa-detestada) | Rodízio + bônus de pontos para tarefa detestada | ✅ Aceito |
| [0011](#adr-0011--pulso-semanal-só-de-humor) | Pulso semanal só de humor | ✅ Aceito |
| [0012](#adr-0012--identidade-é-o-morador-escopo-de-casa-por-função-sql) | Identidade é o morador; escopo de casa por função SQL | ✅ Aceito |
| [0013](#adr-0013--role-casa_auth-para-as-rotas-sem-identidade) | Role `casa_auth` para as rotas sem identidade | ✅ Aceito |
| [0014](#adr-0014--produção-na-vps-do-improvisa-ai-atrás-do-vps-edge) | Produção na VPS do `improvisa-ai`, atrás do `vps-edge`; backup só local | ✅ Aceito |
| [0015](#adr-0015--lista-de-compras-compartilhada-depois-do-épico-3) | Lista de compras compartilhada, depois do Épico 3; item não dá ponto | ✅ Aceito |
| [0016](#adr-0016--finanças-poupança-coletiva-e-contas-como-tarefa) | Finanças: poupança coletiva e contas como tarefa, sem divisão de despesas | ✅ Aceito |
| [0017](#adr-0017--distribuição-testflight-contas-da-prumoz-e-ota-de-teste) | Distribuição: TestFlight interno, contas de loja da Prumoz, OTA no canal `preview` | ✅ Aceito |
| [0018](#adr-0018--e-mail-transacional-pelo-resend-antes-do-beta) | E-mail transacional pelo Resend, antes do beta | ✅ Aceito |
| [0019](#adr-0019--criança-é-moradora-com-papel-e-o-que-ela-faz-espera-um-adulto) | Criança é moradora, com papel; o que ela faz espera um adulto | ✅ Aceito (fatia 1) |
| [0020](#adr-0020--recuperar-senha-com-código-por-e-mail-e-senha-mínima-de-8) | Recuperar senha com código por e-mail, e senha mínima de 8 | ✅ Aceito |
| [0021](#adr-0021--lista-de-compras-simples-antes-do-realtime-uma-lista-por-lugar) | Lista de compras simples antes do realtime, uma lista por lugar | ✅ Aceito |
| [0022](#adr-0022--recompensas-e-trocas-a-criança-troca-pontos-por-tempo-e-um-adulto-libera) | Recompensas e trocas: a criança troca pontos por tempo, e um adulto libera | ✅ Aceito |
| [0023](#adr-0023--lgpd-da-criança-autorização-do-responsável-no-cadastro-e-remover-criança) | LGPD da criança: autorização do responsável no cadastro e remover criança | ✅ Aceito |
| [0024](#adr-0024--convite-por-link-e-qr-app-link-no-android-agora-ios-preparado) | Convite por link e QR: App Link no Android agora, iOS preparado | ✅ Aceito |

---

## ADR-0001 — Postgres auto-hospedado em container (VPS) em vez de Supabase

**Data:** 2026-08-28 · **Status:** ✅ Aceito

### Contexto

O manifesto §3 e o handoff recomendavam **Supabase** como BaaS: Postgres + RLS + Auth + Realtime +
Edge Functions num pacote só. A justificativa era que a **RLS do Postgres** faz cumprir os invariantes
de anonimização do §2, e o resto vinha de brinde.

Decisão de Bruno: **não usar Supabase**. Rodar **Postgres em container**, com deploy em **VPS
própria**.

### Decisão

Stack de servidor passa a ser, tudo em Docker Compose na VPS:

| Peça | Escolha |
|---|---|
| Banco | **Postgres** em container (imagem oficial), volume persistente |
| API | **Fastify + TypeScript** em container |
| Realtime | `LISTEN/NOTIFY` → WebSocket no próprio Fastify (ver [ADR-0004](#adr-0004--realtime-por-listennotify--websocket)) |
| Jobs / cron | worker Node no mesmo deploy (notificações, agregação) |
| Reverse proxy / TLS | ~~**Caddy**~~ → nginx do `vps-edge` + certbot do host (ADR-0014, 2026-10-26) |
| Migrations + client tipado | **Drizzle + drizzle-kit** (ver [ADR-0005](#adr-0005--drizzle--drizzle-kit-para-schema-e-client-tipado)) |
| Storage de arquivo | **nenhum no v1** — avatar é apelido + cor, não upload |

### Consequência arquitetural principal: 2 camadas → 3 camadas

Sem PostgREST, **o app Expo não fala com o Postgres**. Entra uma camada de API no meio:

```
antes:  Expo  ──anon key──▶  PostgREST/Supabase  ──▶  Postgres (RLS decide)
agora:  Expo  ──Bearer JWT──▶  Fastify  ──pool pg──▶  Postgres (RLS decide)
```

Isso muda quem é responsável por quê — e cria o risco tratado no [ADR-0002](#adr-0002--rls-continua-sendo-a-camada-de-enforcement).

### Consequências

**Ganhos**
- Sem vendor lock-in; custo fixo previsível de VPS.
- Some a restrição "anon key é pública": o segredo agora vive só no servidor.
- SQL e Postgres puros — o que se aprende transfere.

**Custos assumidos**
- Toda a camada de API é código novo (não existia no plano).
- Auth, realtime, cron e storage deixam de ser "de brinde".
- **Operação vira responsabilidade sua**: backup testado, TLS, updates de imagem, monitoramento,
  restore. Backup sem restore testado não é backup.
- Sem precedente interno: o `rimaai` é offline/Vercel, o `improvisa-ai` é Python/FastAPI. A camada
  Fastify do Casa é desenho original.

### Alternativas descartadas

- **Self-host do Supabase** (o compose oficial): tecnicamente atende "Postgres em container na VPS" e
  preservaria a arquitetura de 2 camadas. Descartado por decisão explícita de não usar Supabase.
- **PostgREST + container de auth**: manteria RLS como guarda única e quase zero backend, mas
  espalha a lógica em funções SQL e multiplica peças de infra.

---

## ADR-0002 — RLS continua sendo a camada de enforcement

**Data:** 2026-08-28 · **Status:** ✅ Aceito · **Depende de:** ADR-0001

### Contexto

> [!danger] Este ADR existe para impedir uma regressão silenciosa
> Com uma API no meio, o caminho preguiçoso é conectar ao Postgres como owner/superuser e checar
> permissão em TypeScript. Aí a RLS vira decorativa e os invariantes §2 voltam a morar em código de
> aplicação — exatamente o que o handoff §7 reprova: *"se a query devolve o dado nominal e a tela
> esconde, está errado"*. Trocar `if` de UI por `if` de controller não é progresso.

### Decisão

A API é **transporte**, não autoridade. Concretamente:

1. O pool da API conecta com um role de aplicação **sem `BYPASSRLS`** e **sem ser owner** das tabelas.
   O owner das tabelas é um role de migration, usado só pelo drizzle-kit.
2. Toda requisição autenticada abre transação e injeta a identidade **antes** de qualquer query:

   ```sql
   BEGIN;
     SET LOCAL ROLE casa_app;
     SET LOCAL app.current_user_id = '<uuid do JWT>';
     -- queries do handler aqui
   COMMIT;
   ```

   `SET LOCAL` morre com a transação — não vaza identidade entre requisições do mesmo pool.
3. As policies leem `current_setting('app.current_user_id', true)::uuid` no lugar do `auth.uid()`
   que o Supabase daria.
4. O role de migration e qualquer credencial administrativa **nunca** são usados por handler de
   request.

### Critério de aceite (substitui o do handoff §7)

Para cada dado sensível (frustração, pulso, aspiração "pra mim"): autenticar como **outro membro da
casa**, chamar o endpoint real, e confirmar que o dado atribuível **não está no payload**. Além
disso, um teste que roda a query direto no banco com `SET ROLE casa_app` e prova que a RLS bloqueia
mesmo sem a API no caminho.

Se a proteção só existe no handler, está reprovado.

---

## ADR-0003 — Auth: JWT próprio, herdado do `improvisa-ai`

**Data:** 2026-08-28 · **Status:** ✅ Aceito · **Depende de:** ADR-0001

### Contexto

O Auth do Supabase (GoTrue) some com o ADR-0001. Decisão de Bruno: usar **o mesmo sistema de auth do
`improvisa-ai`** (repo vizinho).

> [!important] O que se herda é o padrão, não o código
> O auth do `improvisa-ai` é **Python/FastAPI** (`python-jose` + `passlib[bcrypt]`, ~600 linhas em
> `backend/app/core/auth.py` e `backend/app/routers/auth.py`). O Casa é Fastify/TypeScript. Reescreve-se
> o mesmo desenho em TS; nenhuma linha é copiada.

### Decisão

Replicar o desenho do `improvisa-ai`:

| Aspecto | Padrão herdado | Equivalente no Casa (Node/TS) |
|---|---|---|
| Token | JWT HS256, claim `sub` = user id, `jti` para revogação | `jose` |
| Expiração | 7 dias (acesso), 24 h (verificação de e-mail) | igual |
| Senha | bcrypt via `passlib` | `argon2` (padrão atual do OWASP) |
| Social | Google OAuth, fluxo `access_token` + verificação no `tokeninfo` | `expo-auth-session` no app |
| Verificação de e-mail | token JWT de 24 h enviado por e-mail | igual |
| Logout | blocklist de `jti` com TTL = vida restante | ver delta 2 abaixo |
| Extração do token | `Authorization: Bearer` **ou** cookie httpOnly | ver delta 1 abaixo |
| Tabelas | `users` (com `hashed_password` nullable p/ contas sociais, `google_sub` único) | igual |
| Rota | prefixo `/api/auth`, com `register`/`login`/`google`/`verify-email`/`me`/`logout` | igual |

### Deltas conscientes (o Casa é mobile, o `improvisa-ai` é web)

1. **Bearer-first, sem cookie.** O `improvisa-ai` é browser: cookie httpOnly com proxy BFF. O Casa é
   Expo — não há browser nem cookie confiável. O token vive em **`expo-secure-store`** e vai sempre
   como `Authorization: Bearer`. O caminho de cookie não é portado.
2. **Blocklist em Postgres, não em Redis.** O `improvisa-ai` usa Redis para os `jti` revogados. Um
   container a menos vale mais aqui: tabela `revoked_tokens(jti, expires_at)` + limpeza agendada pelo
   worker de cron. Se Redis entrar por outro motivo, migrar é trivial.
3. **Refresh token — a rever.** O padrão herdado é token único de 7 dias, sem refresh. Em web isso
   passa; num app instalado, significa **logout semanal**. Fica registrado como dívida conhecida:
   avaliar par access curto + refresh no SecureStore antes do beta (Épico 6).
4. **Sign in with Apple.** A App Store exige Apple como opção quando o app oferece outro login
   social no iOS. O `improvisa-ai` não precisa disso (é web). Entra no escopo do Épico 1.

### Consequência para o §2

Auth entrega o `sub` que alimenta o `SET LOCAL app.current_user_id` do [ADR-0002](#adr-0002--rls-continua-sendo-a-camada-de-enforcement).
Sem auth correto, não há RLS correta.

---

## ADR-0004 — Realtime por LISTEN/NOTIFY + WebSocket

**Data:** 2026-08-28 · **Status:** ✅ Aceito · **Depende de:** ADR-0001

### Contexto

O Supabase Realtime lia o WAL e empurrava mudanças por websocket. Alimentava o anel **Energia da
Casa** (Início) e a **meta coletiva** (aba Casa).

### Decisão

- Trigger no Postgres emite `NOTIFY casa_<casa_id>` quando o estado coletivo muda (tarefa concluída,
  meta avançou).
- Uma conexão dedicada da API fica em `LISTEN` e faz fan-out por **WebSocket** para os clientes
  daquela casa.
- **O payload é sempre agregado.** Nunca um stream de linhas da tabela. Isso não é otimização: é o
  invariante §2 — um stream cru vazaria atribuição que a RLS bloquearia na query.

### Consequências

- `NOTIFY` tem limite de 8 KB de payload e **não persiste**: cliente que reconecta precisa refazer o
  fetch do estado. O cliente trata o WS como *invalidação de cache*, não como fonte da verdade.
- Uma conexão `LISTEN` fica ocupada permanentemente — fora do pool de requests.
- Sem Realtime gerenciado, o fan-out é código nosso e precisa de teste.

---

## ADR-0005 — Drizzle + drizzle-kit para schema e client tipado

**Data:** 2026-08-28 · **Status:** ✅ Aceito · **Depende de:** ADR-0001

### Contexto

Somem o `supabase db push` (migrations) e o `supabase gen types` (client tipado). Precisa de
substituto para os dois.

### Decisão

**Drizzle ORM + drizzle-kit.** Schema em TypeScript, queries tipadas, e o `drizzle-kit generate`
produz arquivos `.sql` versionados e editáveis.

### Consequências

> [!warning] Ressalva que muda uma regra do projeto
> O drizzle-kit **não gera down-migration**. A DoD "migration reversível" deixa de ser automática e
> vira disciplina: o `down.sql` é escrito à mão ao lado do gerado, e o teste de migration aplica
> **up + down + up** no banco local. Não é a ferramenta que garante — é o checklist.

- Policies de RLS não são expressáveis no schema TS: vão como SQL na mesma migration da tabela. A
  regra "tabela sensível nasce com policy" continua valendo e é cobrada em review.
- `GRANT` para o role `casa_app` (ADR-0002) também é SQL manual na migration.

### Alternativa descartada

**node-pg-migrate + Kysely** daria `up`/`down` de verdade, casando melhor com a DoD atual — ao custo
de duas ferramentas. Reavaliar se a disciplina de `down` manual falhar na prática.

---

## ADR-0006 — Estado e data fetching no app

**Data:** 2026-08-28 · **Status:** ✅ Aceito

### Contexto

Perguntas abertas do handoff §11 (1 e 2). O `rimaai` não tem lib de estado nem faz rede — o
precedente interno é `useReducer` puro.

### Decisão

- **Data fetching: TanStack Query.** Quase todo estado do Casa é *server state*; Query entrega cache,
  retry e offline. O WebSocket do [ADR-0004](#adr-0004--realtime-por-listennotify--websocket) **invalida** queries, não mantém estado paralelo.
- **Estado global: nenhuma lib.** `useReducer` + Context para o pouco que é genuinamente local (passo
  do onboarding, filtro da aba Tarefas). Mantém o precedente do `rimaai`.

### Consequências

Uma fonte da verdade por dado. Zustand entraria como cache duplicado do servidor e é o caminho mais
comum para telas dessincronizadas.

---

## ADR-0007 — OTA instalado no bootstrap

**Data:** 2026-08-28 · **Status:** ✅ Aceito · **Emendado pelo** [ADR-0017](#adr-0017--distribuição-testflight-contas-da-prumoz-e-ota-de-teste) (OTA liberado antes, só no canal `preview`)

### Contexto

Pergunta técnica nº 2 do handoff §11, marcada *"barato agora, caro depois"*. `expo-updates` é módulo
nativo: adicioná-lo depois exige rebuild nativo e nova submissão às lojas — justamente quando você já
tem gente instalada e um bug pra corrigir.

### Decisão

Instalar `expo-updates` e configurar os canais no **Épico 0a**. **Não publicar nenhum update OTA** até
o Épico 6. A dependência existe pra estar lá quando for precisa, não pra ser usada agora.

### Consequências

- O primeiro dev build já nasce com runtime de update. Custo hoje ≈ zero.
- **OTA só entrega JavaScript.** Trocar módulo nativo, versão de SDK ou permissão continua exigindo
  build e submissão. Confundir os dois é como se descobre tarde que o rollback não existia.
- OTA não é atalho pra fugir de review: mudança de comportamento do app tem que passar pela loja. A
  política existe e o descumprimento custa a conta de publicação.

---

## ADR-0008 — Refresh token no Épico 1

**Data:** 2026-08-28 · **Status:** ✅ Aceito · **Emenda o** [ADR-0003](#adr-0003--auth-jwt-próprio-herdado-do-improvisa-ai) **(delta 3)**

### Contexto

O ADR-0003 herdou do `improvisa-ai` o token único de 7 dias sem refresh e deixou a revisão pro Épico 6.
Duas razões derrubam esse adiamento:

1. **Custo de retrofit.** Enquanto o auth é código novo, refresh é barato. Depois, mexe em storage do
   token, em todo cliente e na blocklist de `jti` — trabalho que só existe porque foi adiado.
2. **O sinal do beta.** O v1 é dogfooding com duas pessoas. Token de 7 dias significa **logout
   semanal**, que se apresenta como abandono e contamina a única medição que o beta produz.

### Decisão

O auth do Épico 1 nasce com par de tokens:

| Token | Vida | Onde vive |
|---|---|---|
| Access | ~15 min | memória do app, enviado como `Authorization: Bearer` |
| Refresh | longa (30–90 d) | `expo-secure-store`, usado só contra `/api/auth/refresh` |

- **Rotação a cada uso**: o refresh consumido é invalidado e um novo é emitido.
- **Detecção de reuso**: refresh já consumido chegando de novo = sinal de vazamento → revogar a
  família inteira de tokens daquela sessão e forçar login.
- A blocklist de `jti` do ADR-0003 (delta 2) passa a valer para refresh, não só para access.

### Consequências

- O Épico 1 cresce: rotação, reuso e revogação viram casos de teste, não detalhe de implementação.
- **A janela de um token vazado cai de 7 dias para ~15 minutos.** É o ganho principal, e ele é de
  segurança, não de conveniência.
- Logout de verdade passa a ser *revogar o refresh*, não descartar o access no cliente.

---

## ADR-0009 — Formulários com React Hook Form e zod

**Data:** 2026-08-28 · **Status:** ✅ Aceito

### Contexto

Pergunta técnica nº 3 do handoff §11. O Casa tem poucos formulários (login, criar casa, nova tarefa,
preferências), mas todos têm contraparte na API.

### Decisão

**React Hook Form** com resolver **zod**. Os schemas zod moram em **`packages/contracts`** e são
consumidos dos dois lados: validam o formulário no app e o payload no handler da API.

### Consequências

- Uma definição de regra, dois consumidores — a validação do app não diverge da validação da API,
  que é o defeito clássico de validar na mão em cada tela.
- `packages/contracts` precisa existir desde o Épico 1 (já está no layout do handoff §6).
- Uncontrolled por padrão: menos re-render por tecla em React Native.

> [!warning] Validação não é autorização
> zod valida **forma**, nunca **autoridade**. Um payload perfeitamente válido continua sujeito à RLS
> do [ADR-0002](#adr-0002--rls-continua-sendo-a-camada-de-enforcement). Schema aprovado não é permissão concedida.

---

## ADR-0010 — Rodízio com bônus de pontos para tarefa detestada

**Data:** 2026-08-28 · **Status:** ✅ Aceito

### Contexto

O manifesto §4 marcava *"modelo a confirmar"*: como compensar a tarefa que **todos** os moradores
detestam. Sem compensação, quem está da vez sente injustiça — o atrito exato que o produto existe pra
remover.

### Decisão

Modo **Rodízio** + **pontos-bônus** para quem está da vez numa tarefa marcada como universalmente
detestada (todos os moradores a marcaram como "detesto").

> [!danger] A guarda que torna isso legítimo
> Os pontos-bônus alimentam **"sua parte"** e a meta coletiva. Eles **nunca** aparecem em comparação
> entre moradores — nem tela, nem endpoint, nem query que ordene pessoas por pontos. Sem essa guarda,
> o bônus é um ranking entrando pela porta dos fundos, e viola o §2.1.

### Consequências

- **Sequência**: o Épico 2 implementa rodízio + bônus com a marcação **manual** na tarefa. O Épico 4
  liga a detecção automática, derivada das preferências ("detesto") capturadas lá.
- O bônus é atributo da **tarefa**, não da pessoa — o que preserva a ausência de atribuição.
- Cabe ao `casa-dominio-tarefas` calcular, e ao `casa-dominio-cooperacao` provar que nada disso vira
  pódio.

---

## ADR-0011 — Pulso semanal só de humor

**Data:** 2026-08-28 · **Status:** ✅ Aceito

### Contexto

Pergunta nº 1 do manifesto §9: o pulso semanal captura só humor, ou também *"alguém está
sobrecarregado?"*. Sobrecarga é literalmente a promessa do §1, o que torna a segunda opção tentadora.

### Decisão

**Só humor.** Uma pergunta, anônima, agregada em termômetro da casa.

A razão é de privacidade, não de escopo:

> [!danger] Anonimato numa casa de duas pessoas não existe
> Casal é o público principal e o seu caso de dogfooding. Numa casa de 2, qualquer resposta "anônima"
> é reidentificável no ato — se o termômetro mudou e não foi você, foi a outra pessoa. Prometer
> anonimato que o sistema não pode cumprir é **pior** do que não perguntar: quebra a confiança que o
> §2 existe pra construir.

### Consequências

- **Sobrecarga não fica invisível.** Ela sai do dado que já existe — peso das tarefas concluídas
  contra a distribuição esperada — sem criar coluna sensível nova. Evolução do Épico 4.
- **Regra derivada, válida para toda pergunta anônima futura**: agregado só é exibido acima de um
  piso mínimo de respostas. Numa casa que não atinge o piso, a pergunta simplesmente não é feita.
  Isso vale pro pulso e pros incômodos.
- O schema do Épico 1 nasce sem coluna de sobrecarga por pessoa.


---

## ADR-0012 — Identidade é o morador; escopo de casa por função SQL

**Data:** 2026-08-29 · **Status:** ✅ Aceito · **Depende de:** [ADR-0002](#adr-0002--rls-continua-sendo-a-camada-de-enforcement)

### Contexto

O Épico 1 não consegue escrever a primeira migration sem responder: **uma pessoa pode pertencer a mais
de uma casa?** A resposta define o que `app.current_user_id` significa e como *toda* policy do projeto
escopa. Decidir isso depois custa remigrar identidade em cada tabela.

### Decisão

**Uma casa por conta no v1.** `moradores` acumula credencial e pertencimento; a identidade injetada por
requisição é `morador.id`. Toda tabela escopada carrega `casa_id` **desde já**, e o predicado nunca é
escrito à mão duas vezes — sai de uma função:

```sql
create function casa_atual() returns uuid
  language sql stable security definer set search_path = public, pg_temp as $$
    select casa_id from moradores
     where id = nullif(current_setting('app.current_user_id', true), '')::uuid
  $$;

revoke execute on function casa_atual() from public;
grant execute on function casa_atual() to casa_app;

-- toda policy escopada por casa:
create policy "mesma_casa" on tarefas for select
  using (casa_id = casa_atual());
```

> [!warning] Por que `security definer` aqui, e por que isso não é um bypass
> A policy de `moradores` precisa deixar um morador **ver os outros da mesma casa** — é o "vê quem já
> entrou" da Fase 0. Se essa policy chamasse uma função `security invoker` que lê `moradores`, o
> Postgres entra em **recursão infinita**. `security definer` quebra o ciclo. O raio é estreito de
> propósito: a função lê **uma linha**, pela identidade já injetada, `search_path` fixo, `EXECUTE`
> revogado de `PUBLIC`. Ela não recebe parâmetro — não há o que injetar nela.

### Consequências

- **O caminho de volta é contido.** Se um dia `usuarios` e `moradores` se separarem, muda a função e a
  tabela — não as N policies que já estiverem escritas. É o que torna esta escolha reversível.
- **Uma pessoa que queira uma segunda casa precisa de outro e-mail.** Aceitável no beta de duas
  pessoas; **revisar antes de abrir para fora** — república e casa da família são o caso óbvio.
- `check-roles.sh` ganha uma asserção: `casa_atual()` não pode ser `EXECUTE` para `PUBLIC`.
- Toda policy escopada usa `casa_atual()`. Predicado de casa escrito inline em migration é desvio a
  ser pego em revisão.

---

## ADR-0013 — Role `casa_auth` para as rotas sem identidade

**Data:** 2026-08-29 · **Status:** ✅ Aceito · **Depende de:** [ADR-0002](#adr-0002--rls-continua-sendo-a-camada-de-enforcement) · **Emenda o** [ADR-0003](#adr-0003--auth-jwt-próprio-herdado-do-improvisa-ai)

### Contexto

`register`, `login` e `refresh` acontecem **antes** de existir identidade, e o plugin `withUser` exige
uma. Sem um caminho explícito, o atalho no primeiro dia do Épico 1 é o handler pegar o pool cru — que é
exatamente o furo que o ADR-0002 existe para impedir, e que `npm run guards` reprova.

### Decisão

Um **segundo role**, `casa_auth`, com **pool próprio** e credencial própria (`AUTH_DATABASE_URL`):

- `NOBYPASSRLS`, não é dono de nada, sem `CREATE` no schema — as mesmas restrições de `casa_app`.
- `GRANT` mínimo: as colunas de credencial de `moradores`, mais `sessoes` e `revoked_tokens`. Nada de
  tarefas, objetivos ou dado sensível.
- Plugin `semIdentidade(fn)` abre a transação com `SET LOCAL ROLE casa_auth`. A guarda de camada passa
  a exigir que **todo** handler use `withUser` **ou** `semIdentidade`.

Pool separado, e não `GRANT casa_auth TO casa_app`: se `casa_app` pudesse virar `casa_auth` por
`SET ROLE`, qualquer handler poderia escalar sozinho e o limite viraria convenção.

### Consequências

- Um segredo a mais no ambiente, e `afirmaContratoDeRls()` passa a rodar para os dois pools no boot.
- O raio de dano de um bug em `/api/auth` fica restrito a três tabelas.
- `check-roles.sh` ganha as mesmas asserções do `casa_app` aplicadas a `casa_auth`, mais uma: `casa_auth`
  **não** tem `SELECT` em tabela de dado sensível.


## ADR-0014 — Produção na VPS do `improvisa-ai`, atrás do `vps-edge`

**Data:** 2026-10-26 · **Status:** ✅ Aceito · **Fecha a** decisão em aberto nº 5 · **Depende do** [ADR-0001](#adr-0001--postgres-auto-hospedado-em-container-vps-em-vez-de-supabase)

### Contexto

O Épico 0b dependia de escolher provedor e backup. Medido em 2026-10-26: a API parada usa ~210 MiB em
container, o worker ~180 MiB e o Postgres ~55 MiB. Um núcleo atende ~700 req/s, e uma casa gera poucas
requisições por minuto. Produção inteira cabe em ~0,5 GB.

A VPS Hostinger que já roda o `improvisa-ai` e o site da Prumoz é uma KVM 4 (4 vCPU, 16 GB) com ~12 GB
livres. Ela já tem dono das portas 80/443: o repositório `vps-edge`, um nginx com certbot no host, onde
cada app é um container numa rede Docker. A Railway custaria US$ 6–10/mês pelo mesmo tamanho; a VPS já
está paga.

### Decisão

- **Provedor:** a VPS do `improvisa-ai` (`2.25.204.192`). Código em `/opt/casa`, do usuário `deploy`.
- **Entrada:** o nginx do `vps-edge`, não o Caddy que o roadmap previa. Um segundo proxy disputaria as
  portas 80/443 com o que já está lá. O Casa entra como os outros apps:
  - a API fica na rede externa `edge`, com o alias `casa-api`, sem porta publicada no host;
  - o site é `nginx/sites/prumoz-casa.conf` no `vps-edge`;
  - o certificado é emitido pelo certbot do host, por HTTP-01 com webroot.
- **Domínio:** `casa.prumoz.com.br`. O DNS da zona fica na Hostinger e não há Cloudflare na frente.
- **Compose:** o mesmo `infra/docker-compose.yml`, com `infra/docker-compose.prod.yml` por cima. O
  override:
  - zera as portas e o profile;
  - acrescenta o job `migrate` (o único container com a credencial de `casa_owner`);
  - limita a memória de todos os serviços, porque o vizinho tem um worker de áudio sem limite.
- **Deploy:** igual ao do `prumoz-site`.
  - O runner faz `git push` para `/opt/casa` e roda `infra/scripts/deploy-vps.sh`; a VPS não guarda
    credencial do GitHub.
  - O script roda a migration **sozinha antes** de trocar a API. O `depends_on` do compose não protege
    isso: o `up` recria a API antes de esperar a migration, e uma migration que falha deixa o app fora
    do ar (medido).
- **IP do cliente:** a API confia no `X-Forwarded-For` só quando a conexão vem de rede privada
  (`PROXY_CONFIAVEL=uniquelocal`), e o nginx sobrescreve o cabeçalho com o IP real.
  - Sem isso, todo celular chega com o IP do proxy. O rate limit de login vira então um balde só para
    o país inteiro.
- **Backup: `pg_dump` diário só na própria VPS**, em `/backups/casa`, com 14 dias de retenção. O restore
  é provado por `infra/scripts/restore-teste.sh`.

### Risco aceito: backup sem cópia fora da VPS

Decisão do Bruno em 2026-10-26, "por enquanto". **Se a VPS for perdida (disco, conta, erro de operação),
os dados de todas as casas são perdidos junto, sem volta.** O backup local cobre erro de aplicação e de
migration, não a perda da máquina.

Isso contradiz o DoD original do 0b ("destino offsite"), e o DoD foi ajustado às claras, não em silêncio.
**Rever antes de abrir o app para fora do círculo de teste.** O caminho barato já existe: o improvisa
copia o dump dele para um S3. Um bucket e um usuário IAM novos na mesma conta resolvem.

### Consequências

- Custo marginal zero. Em troca, o Casa divide máquina, kernel e janela de manutenção com dois projetos.
  Um incidente na VPS derruba os três.
- Mexer no `vps-edge` mexe na borda de todos os sites. Por isso:
  - o bloco 443 do Casa só é ativado depois que o certificado existe; `ssl_certificate` apontando para
    arquivo inexistente derruba o nginx inteiro;
  - o arquivo se chama `prumoz-casa.conf`, e não `casa.conf`, para não virar o servidor padrão da porta.
- O Caddy sai da skill `casa-infra-deploy` e do roadmap; quem faz TLS é o certbot do host.
- O e-mail de verificação continua sem transporte. O provedor de e-mail segue em aberto no 0b.

---

## ADR-0015 — Lista de compras compartilhada, depois do Épico 3

**Data:** 2026-10-28 · **Status:** ✅ Aceito · **Depende do** [ADR-0004](#adr-0004--realtime-por-listennotify--websocket) e do [ADR-0010](#adr-0010--rodízio-com-bônus-de-pontos-para-tarefa-detestada)

### Contexto

A lista de compras não estava em nenhum épico, e é o recurso mais usado do Cozi e do OurHome. Ela
tem uso semanal: numa semana sem tarefa pendente, é o motivo para alguém abrir o app. Isso pesa no
dogfooding e na retenção.

Ela não é uma das cinco features do diferencial (§1 do manifesto), então não testa a tese. Cada épico
que entra antes do 5 atrasa esse teste.

A lista depende de duas coisas que ainda não existem:
- **realtime**: duas pessoas no mercado ao mesmo tempo precisam ver a lista mudar ao vivo. Isso chega
  no Épico 3, pelo canal do ADR-0004;
- **offline**: mercado costuma ter sinal ruim. Isso só chega no Épico 6.

### Decisão

- Entra como **Épico 3b**, logo depois do Épico 3, em versão simples:
  - a lista é da casa;
  - qualquer morador adiciona item e marca como comprado;
  - a sincronização usa o canal realtime do Épico 3.
- **Item não dá ponto.** Ponto continua vindo só de tarefa.
  - A ida ao mercado é a tarefa "Fazer mercado", com peso, modo e rodízio como qualquer outra.
  - Terminar a lista oferece concluir essa tarefa.
- Nenhuma tela, endpoint ou query conta itens por pessoa (§2, regra 1).

### Alternativas descartadas

- **Antes do Épico 3:** sem realtime e sem offline, a lista falharia justo dentro do mercado. Além
  disso, adiaria o núcleo cooperativo.
- **Depois do beta:** o dogfooding ficaria sem motivo para abrir o app nas semanas sem tarefa.
- **Ponto por item comprado:** vira corrida para marcar o item antes do outro, a competição que o §2
  proíbe. Também incentiva quebrar uma compra em muitos itens.
- **Lista fora dos pontos:** a ida ao mercado sumiria de "sua parte" se ninguém criasse a tarefa à mão.

### Consequências

- Os Épicos 4 e 5 andam um épico curto para trás, e o teste da tese (Épico 5) junto com eles.
- Fica em aberto onde a lista mora, já que as 4 abas do §5 são fixas (decisão nº 11). Decidir com o
  Figma no começo do 3b.
- A guarda anti-ranking (`npm run guards`) ganha o caso "itens contados por pessoa" junto com a
  feature, não em review depois.
- Até o offline do Épico 6, a lista sem sinal não sincroniza. O app precisa mostrar isso, e não pode
  perder um item adicionado sem avisar.

---

## ADR-0016 — Finanças: poupança coletiva e contas como tarefa

**Data:** 2026-10-28 · **Status:** ✅ Aceito

### Contexto

O planejado em finanças era só a poupança em R$ da aba Objetivos (Épico 4), para aspirações "pra casa".

Dividir despesas (quem pagou o quê, quem deve quanto a quem, estilo Splitwise ou Flatastic) é dor real
em república. Mas essa feature:
- mostra saldo por pessoa e tem tom de cobrança, o oposto do "tom cooperativo, não cobrança" do §5;
- põe dado financeiro por pessoa sob RLS e LGPD;
- é quase outro produto, e um épico grande.

### Decisão

- Finanças no v1 é a **poupança coletiva** em Objetivos (Épico 4), como já previsto.
- **Contas fixas da casa são tarefa.** Aluguel, luz e internet viram "Pagar a luz", em rodízio, como
  qualquer outra tarefa.
  - A repetição mensal vem com as frequências do Épico 4.
  - O lembrete vem com o Épico 5.
  - Não há campo de valor, vencimento ou comprovante.
- **Divisão de despesas fica fora do v1.** Voltar a ela exige um ADR próprio que diga como saldo por
  pessoa convive com o §2.

### Consequências

- Nenhuma feature nova e nenhum dado financeiro por pessoa no banco.
- O Casa não registra valor nem quem pagou. Uma república que racha conta continua usando outro app
  para isso.
- Até o Épico 4, "Pagar a luz" já pode existir, mas aparece sempre na lista, sem um "vence este mês".
  Sem frequência, concluir é só um evento (decisão de escopo 1 do Épico 2).

---

## ADR-0017 — Distribuição: TestFlight, contas da Prumoz e OTA de teste

**Data:** 2026-10-28 · **Status:** ✅ Aceito · **Emenda o** [ADR-0007](#adr-0007--ota-instalado-no-bootstrap) · Antecipa parte do Épico 6

### Contexto

No dogfooding, o Bruno usa Android (APK do perfil `preview`) e a esposa usa iPhone. O app fala com
produção desde `b5b0c25`.

Sem Mac, o EAS compila e assina o build iOS na nuvem. Mas o iPhone só instala o que a Apple assina,
e isso exige o Apple Developer Program (US$ 99/ano).

Quatro caminhos foram avaliados:
- **TestFlight** — escolhido;
- **ad hoc** — descartado (ver a decisão);
- **Expo Go** — não serve para o uso diário dela:
  - o app só abre com o PC do Bruno servindo o código;
  - o SDK 57 sai do Expo Go da App Store semanas depois do SDK 58, lançado em 2026-10-15;
- **adiar o iOS** — deixaria o loop de dois moradores sem uso real.

Hoje cada correção pede um build novo, com fila de ~40 min no plano gratuito do EAS. No iOS, soma-se o
processamento da Apple. O ADR-0007 instalou o OTA mas proibiu publicar antes do Épico 6.

### Decisão

- **O iPhone da esposa recebe o app pelo TestFlight, em teste interno.**
  - Ela entra como usuária do App Store Connect.
  - O teste interno não passa por revisão da Apple e fica disponível assim que o build é processado.
  - É o mesmo caminho da loja (`eas build` → `eas submit` → App Store Connect), ensaiado antes do
    lançamento.
  - O ad hoc foi descartado por dois motivos: é uma assinatura separada, abandonada no lançamento, e
    pede Modo Desenvolvedor no iPhone dela.
- **As contas das duas lojas ficam em nome da Prumoz, como organização** (CNPJ de LTDA ou SLU):
  - Apple: US$ 99/ano;
  - Google Play: US$ 25, uma vez.
  - Conta de pessoa física foi descartada por dois motivos:
    - a loja mostraria o nome do Bruno como vendedor;
    - no Play, conta pessoal nova precisa de um teste fechado com 12 testadores por 14 dias antes de
      publicar. Conta de organização é isenta.
- **O identificador do app passa de `com.brunoherdina.casa` para `com.prumoz.casa`**, no iOS e no
  Android, antes do primeiro envio a qualquer loja.
  - Depois desse envio, o identificador não muda mais. No Play, ele aparece no link do app (`?id=`).
  - Custo hoje: o APK atual vira outro app. Instala o novo, apaga o velho e faz login de novo; os dados
    estão no servidor. As credenciais do EAS são geradas de novo.
- **O OTA é liberado antes do Épico 6, só no canal `preview`**, o dos aparelhos de teste. O canal
  `production` continua sem update até o Épico 6, como o ADR-0007 decidiu.
  - O build do TestFlight sai de um perfil próprio: assinado para a loja, mas no canal `preview`.
    Ele estende `production` e troca só o canal.
  - O perfil `production` fica reservado para o build do lançamento.
  - O caminho até a loja é o mesmo; os dois builds diferem só no canal.

### Riscos

- **Não está confirmado que a Apple aceita uma SLU como organização.**
  - A Apple manda "sole proprietor/single person business" entrar como pessoa física.
  - Uma LTDA com mais de um sócio é organização sem dúvida. Uma SLU, com um sócio só, é o caso ambíguo.
  - Se a Apple recusar, a saída é a conta individual, com o nome do Bruno como vendedor. O Play pode
    seguir como organização.
- **A loja mostra a razão social, não o nome fantasia.** A Apple não aceita nome fantasia. Se a razão
  social não contiver "Prumoz", não é "Prumoz" que aparece.
- **O TestFlight dela espera a verificação da empresa.** A ordem é:
  1. pedir o D-U-N-S (gratuito, leva de dias a semanas);
  2. fazer a adesão da organização na Apple;
  3. criar o app no App Store Connect;
  4. adicionar a esposa como usuária;
  5. publicar o primeiro build.

### Consequências

- O D-U-N-S é um só e serve às duas lojas. Basta pedir uma vez.
- Antes do primeiro OTA, os dois aparelhos precisam de um build novo. O `app.json` tem
  `updates.enabled: false`, então nem o APK atual nem um build iOS feito assim recebem update.
- O `runtimeVersion` segue a política `appVersion`:
  - um update só chega no build da mesma versão;
  - uma mudança nativa (módulo, SDK, permissão) exige subir a versão e fazer build novo nas duas
    plataformas, como o ADR-0007 já avisava.
- Um bundle quebrado publicado no `preview` chega nos dois celulares de uma vez. Com dois usuários, o
  preço é aceito. Abrir o app para mais testadores pede revisitar isto.
- Build do TestFlight expira em 90 dias. Com desenvolvimento ativo, isso não pesa.
- O que a revisão da App Store exige e o teste interno não vira checklist do Épico 6:
  - excluir a conta pelo próprio app (diretriz 5.1.1(v)), ligado à decisão nº 10;
  - URL da política de privacidade e questionário de privacidade no App Store Connect;
  - Sign in with Apple, se o app oferecer login com Google (já previsto no Épico 6);
  - `ITSAppUsesNonExemptEncryption: false` no `app.json`. O app só usa HTTPS, e com isso a declaração
    de criptografia não volta a cada build.

---

## ADR-0018 — E-mail transacional pelo Resend, antes do beta

**Data:** 2026-10-28 · **Status:** ✅ Aceito (recuperação no ADR-0020, verificação no [ADR-0025](#adr-0025--confirmar-o-e-mail-com-código-de-6-números-sem-trancar-ninguém)) · **Completa o** [ADR-0003](#adr-0003--auth-jwt-próprio-herdado-do-improvisa-ai) (verificação de e-mail) · Resolve o "provedor de e-mail" do Épico 0b

### Contexto

A API não envia e-mail nenhum. Em 2026-10-28 também ficou claro que o token de verificação de 24 h
do ADR-0003 não existe. O roadmap dizia que ele foi gerado no Épico 1, mas a rota `verify-email` ficou
de fora junto com o transporte. Também não existe "esqueci a senha".

Para os dois moradores do dogfooding isso não trava nada: uma senha esquecida se resolve à mão na VPS.
Para qualquer pessoa de fora, é obrigatório.

O `improvisa-ai` já envia e-mail pelo Resend (`backend/app/services/email_service.py`). O plano
gratuito tem cerca de 3 mil e-mails por mês.

### Decisão

- **Provedor:** Resend, o mesmo do `improvisa-ai`.
- **Quando:** depois do Épico 3 e antes do beta, como item B6 da fila de execução. É requisito para
  abrir o app fora do círculo de teste.
- **Escopo:** o token de verificação de 24 h do ADR-0003, junto com o envio, e a recuperação de senha.
  Os dois entram na mesma tarefa.
- O remetente usa o domínio da Prumoz. O endereço exato e os registros SPF e DKIM no DNS da Hostinger
  são definidos na tarefa.

### Alternativas descartadas

- **Resend logo depois do CI:** fecharia o 0b mais cedo, mas empurraria o Épico 3 por algo que dois
  usuários conhecidos não precisam.
- **SMTP da Hostinger:** hospedagem tem limite de envio e entrega pior, e a senha de uma caixa de
  e-mail viraria segredo da API.
- **Amazon SES:** precisa pedir saída do sandbox e configurar IAM e domínio, para um volume que hoje é
  quase zero.

### Consequências

- Até o B6 não existe recuperação de senha. Uma senha esquecida de um dos dois se resolve à mão: gerar
  o hash argon2 e atualizar no banco de produção.
- O Resend passa a tratar o e-mail dos moradores. Ele entra na política de privacidade como operador
  de dados (decisão nº 10).
- Entra um segredo novo na VPS (`RESEND_API_KEY`). Ele é gerado no painel do Resend e gravado direto
  no `infra/.env` da VPS, nunca por chat.

---

## ADR-0019 — Criança é moradora, com papel, e o que ela faz espera um adulto

**Data:** 2026-12-16 · **Status:** ✅ Aceito (fatia 1 implementada) · **Ajusta o** [ADR-0010](#adr-0010--rodízio-com-bônus-de-pontos-para-tarefa-detestada) (rodízio) e o [ADR-0012](#adr-0012--identidade-é-o-morador-escopo-de-casa-por-função-sql) (identidade) · Plano: Claude Doc "Casa: tarefas da criança com estrelas e trocas"

### Contexto

O Bruno quer que criança use o app: ter tarefas, ganhar pontos e trocar pontos por recompensas que um
adulto libera. Nas palavras dele, a criança "pode ser um morador da casa", com tarefas e participação
nas outras partes, e não uma conta de convidado. O que a diferencia é a parte das pontuações e a
confirmação do adulto nas ações dela.

Até aqui todo morador tinha e-mail e senha, e qualquer morador podia criar tarefa, convidar e
concluir.

### Decisão

- **Papel no morador.** `moradores.papel` é `adulto` ou `crianca` (default `adulto`). Criança não tem
  e-mail nem senha: um CHECK exige e-mail de todo adulto. `papel_atual()` lê o papel da identidade da
  transação, como `casa_atual()` lê a casa.
- **Quem cadastra é um adulto.** `cria_crianca()` (SECURITY DEFINER) cria a criança na casa de quem
  chama, com `criado_por`. Só adulto com casa chama (SQLSTATE `C0004`).
- **Entrada por código do adulto.** O adulto gera um código de seis caracteres que vale 15 minutos e
  uma vez só (`pareamentos`, só o hash). O aparelho da criança troca o código por um par de tokens em
  `POST /auth/pareamento`, pelo `casa_auth` e por `pareia_crianca()` (`C0005` para código inválido).
  O adulto pode desligar os aparelhos da criança (revoga as sessões dela).
- **Só adulto** cria, edita e apaga tarefa, convida e grava conclusão direto. As policies de `tarefas`,
  `convites` e `conclusoes` ganham `papel_atual() = 'adulto'`.
- **Pedido e confirmação.** O "Fiz" da criança vira um `pedido` pendente. Qualquer adulto da casa
  confirma ou recusa; confirmar grava UMA conclusão com os pontos na parte da criança
  (`conclusoes.pedido_id`, único). Um pedido por tarefa por criança por dia; recusado libera pedir de
  novo. A criança pede tarefa Aberta e o Fixo dela, nunca a vez de outra pessoa.
- **Rodízio só de adultos.** A fila do rodízio pula criança, e a policy de `tarefas` recusa criança como
  responsável no modo rodízio. Criança fica com tarefa Fixa e pega Aberta.
- **O banco é a lei, como no ADR-0002.** Cada regra acima é policy ou função no Postgres; o serviço só
  repete a pergunta para devolver o erro certo (`SO_ADULTO`, `CRIANCA_FORA_DO_RODIZIO`).

### Alternativas descartadas

- **Função definer para gerar o código de pareamento.** Ela precisaria ler `moradores` como owner, e a
  policy de owner em `moradores` com `casa_atual()` entra em recursão (`casa_atual()` lê `moradores`).
  Ficou um `GRANT INSERT` por coluna para o `casa_app` em `pareamentos`, sem SELECT, com a policy de
  INSERT conferindo casa, papel e que o alvo é criança da casa.
- **Criança com e-mail e senha de um adulto.** Misturaria duas identidades numa conta e quebraria a
  "sua parte" de cada um.
- **Conta de convidado.** O Bruno descartou: criança é moradora.

### Consequências

- **Fatia 1 (esta):** papel, cadastro, pareamento, pedidos e confirmação, rodízio só de adultos e as
  telas (entrada da criança, "Adicionar criança", "Ligar aparelho", "Para confirmar", aba Tarefas da
  criança sem edição).
- **Fatia 2:** recompensas e trocas. O adulto vê o saldo de UMA criança por vez, nunca uma lista de
  crianças com números lado a lado. É a única exceção ao "sem número ao lado de morador" do ADR-0010,
  e ela entra com a guarda que a mantém assim.
- **Fatia 3:** acabamento da tela da criança, guardas novas, testes de concorrência e revisão de LGPD
  para dado de criança.
- Desligar os aparelhos revoga as sessões, mas um access token já emitido vale até expirar sozinho
  (ADR-0008). É o mesmo comportamento do logout de adulto.
- Apagar o adulto que cadastrou a criança não apaga a criança: `criado_por` vira NULL.

---

## ADR-0020 — Recuperar senha com código por e-mail, e senha mínima de 8

**Data:** 2026-12-16 · **Status:** ✅ Aceito (recuperação implementada; a verificação de e-mail entrou no [ADR-0025](#adr-0025--confirmar-o-e-mail-com-código-de-6-números-sem-trancar-ninguém)) · **Parte do** [ADR-0018](#adr-0018--e-mail-transacional-pelo-resend-antes-do-beta) · **Ajusta o** [ADR-0003](#adr-0003--auth-jwt-próprio-herdado-do-improvisa-ai) (mínimo da senha)

### Contexto

O Bruno pediu quatro melhorias na senha: recuperar senha, campo de confirmar senha no cadastro, botão
para mostrar a senha digitada e baixar o mínimo de 12 para 8 caracteres. Recuperar senha depende de
e-mail, que o ADR-0018 já escolheu (Resend).

### Decisão

- **Código de 6 números, não link.** O app ainda não abre links (deep link é a história 13b). O e-mail
  leva um código que a pessoa digita na tela "Nova senha".
- **Regras do código:** só o hash (sha256) fica no banco (`recuperacoes_senha`); vale 15 minutos
  (default no banco); uma vez só; 5 palpites errados matam o código (o incremento é commitado, mesmo
  quando a rota recusa); pedir de novo invalida o anterior; no máximo um código novo por minuto por
  conta.
- **Sem enumeração:** `POST /auth/senha/esqueci` responde 202 vazio para qualquer e-mail. O envio
  acontece depois do commit, sem segurar a resposta.
- **Trocar a senha derruba as sessões da conta** e devolve um par novo: a pessoa sai da tela logada.
- **`casa_auth` cresce de forma fechada:** lê `recuperacoes_senha`, insere só `morador_id` e
  `codigo_hash`, atualiza só `usado_em` e `tentativas`, e ganha `UPDATE (hash_senha)` em `moradores`.
  `infra/scripts/check-roles.sh` e `check-migration.sh` conferem isso.
- **Sem chave do Resend, nada é enviado.** Em produção a API registra um erro sem o código; em dev o
  código aparece no log, para testar sem e-mail. O segredo é `RESEND_API_KEY`, com `EMAIL_REMETENTE`.
- **Senha mínima de 8** (era 12), máximo 128, decisão do Bruno em 2026-12-16. 8 é o piso do NIST SP
  800-63B. O login não muda: ele aceita qualquer senha não vazia, então contas antigas seguem
  entrando. Cadastro e recuperação pedem a senha duas vezes; a confirmação só existe na tela.

### Alternativas descartadas

- **Link mágico no e-mail:** precisa de deep link, que ainda não existe.
- **Responder 404 para e-mail sem conta:** diria a qualquer pessoa quem usa o app.

### Consequências

- Antes do primeiro e-mail de verdade: criar a chave no painel do Resend, verificar o domínio da
  Prumoz (SPF e DKIM no DNS da Hostinger) e gravar `RESEND_API_KEY` e `EMAIL_REMETENTE` direto no
  `infra/.env` da VPS, nunca por chat.
- A verificação de e-mail do ADR-0003 entrou em 2026-12-17 no ADR-0025, reaproveitando o `Correio`
  (`apps/api/src/email/correio.ts`).

---

## ADR-0021 — Lista de compras simples antes do realtime, uma lista por lugar

**Data:** 2026-12-16 · **Status:** ✅ Aceito · **Antecipa e ajusta o** [ADR-0015](#adr-0015--lista-de-compras-compartilhada-depois-do-épico-3) · **Fecha a decisão em aberto nº 11**

### Contexto

O Bruno pediu em 2026-12-16 uma lista de compras que a casa vai enchendo ao longo da semana, para o
mercado, e que também serve para compra do dia a dia, como o pão da manhã na padaria. O ADR-0015
deixava a lista para depois do realtime do Épico 3, com uma lista só por casa. Perguntado, ele escolheu
a versão simples agora: sem sincronização ao vivo e com uma lista por lugar.

### Decisão

- **Entra agora, antes do Épico 3.** O ADR-0015 continua valendo no resto (item não dá ponto, nada
  conta item por pessoa). O que muda é a ordem e a forma.
- **Sem realtime.** A tela busca de novo ao abrir, ao voltar para ela, ao puxar para baixo e a cada
  15 segundos enquanto uma lista está aberta. Duas pessoas no mercado veem a mudança da outra com até
  uns 15 segundos de atraso. Quando o canal do Épico 3 chegar, ele troca o intervalo; a API não muda.
- **Uma lista por lugar.** A casa cria quantas listas quiser, cada uma com um nome livre de até 30
  letras ("Mercado", "Padaria", "Farmácia"). Lista vazia mostra esses três como atalho.
- **Item é nome e, se quiser, quantidade em texto livre** ("2 kg", "1 pacote"). Marcar como comprado
  guarda a hora; tocar de novo devolve o item para a lista, que é o caso do pão de todo dia. "Limpar
  comprados" apaga os itens marcados.
- **Lista pode apontar para uma tarefa** da casa (por exemplo "Compras da semana"). Quando não sobra
  nada a comprar numa lista ligada, a tela oferece concluir essa tarefa, pelo caminho de sempre (adulto
  conclui, criança pede). O ponto continua vindo só da tarefa. Apagar a tarefa desfaz a ligação, não a
  lista.
- **Sem autoria.** Nem lista nem item guardam quem criou, quem adicionou ou quem comprou. Não há coluna
  de morador nessas tabelas, então não existe consulta que conte item por pessoa (§2, regra 1). A
  guarda `compras-sem-autoria` em `npm run guards` e o `check-migration.sh` seguram isso.
- **Criança (ADR-0019):** vê as listas e adiciona item, porque "acabou o leite" é justamente o que
  uma criança percebe. Marcar como comprado, apagar item, limpar comprados e criar, renomear ou apagar
  lista é de adulto. Quem faz a compra é adulto; a policy do banco recusa o resto (`papel_atual()`).
- **Onde mora (fecha a decisão nº 11, provisório até o Figma):** não vira aba. Fica um atalho no topo
  da aba Tarefas, "Compras", com quantos itens faltam, que abre as listas. O §5 segue com 4 abas.
- **Sem sinal, nada some calado.** Se adicionar falhar, o texto fica no campo e a tela avisa.

### Alternativas descartadas

- **Esperar o Épico 3:** o Bruno precisa da lista agora, e a busca a cada 15 segundos cobre o caso
  comum (uma pessoa compra, a outra anota em casa).
- **Uma lista só, com o lugar como etiqueta no item:** a ida à padaria e a ida ao mercado são idas
  diferentes, com "terminei" diferente. Lista por lugar deixa isso direto.
- **Guardar quem adicionou ou comprou:** ajudaria pouco e abriria a porta para contar item por pessoa.
- **Criança marcando comprado:** ela não faz a compra, e marcar errado esconde um item que faltava.
- **Uma aba nova:** quebra as 4 abas do §5 antes do Figma decidir.

### Consequências

- Duas tabelas novas, `listas_de_compra` e `itens_de_compra`, com RLS por casa (migration 0013).
- A lista sem sinal continua sem sincronizar até o offline do Épico 6. O app avisa quando falha.
- O Épico 3b do roadmap passa a ser "trocar o intervalo pelo realtime", não a lista inteira.
- O lugar no app é provisório: se o Figma do Épico 3 puser a lista em outro canto, muda só a navegação.

## ADR-0022 — Recompensas e trocas: a criança troca pontos por tempo, e um adulto libera

**Data:** 2026-12-16 · **Status:** ✅ Aceito · **Fatia C2 do** [ADR-0019](#adr-0019--criança-é-moradora-com-papel-e-o-que-ela-faz-espera-um-adulto) · **Usa a exceção prevista no ADR-0019 ao** [ADR-0010](#adr-0010--rodízio-com-bônus-de-pontos-para-tarefa-detestada)

### Contexto

A criança ganha pontos pelas tarefas que um adulto confirma (ADR-0019), mas até aqui os pontos não
compravam nada. O Bruno pediu em 2026-12-16 a fatia 2: recompensas, trocas e o saldo da criança.

### Decisão

- **Recompensa é tempo numa atividade com um preço em pontos** ("30 min de videogame, 10 pontos").
  Um adulto cria, edita e desativa; não há apagar, porque uma troca antiga aponta para ela. A criança
  vê só as ativas.
- **A troca é um pedido** do mesmo tipo dos de concluir tarefa (`pedidos`, tipo `trocar_recompensa`):
  a criança pede, aparece em "Para confirmar" na aba Tarefas, e qualquer adulto libera ou recusa. O
  pedido guarda o custo e os minutos do momento em que foi feito; mudar o preço depois não muda uma
  troca já pedida. A criança não manda preço: a policy confere que o trio recompensa, custo e minutos
  bate com uma recompensa ativa da casa.
- **O saldo não é guardado em lugar nenhum.** É sempre os pontos das conclusões da criança menos o
  custo das trocas liberadas. Troca pendente reserva os pontos: a criança não pede uma segunda troca
  que o saldo, já descontada a primeira, não cobre.
- **O banco garante que o saldo nunca fica negativo.** O trigger `saldo_cobre_a_troca` (0014) confere
  na hora do pedido e na hora de liberar. Duas liberações ao mesmo tempo para a mesma criança são
  serializadas por uma trava por criança (`pg_advisory_xact_lock`), para as duas não lerem o mesmo
  saldo.
- **Os pontos da casa não mudam com a troca.** "Sua parte" e "A casa" contam o que foi feito; gastar
  não apaga esforço.
- **A exceção ao ADR-0010 prevista na fatia 2 do ADR-0019:** um adulto lê o saldo de UMA criança por vez, ao lado do pedido
  de troca dela, porque precisa disso para decidir. Nunca de adulto, nunca em lista, nunca numa tela
  que compare crianças. A criança vê só o dela. As duas rotas (`/eu/saldo` e
  `/casa/criancas/:id/saldo`) devolvem `{ saldo }` e nada mais (`strictObject`).
- **Onde mora (provisório até o Figma):** o adulto cuida das recompensas na aba Casa; a criança vê o
  saldo, as recompensas e as trocas na aba Casa dela.

### Alternativas descartadas

- **Guardar o saldo numa coluna:** seria uma segunda verdade que pode divergir das conclusões, e uma
  tabela de números por morador é o que o §2 evita.
- **Conferir o saldo numa policy:** a policy de `pedidos` precisaria ler `pedidos`, e o Postgres entra
  em recursão. O trigger lê como quem está na transação e não tem esse problema.
- **Trava por `select ... for update` na criança:** o adulto não tem UPDATE na linha de outro morador.
- **A troca acontecer sem adulto:** o tempo de tela é combinado da família; um adulto liberando é o
  combinado acontecendo.

### Consequências

- Tabela nova `recompensas` e três colunas novas em `pedidos` (migration 0014). O down recusa rodar se
  já existir alguma troca, para não perder histórico calado.
- O C3 (acabamento da tela da criança, guardas, concorrência, LGPD) parte daqui.

## ADR-0023 — LGPD da criança: autorização do responsável no cadastro e remover criança

**Data:** 2026-12-17 · **Status:** ✅ Aceito · **Fatia C3b do** [ADR-0019](#adr-0019--criança-é-moradora-com-papel-e-o-que-ela-faz-espera-um-adulto) · **Fecha só a parte da criança da** decisão em aberto nº 10

### Contexto

A LGPD (art. 14) pede que o dado de criança seja tratado com o consentimento de um dos pais ou do
responsável legal, e que o titular possa pedir a eliminação dos dados. Até aqui o adulto cadastrava a
criança sem declarar nada, e não havia como tirar uma criança da casa. O Bruno escolheu em
2026-12-17 fazer esta parte antes do APK.

### Decisão

- **O cadastro pede a declaração de quem cadastra:** "Sou pai, mãe ou responsável legal e autorizo o
  cadastro". A tela explica em uma frase o que o Casa guarda (apelido, cor, tarefas e pontos) e que
  dá para remover. O contrato só aceita `souResponsavel: true`, e o banco confere de novo:
  `cria_crianca()` recusa sem a autorização (`C0006`) e grava `responsavel_autorizou_em`, o registro
  de quando a autorização foi dada. A policy de INSERT exige essa data preenchida.
- **Qualquer adulto da casa remove uma criança da casa** (`DELETE /casa/criancas/:id`). É uma função
  `SECURITY DEFINER` (`remove_crianca()`), como o cadastro: `casa_app` continua sem DELETE em
  `moradores`. Só remove criança, só da casa de quem pede; fora disso é 404 (`C0007`), para não
  dizer se o id existe.
- **O que vai embora com a criança:** a linha dela em `moradores`, as sessões (todos os aparelhos
  saem), os códigos de pareamento, os pedidos e as trocas. São as FKs em cascata que já existiam.
- **O que fica, sem nome:** os pontos das tarefas que ela fez continuam no total da casa, porque as
  conclusões ficam com `morador_id` nulo. Ninguém consegue ligar esses pontos a ela de novo. A tarefa
  Fixa que era dela fica sem responsável.
- **A remoção pega a mesma trava do saldo** da criança (ADR-0022), para não cruzar com uma troca
  sendo liberada no mesmo instante.
- **Não tem volta.** A tela pede confirmação e diz o que apaga e o que fica.

### Alternativas descartadas

- **Apagar também os pontos da criança do total da casa:** mudaria o "A casa" de todo mundo sem que
  ninguém tenha feito nada, e o ponto anônimo não identifica a criança.
- **Desativar em vez de apagar:** guardaria o dado da criança sem necessidade, que é o que a
  eliminação quer evitar.
- **Só a confirmação na tela, sem o banco conferir:** a regra de ouro do projeto é que a RLS e as
  funções do banco são a lei, não a tela.

### Consequências

- Migration 0015: coluna `responsavel_autorizou_em`, `cria_crianca()` com o terceiro argumento e
  `remove_crianca()`. Quem foi cadastrada antes fica com a data nula: a autorização dela não foi
  registrada. O down volta a função de dois argumentos.
- O APK já instalado manda o cadastro sem `souResponsavel` e leva 400 ao adicionar criança até o
  próximo APK. O resto do app velho continua funcionando.
- Termos de uso, política de privacidade, exportação de dados e excluir a conta do adulto continuam
  na decisão em aberto nº 10 (Épico 6).

## ADR-0024 — Convite por link e QR: App Link no Android agora, iOS preparado

**Data:** 2026-12-17 · **Status:** ✅ Aceito · **Story 13b, fatia B4 do roadmap** · **Usa o** [ADR-0017](#adr-0017--distribuição-testflight-contas-da-prumoz-e-ota-de-teste)

### Contexto

O convite era só o código de 6 letras, digitado à mão. A story 13b pede um link que abre o app direto
no ramo *tem convite* e um QR com o mesmo link. O universal link do iOS depende do Team ID da Apple,
que ainda não existe; o App Link do Android depende só do fingerprint da assinatura do EAS. O Bruno
escolheu em 2026-12-17 fazer o convite por link e QR sem esperar a Apple.

### Decisão

- **O link é `https://casa.prumoz.com.br/convite/<código>`**, fixo em `@casa/contracts`
  (`linkDoConvite`), e não derivado de `EXPO_PUBLIC_API_URL`: o domínio do App Link vai declarado no
  build, então o link tem de bater com ele.
- **O QR é esse mesmo link**, desenhado com `View`s a partir do núcleo puro do `qrcode` (sem SVG nem
  módulo nativo), na tela de convite gerado. O texto do compartilhar leva o link e repete o código.
- **A API serve três rotas sem prefixo**, e o `vps-edge` encaminha só essas três (além de `/api/`):
  - `GET /convite/:codigo`: página HTML curta com o código grande e um botão `casa://convite/<código>`
    para quem tem o app mas o link não abriu direto. A página **não consulta o banco**: mostrar se o
    código existe viraria um jeito de testar códigos sem limite. Código mal formado dá 404 sem ecoar
    nada. Sem script, com CSP fechada, `no-store` e `noindex`.
  - `GET /.well-known/assetlinks.json`: lista os fingerprints de `ANDROID_CERT_SHA256` (variável do
    `infra/.env`, vinda de `eas credentials -p android`). Sem a variável, 404, e o Android trata o
    link como site comum.
  - `GET /.well-known/apple-app-site-association`: só responde quando `APPLE_TEAM_ID` existe. O
    `associatedDomains` já vai no `app.json`; quando o Team ID chegar, basta a variável e um build iOS.
- **No app**, a rota `convite/[codigo]` guarda o código em memória e volta para o início. O início
  manda quem não tem casa para "Entrar numa casa" com o código preenchido; quem não está logado vê um
  aviso no login, e depois de entrar ou criar a conta cai no mesmo lugar. Quem já mora numa casa vê
  um alerta e o convite não é usado (mudar de casa continua sendo sair primeiro).
- **Entrar continua sendo um toque de quem foi convidado**, nunca automático ao abrir o link.

### Alternativas descartadas

- **Página que diz se o convite vale e de que casa é:** daria a qualquer um um jeito de testar
  códigos e ver nomes de casas sem passar pelo limite de tentativas do `POST /api/convites/entrar`.
- **Entrar na casa assim que o link abre:** um link encaminhado para a pessoa errada colocaria alguém
  na casa sem querer.
- **`react-native-svg` para o QR:** módulo nativo a mais só para quadrados; `View`s bastam.
- **Esperar o Team ID para fazer tudo junto:** o Android não depende dele.

### Consequências

- Sem migration. Pede um APK novo (o intent filter é nativo e o `qrcode` entra no bundle).
- O link só abre o app direto depois que `ANDROID_CERT_SHA256` estiver no `.env` da VPS e o servidor
  for publicado de novo; até lá ele abre a página, e o botão dela abre o app.
- PR no `vps-edge` com as três `location` novas, publicado junto com este.

## ADR-0025 — Confirmar o e-mail com código de 6 números, sem trancar ninguém

**Data:** 2026-12-17 · **Status:** ✅ Aceito · **Fecha a verificação do** [ADR-0018](#adr-0018--e-mail-transacional-pelo-resend-antes-do-beta) · **Troca o token de 24 h do** [ADR-0003](#adr-0003--auth-jwt-próprio-herdado-do-improvisa-ai) · **Mesma forma do** [ADR-0020](#adr-0020--recuperar-senha-com-código-por-e-mail-e-senha-mínima-de-8)

### Contexto

O ADR-0003 previa um token de verificação de 24 h e o ADR-0018 juntou essa verificação com a
recuperação de senha no B6. A recuperação entrou em 2026-12-16 (ADR-0020); a verificação não. O
Bruno escolheu fazê-la em 2026-12-17. Já existem contas sem e-mail confirmado (as de teste, de antes
desta versão) e contas que nunca terão e-mail (as de criança, ADR-0019). A chave do Resend na VPS
ainda não foi conferida.

### Decisão

- **Código de 6 números por e-mail, não link.** O mesmo formato da recuperação: a pessoa digita o
  código no app, com o teclado numérico e o preenchimento automático de código. Um link precisaria de
  página web e de deep link, e o link de e-mail aberto no computador não chega ao app.
- **O cadastro já manda o código**, depois do commit e sem esperar o Resend. Falha de envio vai para o
  log e não impede o cadastro.
- **Confirmar não é condição para nada.** Ninguém fica trancado: a conta funciona igual confirmada ou
  não. Contas de antes seguem com `email_verificado_em` nulo e confirmam quando quiserem, pelo aviso
  na aba Casa. Conta de criança não tem e-mail e não vê nada disso.
- **Regras do código (iguais às da recuperação):** só o hash sha256 no banco; vale 24 h (o default
  mora no banco); 5 palpites errados matam o código; no máximo 1 código por minuto; pedir de novo
  invalida os anteriores; usar marca `email_verificado_em` e o código como usado.
- **Rotas:** `GET /api/conta/email` (e-mail e se está confirmado), `POST /api/conta/email/codigo`
  (reenviar) e `POST /api/conta/email/confirmacao` (conferir). Exigem identidade, mas falam com o
  banco pelo `casa_auth`, escopadas pelo `moradorId` do token.
- **Tabela `verificacoes_email`** (migration 0018), do `casa_auth`, com a forma de
  `recuperacoes_senha`. O `casa_auth` ganha `UPDATE` só em `moradores.email_verificado_em`.

### Alternativas descartadas

- **Exigir a confirmação para usar o app:** trancaria as contas que já existem e qualquer cadastro
  enquanto a chave do Resend não estiver certa na VPS. O Bruno pediu para não trancar ninguém.
- **Dar ao `casa_app` a leitura do e-mail:** a policy de `moradores` deixa cada morador ver os da
  mesma casa; um `GRANT` de `email` mostraria o e-mail de um morador ao outro.
- **Token JWT de 24 h no link (o plano do ADR-0003):** ver o primeiro item da decisão.

### Consequências

- Migration 0018, sem mudar dado existente. Pede APK novo (tela de confirmar e aviso na aba Casa).
- O e-mail só sai de verdade com `RESEND_API_KEY` e `EMAIL_REMETENTE` no `infra/.env` da VPS e o
  domínio verificado no Resend (ver ADR-0020). Sem eles, o cadastro funciona e o código não chega; o
  log da VPS registra que o e-mail não saiu.
- Quando o app precisar de e-mail confirmado para alguma coisa (convidar gente de fora, por exemplo),
  a coluna já está lá; a decisão de exigir fica para esse momento.

## ADR-0026 — Tarefa única e prazo: "feita" é lido das conclusões, e passar do prazo não faz nada

**Data:** 2026-12-18 · **Status:** ✅ Aceito · **Mexe na decisão de escopo 1 do Épico 2** (concluir é evento, tarefa não guarda estado)

> Número 0026 porque o 0025 está no PR #23 (verificação de e-mail), ainda aberto.

### Contexto

Até aqui toda tarefa voltava depois de feita: "a louça de hoje não termina a louça". O Bruno pediu em
2026-12-18 tarefas que acontecem uma vez ("buscar o celular no conserto") e prazo com data e hora
("até amanhã às 16h"). Se o prazo passar, por enquanto nada acontece.

### Decisão

- **Cada tarefa é recorrente ou única** (`recorrencia`, padrão `recorrente`). Recorrente é o que
  sempre foi.
- **Única sai da lista depois da primeira conclusão, e isso é lido, não gravado.** A lista mostra a
  única enquanto não existe linha em `conclusoes` para ela. A tarefa continua sem coluna de "feita":
  concluir segue sendo evento, e a pergunta é só "existe alguma conclusão desta tarefa?", sem olhar
  quem fez (ADR-0010).
- **Única não se conclui duas vezes.** Com a tarefa travada (`FOR UPDATE`), a segunda conclusão e o
  pedido da criança numa única já feita recebem 409 `TAREFA_UNICA_JA_FEITA`.
- **Prazo é data e hora com fuso, e só existe em tarefa única** (CHECK `prazo_so_em_tarefa_unica`,
  repetido no contrato). Prazo de tarefa que volta depende de frequência, que é o Épico 4.
- **Passar do prazo não muda nada no servidor.** O cartão mostra "Até amanhã às 16h" e, depois,
  "Passou do prazo" em coral. O que fazer com atraso fica para quando a casa usar e disser.

### Alternativas descartadas

- **Coluna `concluida_em` na tarefa:** seria uma segunda verdade ao lado de `conclusoes`, e o primeiro
  estado terminal na tabela que o Épico 2 decidiu manter sem estado.
- **Apagar a tarefa única ao concluir:** as conclusões saem por cascade, e os pontos de quem fez
  sumiriam.

## ADR-0027 — Esforço de 1 a 5 estrelas, e cada estrela vale 1 ponto

**Data:** 2026-12-18 · **Status:** ✅ Aceito · **Substitui a decisão de escopo 2 do Épico 2** (peso em 3 níveis)

### Contexto

O esforço da tarefa era um enum de 3 (`leve` / `medio` / `pesado` → 1 / 2 / 3 pontos). O Bruno pediu
em 2026-12-18 uma escala de 1 a 5 estrelas, que acha mais justa: com três degraus, tarefas bem
diferentes caíam no mesmo número.

### Decisão

- **O peso é um número de 1 a 5, e cada estrela é 1 ponto.** A coluna `tarefas.peso` vira `smallint`
  com CHECK `peso_de_1_a_5`, repetido no contrato (`pesoDeTarefaSchema`). O padrão de tarefa nova é 2.
- **Continuam sendo degraus, não um número livre.** O formulário mostra cinco estrelas para tocar; não
  há campo para digitar. O motivo da decisão antiga segue valendo: número livre vira negociação de
  placar.
- **Tarefas que já existem mantêm o valor que tinham:** leve vira 1, médio 2 e pesado 3. Ninguém perde
  nem ganha pontos na troca.
- **Conclusões não mudam.** Cada conclusão guarda os pontos do momento em que foi feita, então o
  histórico e os saldos ficam iguais.
- **O bônus da tarefa detestada segue +2, só no rodízio** (ADR-0010). Uma tarefa de 5 estrelas
  detestada vale 7 para quem está da vez.

### Consequência

O app antigo esperava o peso como texto. Depois que o servidor com esta mudança for publicado, o APK
antigo não cria nem edita tarefa direito, então o APK novo precisa ser instalado junto.

### Alternativas descartadas

- **Manter os três nomes e só mudar os pontos (1, 3, 5):** continuaria com três degraus, que é o que
  o Bruno achou pouco.
- **Estrelas só na tela, com o servidor ainda em 3 níveis:** a tela mostraria uma escala que o banco
  não guarda.

## ADR-0028 — Recorrente se faz uma vez por dia, e a tarefa diz como está hoje

**Data:** 2026-12-18 · **Status:** ✅ Aceito · **Mexe na decisão de escopo 1 do Épico 2** (concluir é evento) e no ADR-0019

### Contexto

Testando em dois Androids em 2026-12-18, o Bruno viu duas coisas. Uma tarefa recorrente feita de manhã
continuava com "Concluir" para todo mundo, e outra pessoa podia marcar de novo. E, quando a criança
avisava que tinha feito, o celular do adulto não mostrava nada para confirmar, então ela não ganhava
os pontos. O pedido dele: a recorrente acontece todo dia; feita hoje, aparece como concluída, ninguém
mais marca, e ela volta no dia seguinte.

### Decisão

- **Recorrente se conclui uma vez por dia, no relógio da casa** (America/Sao_Paulo, o mesmo dia de
  `pedidos.dia`). A segunda conclusão do dia recebe 409 `TAREFA_JA_FEITA_HOJE`, seja de quem for.
  Amanhã ela está livre de novo.
- **Pedido pendente também segura a tarefa.** Com um pedido de criança esperando, o adulto não conclui
  por cima (409 `TAREFA_ESPERANDO_CONFIRMAR`): ele confirma o pedido, e os pontos vão para quem fez. A
  aprovação só é recusada se a tarefa já foi feita hoje (duas crianças avisando a mesma Aberta).
- **A tarefa diz como está hoje: `hoje` = `livre` | `esperando` | `feita`.** É calculado na leitura,
  sob a RLS de quem pergunta, a partir de `conclusoes` e `pedidos`. Continua sem coluna de estado na
  tarefa, como no ADR-0026.
- **Sem índice único no banco.** A regra fica no serviço, com a tarefa travada (`FOR UPDATE`) e um
  advisory lock por tarefa, que é o que a criança consegue pegar (ela não tem UPDATE em `tarefas`). Um
  índice único quebraria a migration onde já existem duas conclusões no mesmo dia.
- **O adulto vê os pedidos chegando sem puxar a tela.** O app volta a buscar ao voltar para o primeiro
  plano e, com a aba Tarefas aberta, busca os pedidos pendentes a cada 15 segundos, como a criança já
  fazia.

### Consequência

O teste antigo "a mesma tarefa concluída duas vezes são duas conclusões" muda de sentido: no mesmo dia
é uma só; em dias diferentes continuam sendo duas.

## ADR-0029 — Recompensa com tempo opcional, e remover sem apagar

**Data:** 2026-12-18 · **Status:** ✅ Aceito · **Mexe no ADR-0022**

### Contexto

O Bruno pediu para editar e remover recompensas, e para o tempo ser opcional: "1 hora de TV" custa 2
estrelas e tem tempo; "andar de bicicleta" não tem tempo, é só a permissão, porque vão sair juntos.
Editar já existia na API desde o ADR-0022, sem tela. Remover não existia: o pedido de troca aponta para
a recompensa e é o histórico do saldo.

### Decisão

- **`recompensas.minutos` pode ser nulo**: recompensa sem tempo. O pedido de troca copia o nulo, e o app
  mostra só o nome ("Andar de bicicleta") em vez de "30 min de ...". A policy de pedir troca passou de
  `IN (...)` para `EXISTS` com `IS NOT DISTINCT FROM`, porque com nulo o `IN` nunca bate.
- **Remover não apaga a linha.** `DELETE /api/recompensas/:id` marca `removida_em` e desativa. A
  removida some das duas listas, não se edita nem volta (a policy de UPDATE não a enxerga) e é sempre
  inativa (CHECK). O casa_app continua sem DELETE em `recompensas`.
- **Troca já feita fica como está.** A liberada continua no histórico e no saldo. A pendente continua em
  "Para confirmar", com o preço do pedido, para um adulto liberar ou recusar. Remover não decide pela
  criança em silêncio.
- **Editar não muda troca já pedida**: custo e minutos são foto do pedido, como no ADR-0022. Só o
  título acompanha, porque o pedido lê o atual.

### Consequência

O APK anterior valida `minutos` como número. Enquanto houver recompensa sem tempo na casa, a lista de
recompensas (e a de pedidos, se houver troca dela) falha nesse APK. Recompensa removida não aparece
para ninguém, então remover não quebra o APK anterior.

## ADR-0030 — Tarefa obrigatória da criança, com dias da semana e período

**Data:** 2026-12-18 · **Status:** ✅ Aceito (fatia 1 de 3) · Plano: Claude Doc "Casa: pontos que vencem, limite por dia e tarefas obrigatórias"

### Contexto

O Bruno pediu em 2026-12-18 três regras para a criança: tarefas obrigatórias do dia e opcionais para
ganhar mais pontos, um limite de pontos que ela gasta por dia e pontos que deixam de valer. Escolheu:
ajustes por criança, configurados pelo adulto; sem as obrigatórias do dia feitas, as trocas daquele
dia travam; a obrigatória tem dias da semana e datas de começo e fim; e o saldo zera num dia fixo do
mês ou da semana. Esta é a fatia 1: só a obrigatória.

### Decisão

- **Obrigatória é uma marca na tarefa Fixa e recorrente de uma criança** (`tarefas.obrigatoria`). Fora
  disso, a tarefa é opcional: Abertas e Fixas sem a marca são o "mais pontos".
- **Ela vale nos dias da semana escolhidos** (`dias_da_semana`, 0 = domingo a 6 = sábado, pelo menos
  um) **e, se houver, entre `inicio` e `fim`** (datas do relógio da casa, as duas opcionais, contando o
  primeiro e o último dia).
- **`valeHoje` é lido, não gravado**, no relógio da casa, como `hoje` (ADR-0028). Fora dos dias ou do
  período a tarefa some da lista da criança; o adulto continua vendo, marcada "hoje não é dia".
- **A obrigatória continua dando as estrelas dela.** Não há ponto a mais nem a menos por ser obrigatória.
- **É de criança, e o banco é a lei** (ADR-0002): as policies de INSERT e UPDATE de `tarefas` recusam
  obrigatória com responsável adulto; o serviço só repete a pergunta para responder
  `OBRIGATORIA_SO_DE_CRIANCA`. A forma (Fixa recorrente, dias de 0 a 6, dias e período só na
  obrigatória, fim depois do começo) são os CHECKs `obrigatoria_*` (0020), repetidos no contrato.
- **O CHECK não exige responsável:** a FK é `set null`, e remover a criança (ADR-0023) não pode falhar
  por ela ter obrigatória. O contrato exige alguém ao gravar.
- **Na aba da criança**, a lista se divide em "Obrigatórias de hoje · 1 de 3" e "Para ganhar mais".
  Só conta como feita a obrigatória confirmada por um adulto.

### Alternativas descartadas

- **Toda Fixa da criança obrigatória, sem marca:** não deixaria ter uma Fixa opcional.
- **Lista do dia montada pelo adulto a cada manhã:** trabalho todo dia.
- **Perder pontos sem a obrigatória:** pontos viram castigo, e o saldo nunca fica negativo (ADR-0022).

### Consequências

- O app antigo não conhece os campos novos: editar uma obrigatória com ele a transforma em tarefa
  comum. O APK novo precisa ser instalado junto.
- **Fatia 2:** ajustes por criança, limite de pontos por dia e trava das trocas sem as obrigatórias do
  dia, na conferência da troca (`saldo_cobre_a_troca`).
- **Fatia 3:** o saldo zera num dia fixo do mês ou da semana, escolhido pelo adulto.

## ADR-0031 — Ajustes por criança, limite de pontos por dia e obrigatórias antes da troca

**Data:** 2026-12-18 · **Status:** ✅ Aceito (fatia 2 de 3) · Continua o [ADR-0030](#adr-0030--tarefa-obrigatória-da-criança-com-dias-da-semana-e-período)

### Contexto

O Bruno escolheu em 2026-12-18 que as regras da troca são configuradas pelo adulto, para cada criança;
que sem limite por dia é o padrão até um adulto ligar; e que, sem as obrigatórias do dia feitas, as
trocas daquele dia travam.

### Decisão

- **Ajustes por criança** em `ajustes_da_crianca` (0021), uma linha por criança, criada na primeira
  gravação. Sem linha é o padrão: nada limitado. O adulto lê e grava os de uma criança da casa; a
  criança lê só os dela. Sem DELETE: "sem limite" é `limite_diario` nulo, e a linha sai com a criança.
- **Limite de pontos por dia** (`limite_diario`, de 1 a 500): as trocas liberadas e as pendentes do dia
  do pedido, mais esta, não passam do limite. Recusada não conta.
- **Obrigatórias antes da troca:** toda obrigatória da criança que vale no dia tem de ter conclusão
  naquele dia. Ao pedir a troca, um "Fiz" esperando um adulto também vale; ao liberar, só a conclusão.
- **O banco é a lei:** as duas regras moram no trigger `saldo_cobre_a_troca`, ao lado da conta do
  saldo, no pedido e na liberação, sob a RLS de quem escreve. O serviço só dá nome à recusa
  (`OBRIGATORIAS_ANTES_DA_TROCA`, `LIMITE_DO_DIA`, `SALDO_INSUFICIENTE`), nessa ordem.
- **O dia é o do pedido**, no relógio da casa. Liberar amanhã uma troca pedida hoje confere as regras
  de hoje.
- **No app:** "Ajustes" no cartão de cada criança, na aba Casa. A criança vê "Hoje ainda dá para gastar
  N pontos" e, sem as obrigatórias, "Primeiro as obrigatórias de hoje"; o botão de trocar dá lugar ao
  motivo.

### Consequências

- O app antigo não conhece as regras: pede a troca e recebe a recusa do servidor com a mensagem dele.
- **Fatia 3:** o saldo zera num dia fixo do mês ou da semana, configurado nos mesmos ajustes ([ADR-0032](#adr-0032--o-saldo-da-criança-zera-num-dia-fixo)).

## ADR-0032 — O saldo da criança zera num dia fixo

**Data:** 2026-12-18 · **Status:** ✅ Aceito (fatia 3 de 3) · Continua o [ADR-0031](#adr-0031--ajustes-por-criança-limite-de-pontos-por-dia-e-obrigatórias-antes-da-troca)

### Contexto

O Bruno escolheu em 2026-12-18 que os pontos da criança não acumulam para sempre: o saldo zera num dia
fixo do mês ou da semana, que o adulto configura para cada criança. Não é vencimento por lote: no dia
marcado, tudo volta a zero. O padrão combinado é todo dia 1º.

### Decisão

- **Nos mesmos ajustes** (0022): `zera_em` (`mes`, `semana` ou `nunca`) e `zera_no_dia` (1 a 31 no mês,
  0 = domingo a 6 = sábado na semana, nulo com `nunca`). Sem linha, o padrão: dia 1º de cada mês.
- **Zera à meia-noite** do relógio da casa, no dia escolhido. Dia 29, 30 ou 31 em mês mais curto vira o
  último dia do mês.
- **Nada é apagado.** O saldo continua calculado na leitura, agora só com o período de hoje: os pontos
  das conclusões confirmadas desde a última virada, menos as trocas liberadas que foram pedidas nesse
  período. As funções `inicio_do_periodo`, `proxima_virada` e `periodo_dos_pontos` fazem a conta no
  banco; `inicioDoPeriodo` e `proximaVirada`, nos contratos, fazem a mesma para o app.
- **A troca vale pelo período em que foi pedida.** O trigger da troca confere o saldo do período do
  pedido, no pedido e na liberação. Uma troca pedida antes da virada e liberada depois sai dos pontos
  daquele período e não tira nada do saldo novo.
- **O ponto conta no dia em que o adulto confirma** (`concluida_em`). Um "Fiz" da véspera da virada,
  confirmado no dia seguinte, entra no período novo.
- **No app:** "Os pontos zeram" nos Ajustes da criança (todo mês com o dia, toda semana com o dia, ou
  nunca), com a próxima data. A criança vê "Os pontos zeram no domingo" embaixo do saldo, e na véspera
  "Hoje é o último dia para trocar". No cartão da aba Tarefas o aviso só aparece na última semana.

### Consequências

- A regra vale no servidor assim que for publicada, também para quem está no app antigo: no dia 1º, o
  saldo de todas as crianças volta a zero. O app antigo só não avisa antes.
- O app antigo reserva as trocas pendentes de um período que já virou; o botão de trocar pode mostrar
  menos do que dá. O servidor aceita a troca certa.

## ADR-0033 — O adulto faz pela criança na tela "Ver como"

**Data:** 2026-12-19 · **Status:** ✅ Aceito · Muda a "Ver como" do ADR-0019, que era só leitura

### Contexto

O Bruno pediu em 2026-12-19 para marcar as tarefas como feitas pelo Gustavo, do celular dele, na tela
"Ver como". O app ainda não chega ao aparelho da criança (Play Store a caminho, e a conta dela é de
menor), e sem isso não há como usar nem testar o fluxo da criança de ponta a ponta.

### Decisão

- **Na "Ver como", o adulto faz o que a criança faria:** "Fiz" numa tarefa e "Trocar" uma recompensa
  (a tela "Trocas de {criança}", que é a aba Casa dela).
- **O pedido nasce igual ao do aparelho dela:** pendente, em nome dela. Os pontos só entram quando um
  adulto confirma em "Para confirmar" (a troca, quando um adulto libera). O "Fiz" feito pelo adulto NÃO
  pula a confirmação: o caminho é o mesmo do aparelho dela, então o teste vale, e o adulto confirma em
  seguida na aba Tarefas.
- **Como, no servidor:** duas rotas de adulto, `POST /api/casa/criancas/:id/tarefas/:tarefaId/conclusoes`
  (202 com o pedido) e `POST /api/casa/criancas/:id/recompensas/:recompensaId/trocas` (201). O serviço
  confere que quem chama é adulto e que a criança é da casa dele, e então troca a identidade DAQUELA
  transação para a da criança (`set_config('app.current_user_id', ..., true)`, local à transação, como a
  injeção do `withUser`). Daí em diante rodam os mesmos serviços, policies e triggers do aparelho dela:
  quais tarefas ela pode pedir, um pedido por dia, saldo, limite do dia, obrigatórias antes da troca.
- **Sem migration e sem regra nova no banco.** A fronteira de confiança continua sendo a API, que já é
  quem injeta a identidade a partir do token (ADR-0002).

### Consequências

- Um adulto consegue, sozinho, pedir e confirmar pontos para uma criança da casa. Antes isso só era
  possível com o pedido saindo do aparelho dela (ADR-0019: "impede dar pontos sem que ela tenha
  pedido"). É o que o Bruno pediu, e o adulto já é quem decide os pontos da criança.
- O pedido não guarda quem tocou em "Fiz": no "Para confirmar" ele aparece como da criança. Se um dia
  for preciso distinguir, é uma coluna nova em `pedidos`.

## ADR-0034 — O tempo da troca liberada, com Começar e Pausar

**Data:** 2026-12-20 · **Status:** ✅ Aceito · Fatia 1 do controle de tempo das recompensas

### Contexto

O Bruno pediu em 2026-12-20 uma forma de saber se a criança já usou o tempo completo de uma troca
(ex.: 1 h de TV) ou quanto ainda resta. Até aqui a troca liberada só aparecia em "Liberadas", sem
registro de uso. Das três opções (adulto marca começo e fim, cronômetro com tempo restante, só marcar
como usada), ele escolheu o cronômetro.

### Decisão

- **A troca liberada vira um banco de minutos, usado em pedaços.** Começar abre um pedaço, Pausar
  fecha. O que resta é os minutos do pedido menos a soma dos pedaços. Pode usar em vários pedaços,
  no mesmo dia ou depois: o que sobra **não expira** nesta fatia.
- **O relógio é o do banco.** Tabela `usos_da_troca` (0023): o app manda só qual troca, e o trigger
  escreve `inicio`, `ate` (começo + o que restava) e `fim`. casa_app só tem INSERT em
  `casa_id, pedido_id` e UPDATE em `fim`, e o valor de `fim` é do trigger. Mudar a hora do celular
  não dá tempo a mais.
- **Sem job para o fim do tempo.** Um pedaço que ninguém pausou para de contar sozinho em `ate`; a
  conta usa `least(coalesce(fim, now()), ate)`.
- **Quem pode:** a criança, nas trocas dela; o adulto, em qualquer troca da casa (no "Ver como" do
  ADR-0033). A policy olha `pedidos` pela RLS dele, então quem enxerga a troca é quem mexe nela.
- **Recompensa sem tempo** ("andar de bicicleta") ganha "Usei": um pedaço de duração zero, uma vez.
- **Contrato:** a troca liberada traz `uso: { segundosRestantes, rodandoAte, usada }`, calculado na
  resposta. O app conta para trás a partir de `segundosRestantes` e do momento em que a resposta
  chegou, sem comparar a hora do aparelho com `rodandoAte`. Rotas novas:
  `POST /api/trocas/:id/usos` (Começar ou Usei) e `POST /api/trocas/:id/pausa`.
- **Na tela da criança**, "Liberadas" vira "Para usar" (Começar, Pausar e a contagem) e "Já usadas".

### Alternativas descartadas

- **Coluna de minutos restantes em `pedidos`:** uma segunda verdade que pode divergir dos pedaços, e
  daria à criança UPDATE em `pedidos`.
- **O app mandar as horas:** a criança acertaria o relógio do aparelho para ganhar tempo.
- **Job que fecha o pedaço no fim:** `ate` resolve sem processo a mais rodando.

### Consequências

- Próximas fatias (no doc do plano): o adulto acompanha o que cada criança tem em uso e encerra ou
  devolve tempo; aviso de fim com o app aberto; notificação com o app fechado (biblioteca nativa, APK
  novo); validade do que sobra.

## ADR-0035 — Cada pessoa marca "Curto" ou "Detesto" na tarefa, e só ela vê

**Data:** 2026-12-20 · **Status:** ✅ Aceito (fatia 1 de 5) · Começa a captura de preferência do Épico 4 · Plano: Claude Doc "Casa: curte e detesta nas tarefas"

### Contexto

Até aqui só existia a marca manual "todo mundo detesta" (ADR-0010), que quem cria a tarefa liga. O
Épico 4 pede que cada pessoa diga o que curte e o que detesta, sem que isso apareça para os outros
(manifesto §2.2), e que a tarefa detestada por todos ligue o bônus sozinha. O Bruno escolheu em
2026-12-20 começar pelo menor passo: marcar na própria tarefa.

### Decisão

- **Três estados por pessoa e tarefa:** `curto`, `detesto` e "tanto faz". Tanto faz é não ter linha:
  tarefa sem marca nunca conta como detestada.
- **Tabela `preferencias` (0024)** com `casa_id`, `morador_id`, `tarefa_id` e `valor` (CHECK
  `valor_curto_ou_detesto`), uma linha por pessoa e tarefa (`preferencias_uma_por_tarefa`). Cascade
  nas três FKs: a marca sai com a tarefa, com a pessoa e com a casa.
- **Cada um só com a própria linha, no banco.** As quatro policies (ler, marcar, trocar, apagar)
  exigem `morador_id` = quem pergunta. Nem quem mora junto lê a marca de alguém, nem pela tabela
  crua com `SET ROLE casa_app` (provado no `smoke-rls.sh` e no teste de integração). O casa_app só
  troca o `valor`; de quem é e de que tarefa não mudam.
- **É a primeira tabela com dado de uma pessoa sobre a casa.** `morador_id` existe para o `WHERE`,
  nunca para sair numa resposta. A guarda 11 reprova a coluna num SELECT e qualquer contagem de
  marcas por tarefa: numa casa de dois, "1 detesta" já diz quem foi.
- **Só adulto, por enquanto.** A policy de INSERT exige `papel_atual() = 'adulto'`, e o serviço
  responde `SO_ADULTO` para a criança. Como a criança entra (marca só para ela, ou um adulto vê) é
  decisão do Bruno numa fatia própria.
- **Rotas:** `GET` e `PUT /api/tarefas/:id/preferencia`, com `{ valor: 'curto' | 'detesto' | null }`.
  `null` apaga a linha. Tarefa de outra casa é o mesmo 404 de tarefa apagada.
- **No app:** "O que você acha dela?" na tela da tarefa, com Curto / Tanto faz / Detesto, gravado no
  toque. Embaixo: "Só você vê o que marcou."

### O que esta fatia ainda não faz

A marca é só guardada. Nas próximas fatias do plano:

1. **Bônus sozinho:** uma função do banco diz, por tarefa, se todos os adultos do rodízio marcaram
   "Detesto" (só sim ou não, sem contagem), e o bônus vale com a marca manual ou com ela.
2. **Minha lista ordenada:** Livres com as que eu curto primeiro, só na minha tela. Feita na fatia 3:
   `GET /api/eu/preferencias` devolve só as minhas marcas (tarefa e valor, sem `moradorId`), e o app
   ordena as Livres com elas. Sem marca fica no meio; a ordem não sai do aparelho.
3. **Tela "Minhas preferências"** e o passo nos Primeiros passos. Feita na fatia 4: "O que você
   curte e detesta" (`/casa/preferencias`) lista todas as tarefas com Curto / Tanto faz / Detesto, aberta
   pela aba Casa ("Suas tarefas") e pelo terceiro passo do cartão Primeiros passos, que some quando a
   pessoa marca a primeira tarefa. Usa as mesmas rotas, sem nada novo no servidor.
4. **A criança**, pelo caminho que o Bruno escolher.

### Consequências

- Numa casa de dois adultos, o bônus automático (fatia seguinte) deixa cada um deduzir se o outro
  também detesta a tarefa: é o próprio ADR-0010 ("todos marcaram") funcionando. Não revela o "Curto"
  de ninguém. Vai ser registrado no ADR daquela fatia.
- O app antigo não conhece as rotas novas e só não mostra a marca. O APK novo é o que traz a tela.

## ADR-0036 — O bônus da tarefa detestada liga sozinho quando todos os adultos detestam

> [!note] Desde o [ADR-0037](#adr-0037--quem-vê-o-curto-e-o-detesto-uma-chave-por-adulto-e-uma-por-criança), conta só quem deixa ver as marcas: liga quando todos os adultos ligaram a chave e detestam.

**Data:** 2026-12-20 · **Status:** ✅ Aceito (fatia 2 de 5 do ADR-0035) · **Completa o** [ADR-0010](#adr-0010--rodízio-com-bônus-de-pontos-para-tarefa-detestada)

### Contexto

O ADR-0010 previa que a marca manual "todo mundo detesta" fosse trocada, no Épico 4, pela detecção a
partir das preferências de cada um. Com o "Curto" e o "Detesto" do ADR-0035 no ar, o Bruno pediu em
2026-12-20 para seguir com as próximas fatias do plano.

### Decisão

- **O bônus vale quando a tarefa está em rodízio e todos os adultos da casa marcaram "Detesto"**, ou
  quando a marca manual está ligada. Os dois são o mesmo +2, nunca somados (`temBonus`, nos
  contratos). A marca manual continua para a casa onde alguém não marca nada.
- **Pelo menos dois adultos.** Numa casa de um adulto só, "todos detestam" seria bônus para si
  mesmo, e não há injustiça a compensar.
- **A criança não conta** (não entra no rodízio, ADR-0019) e não marca nesta fatia.
- **Só um sim ou não sai do banco.** `todos_os_adultos_detestam(tarefa)` (0025) é SECURITY DEFINER:
  olha a marca de todos e devolve o booleano, sem contagem nem nomes. A RLS de `preferencias`
  continua mostrando a cada um só a sua. Duas policies `TO casa_owner` deixam a função ler
  `preferencias` e os adultos em `moradores` (a armadilha do FORCE RLS, como em 0005, 0010 e 0015).
- **Só em rodízio.** A tarefa traz `bonusAutomatico`, calculado só quando o modo é rodízio. Fora dele
  o bônus não existe, e perguntar só ali estreita o que dá para descobrir sobre a marca dos outros.
- **Concluir usa a mesma conta.** `registraConclusao` lê `bonusAutomatico` com a tarefa travada, e os
  pontos saem de `pontosDaTarefa`, como sempre.
- **No app:** o cartão mostra "Todo mundo detesta: +2" nos dois casos. No formulário, quando o bônus
  ligou sozinho, uma linha embaixo da chave diz que todos os adultos marcaram que detestam e que o
  bônus já vale.

### O que a casa de dois adultos revela

Numa casa de dois adultos, quem marcou "Detesto" vê o bônus ligar ou não e sabe se o outro também
detesta aquela tarefa. Quem quiser pode marcar "Detesto" em toda tarefa de rodízio e descobrir quais o
outro detesta. É o próprio ADR-0010 funcionando ("todos marcaram"), e o plano do ADR-0035 propôs
aceitar. Fica limitado ao rodízio e ao "Detesto": o "Curto" de ninguém aparece. A alternativa,
exigir três adultos, desligaria a função na casa do Bruno.

### Consequências

- O APK antigo ignora `bonusAutomatico`: mostra o cartão sem o bônus automático, mas o servidor dá o
  +2 ao concluir. A tela certa vem com o APK novo.
- Se um adulto entra na casa, o bônus automático desliga até ele marcar "Detesto" também.

## ADR-0037 — Quem vê o "Curto" e o "Detesto": uma chave por adulto e uma por criança

**Data:** 2026-12-20 · **Status:** ✅ Aceito (fatia 5 do ADR-0035) · **Ajusta o** [ADR-0035](#adr-0035--cada-pessoa-marca-curto-ou-detesto-na-tarefa-e-só-ela-vê)

### Contexto

O plano do ADR-0035 deixava para o Bruno decidir como a criança entra: o que ela marca fica só com ela,
um adulto vê, ou ela fica de fora. Em 2026-12-20 ele pediu, em vez disso, duas configurações: uma que
define se os outros adultos podem ver o que foi marcado, e outra para as crianças.

### Decisão

- **As duas nascem desligadas.** Sem mexer em nada, continua valendo o ADR-0035: só quem marcou vê.
- **Adulto: cada um decide sobre as PRÓPRIAS marcas** (`moradores.mostra_preferencias`, 0026), em
  "O que você curte e detesta". Ligada, os outros adultos da casa veem o que ele marcou. Uma chave
  única da casa deixaria um adulto expor a marca do outro sem ele querer, e é por isso que ela é de
  cada um.
- **Criança: um adulto decide, por criança** (`ajustes_da_crianca.adultos_veem_preferencias`), nos
  Ajustes dela. Ligada, os adultos da casa veem o que ela marcou. A criança não muda a chave; a tela
  dela só conta se os adultos veem.
- **A criança passa a marcar**, na mesma tela "O que você curte e detesta", aberta pela aba de trocas
  dela, com as tarefas que aparecem para ela.
- **Criança nunca vê a marca de ninguém**, nem a de um adulto que ligou a chave.
- **A RLS decide** (ADR-0002): a policy de leitura de `preferencias` mostra a própria linha ou, para
  quem é adulto, a de um adulto que ligou a chave ou de uma criança cuja chave está ligada. As de
  marcar e trocar deixam de exigir adulto e continuam só na própria linha.
- **Onde aparece:** na tela da tarefa, embaixo do "O que você acha dela?", em "Quem deixa ver o que
  marcou" (nome e "curte" ou "detesta"). Nunca contagem.
- **Rotas:** `GET /api/tarefas/:id/marcas` (só adulto), `GET` e `PUT /api/eu/compartilhamento`, `GET`
  e `PUT /api/casa/criancas/:id/compartilhamento` (só adulto). A chave da criança é rota à parte, e
  não um campo novo nos ajustes, porque o contrato dos ajustes é estrito e o APK atual quebraria.
- **A guarda 11 isenta um arquivo só** (`tarefas/marcasDaCasa.ts`), o único que projeta
  `preferencias.morador_id`, e o que ele devolve é o que a policy deixa.

### E o bônus automático (ADR-0036)

O bônus que liga sozinho passa a contar **só quem deixa ver**: ele liga quando todos os adultos da casa
ligaram a própria chave e detestam a tarefa. O Bruno escolheu assim em 2026-12-20. Sem isso, numa casa de
dois adultos, o bônus mostraria se o outro detesta uma tarefa de rodízio mesmo com a chave dele
desligada. A função `todos_os_adultos_detestam()` é redefinida na 0026; a definição da 0025 volta no
down.

### Consequências

- Marcas que a criança faz ficam na tabela; se a 0026 for desfeita, a policy volta a ser só de adulto
  e elas ficam visíveis só para ela.
- O APK atual não conhece as chaves: quem usa o APK antigo continua vendo só a própria marca, que é o
  padrão.

## ADR-0038 — O bônus da tarefa detestada vira ajuste da casa, e muda só com o sim de todos os adultos

**Data:** 2026-12-20 · **Status:** ✅ Aceito · **Ajusta o** [ADR-0010](#adr-0010--rodízio-com-bônus-de-pontos-para-tarefa-detestada) e o [ADR-0036](#adr-0036--o-bônus-da-tarefa-detestada-liga-sozinho-quando-todos-os-adultos-detestam)

### Contexto

O ADR-0010 deu +2 fixo a quem está da vez numa tarefa de rodízio que todo mundo detesta, e o ADR-0036
fez esse bônus ligar sozinho quando todos os adultos marcam "Detesto". Em 2026-12-20 o Bruno pediu uma
configuração para o valor do bônus e para ligar ou desligar. Logo depois pediu duas coisas a mais: uma
tela de configurações que junte todas as que o Casa já tem, e que mudar o bônus precise da aprovação de
todos os adultos, para todo mundo ter o registro de quando o valor mudou.

### Decisão

- **Um ajuste da casa**, nas colunas `casas.bonus_ativo` e `casas.bonus_pontos` (0027). A marca manual
  e a automática usam o mesmo valor.
- **Padrão: ligado, 2 pontos**, que é o +2 de antes. Nenhuma casa muda com a migration.
- **Valor de 1 a 5**, o mesmo teto do peso da tarefa. O banco repete o limite nos CHECKs.
- **Mudar é uma proposta.** Qualquer adulto propõe; quem propõe já conta como aprovado. Vale quando
  todos os adultos que moram na casa naquele momento aprovaram.
  - **Casa de um adulto só:** vale na hora, e fica no registro do mesmo jeito.
  - **Recusa:** basta um adulto recusar para a proposta acabar sem mudar nada. Quem propôs pode
    cancelar.
  - **Uma por vez:** enquanto uma proposta espera, não dá para abrir outra.
  - **Expira em 7 dias** sem decisão, e nada muda.
  - **Adulto que entra** enquanto a proposta espera também precisa aprovar. **Adulto que sai** deixa de
    ser esperado.
  - Criança não propõe, não aprova e não vê o registro; ela vê só o valor de agora, nos pontos das
    tarefas.
- **O registro** (`mudancas_do_bonus` e `aprovacoes_do_bonus`) guarda o antes e o depois, quem propôs,
  quem aprovou, quem recusou ou cancelou e quando. Todos os adultos da casa leem.
- **A RLS e o banco decidem** (ADR-0002): o `casa_app` não tem UPDATE em `casas` nem escreve no
  registro. Quatro funções `SECURITY DEFINER` fazem tudo (`propoe_`, `aprova_`, `recusa_` e
  `confere_mudanca_do_bonus`), e só a última muda o valor, quando todos aprovaram.
- **Desligado, nenhuma tarefa tem bônus**: nem a marca manual, nem a automática. A marca manual fica
  guardada e volta a valer quando ligarem de novo. Com o bônus desligado o servidor nem pergunta se
  todos os adultos detestam, então o sim ou não do ADR-0036 também deixa de sair.
- **Cada tarefa traz `valorDoBonus`**: os pontos do ajuste, ou 0 com o bônus desligado. Quem grava
  `conclusoes.pontos` continua sendo o servidor, com o valor do momento da conclusão.
- **Rotas:** `GET /api/casa/bonus` (todo morador), `GET` e `POST /api/casa/bonus/mudancas`, `POST
  /api/casa/bonus/mudancas/:id/aprovacao` e `/recusa` (só adulto).

### Tela de configurações

`Configurações`, aberta pela aba Casa, junta o que dá para ajustar:

- **Bônus da tarefa detestada** (adulto): o valor de agora, a proposta que espera (com quem já aprovou e
  quem falta) e o registro de quando mudou.
- **Suas marcas de curto e detesto** (adulto): a chave do ADR-0037, que saiu da tela de marcar.
- **Crianças** (adulto): um botão para os ajustes de cada uma, que continuam na tela dela.
- **Cor do app** (todo mundo): saiu da aba Casa.

Quando uma proposta espera o sim de um adulto, a aba Casa dele mostra um aviso com o atalho para a tela.

### Consequências

- Mudar o valor não muda pontos já ganhos: cada conclusão guarda os pontos que valeu na hora.
- O registro mostra quem aprovou e quem recusou. É o que o Bruno pediu ("para todo mundo ter o registro"),
  e é sobre uma decisão da casa, não sobre o que cada um fez; não fere o ADR-0010.
- O APK atual não conhece o ajuste e mostra o +2 no cartão. Os pontos gravados são os do servidor, então
  só o número na tela fica errado até o APK novo, e só numa casa que mudou o padrão.
- O bônus automático conta só os adultos que deixam ver as marcas (ADR-0037); com o bônus desligado,
  nem isso é consultado.

## ADR-0039 — Identificador do app vira `br.com.nossocantoapp`, antes do primeiro envio ao Play

**Data:** 2026-12-22 · **Status:** ✅ Aceito · **Substitui o identificador do** [ADR-0017](#adr-0017--distribuição-testflight-contas-da-prumoz-e-ota-de-teste)

### Contexto

O ADR-0017 trocou o identificador para `com.prumoz.casa`, com a ideia de publicar pela Prumoz. Depois
ficou claro que "Prumoz" é marca registrada de outra empresa, e o app ganhou o nome Nosso Canto. A
política do Google Play contra falsificação de identidade e uso de propriedade intelectual de terceiros
alcança o nome do pacote, e o nome do pacote não muda depois do primeiro envio ao Play. A conferência das
políticas do Play, em 2026-12-22, pôs isso como o primeiro bloqueio.

### Decisão

- **`android.package` e `ios.bundleIdentifier` passam a ser `br.com.nossocantoapp`**, antes do primeiro
  AAB e do primeiro build iOS. O Bruno escolheu a troca em 2026-12-22.
- `ID_DO_APP` (`apps/api/src/links/paginas.ts`) acompanha: é ele que vai no `assetlinks.json` e no
  `apple-app-site-association`.
- O domínio `casa.prumoz.com.br`, o esquema `casa://` e o remetente de e-mail ficam como estão neste
  passo. Trocar o domínio mexe no link do convite, no App Link e na VPS, e vem depois.

### Consequências

- O APK instalado (`com.prumoz.casa`) vira outro app, como no ADR-0017: instala o novo, apaga o velho e
  faz login de novo; os dados estão no servidor.
- O EAS guarda credencial por identificador, então o primeiro build gera um keystore novo. O SHA-256 dele
  substitui o antigo em `ANDROID_CERT_SHA256` no `.env` da VPS, senão o link do convite para de abrir o
  app. Depois do primeiro envio ao Play, entra também o SHA-256 da chave de assinatura do Play.
- O bundle ID ainda não foi registrado na Apple, então no iOS não há custo.

## ADR-0040 — Excluir a conta do adulto, no app e na web; o último adulto leva a casa

**Data:** 2026-12-22 · **Status:** ✅ Aceito · **Fecha a parte de exclusão da** decisão em aberto nº 10 · **Completa o** [ADR-0023](#adr-0023--lgpd-da-criança-autorização-do-responsável-no-cadastro-e-remover-criança)

### Contexto

O Google Play exige, para app que cria conta, um caminho para excluir a conta dentro do app e outro numa
página web, e que a exclusão leve os dados da conta. A App Store pede o mesmo (ADR-0017), e a LGPD dá ao
titular o direito à eliminação. Até aqui só existia remover criança (ADR-0023). O Bruno escolheu fazer a
exclusão em 2026-12-22, na conferência das políticas do Play.

### Decisão

- **`exclui_conta()` é a única porta**, no molde de `remove_crianca()`: SECURITY DEFINER, EXECUTE só do
  `casa_app`, e quem sai é a identidade da transação. Duas policies novas do `casa_owner`: apagar o
  próprio adulto e apagar uma casa sem nenhum morador. O `casa_app` segue sem DELETE em `moradores` e
  `casas`.
- **Com outro adulto na casa, sai só a conta.** O que é só dela vai pelas FKs em cascata; o que é da casa
  fica sem nome pelas FKs `set null` (conclusões, tarefa Fixa, `criado_por` da criança), como na remoção
  da criança.
- **O último adulto leva a casa.** Sem adulto, as crianças ficariam sem responsável e sem ninguém para
  remover os dados delas. Elas saem primeiro, cada uma com a trava do saldo (ADR-0022), e a casa leva o
  resto. Uma trava na linha da casa impede que dois adultos saindo juntos deixem a casa sem adulto.
- **A senha é pedida de novo.** No app, `POST /api/conta/exclusao` confere a senha pelo `semIdentidade`
  e só então chama a função pelo `withUser`. Senha errada é 400 `SENHA_INCORRETA`, não 401, para o app
  não confundir com sessão vencida.
- **Na web, `/excluir-conta`:** formulário HTML sem script, com e-mail, senha e uma caixa de "não tem
  volta". A rota confere a senha e assume a identidade daquela conta só naquela request. E-mail
  desconhecido, senha errada e caixa desmarcada dão a mesma página, para não dizer quem tem conta.
- No app, a tela lê a casa e diz antes qual dos dois casos vai acontecer.

### Consequências

- O `vps-edge` precisa repassar `/excluir-conta` para a API, como já faz com `/convite/`.
- O endereço `LINK_DE_EXCLUIR_CONTA` vai no campo de exclusão de dados do Play Console.
- O access token de quem saiu vale até expirar (~15 min), como no logout (ADR-0008); o refresh já some
  com as sessões.
- Uma proposta de bônus pendente deixa de esperar quem saiu na próxima conferência (ADR-0038).
- Exportação de dados e o texto da política de privacidade seguem na decisão nº 10.

## ADR-0041 — Frequência da tarefa: todo dia, alguns dias da semana ou uma vez só

**Data:** 2026-12-25 · **Status:** ✅ Aceito · **Amplia o** [ADR-0030](#adr-0030--tarefa-obrigatória-da-criança-com-dias-da-semana-e-período) · **Fecha para a recorrente o que o** [ADR-0026](#adr-0026--tarefa-única-e-prazo-feita-é-lido-das-conclusões-e-passar-do-prazo-não-faz-nada) deixou para o Épico 4

### Contexto

Toda tarefa que repete era de todo dia. "Trocar a roupa de cama" e "Compras da semana" apareciam
pendentes todo dia, e a lista virava uma dívida que nunca acaba (revisão de UX de 2026-12-22, fatia 5). O
Bruno pediu a frequência semanal em 2026-12-25, antes da publicação na loja.

### Decisão

- **`dias_da_semana` passa a servir a qualquer recorrente**, em qualquer modo, e `NULL` quer dizer todo
  dia. Era só da obrigatória (0020); a coluna é a mesma, e só os CHECKs mudam (0029). O período
  (`inicio` e `fim`) continua só da obrigatória.
- **`valeHoje` continua lido, não gravado**, no relógio da casa.
- **Fora do dia, a tarefa não some para o adulto:** desce para "Outros dias", no fim da lista, apagada e
  dizendo quando volta. Para a criança ela some, como a obrigatória já sumia.
- **Dá para fazer fora do dia.** Quem não trocou a roupa de cama no domingo troca na segunda, e quem quer
  adianta. Conta os mesmos pontos e passa a vez do rodízio. Adiantar não dispensa o dia marcado.
- **Dia que passou não vira atraso.** Nada fica pendente nem vermelho: a tarefa só espera o próximo dia.
- **O modelo da casa nasce com os dias** (`templates.ts`): louça todo dia, lixo três vezes por semana,
  roupa de cama no domingo. Continua sem dono.
- **No app a escolha é uma só:** "Todo dia", "Alguns dias" ou "Uma vez só".

### Alternativas descartadas

- **"Uma vez por semana, em qualquer dia":** exige decidir quando a semana vira e guardar estado de
  "feita nesta semana". Fica para quando alguém pedir.
- **A tarefa continuar pendente até alguém fazer:** é a lista que nunca acaba, de novo.
- **Mensal:** "Contas do mês" fica uma vez por semana no modelo da república até existir.

### Consequências

- Casas que já existem não mudam: todas as tarefas seguem de todo dia até alguém editar.
- O APK antigo mostra a tarefa de alguns dias todo dia para o adulto, como antes. Se alguém editar a
  tarefa por ele, ou usar "Quem faz o quê", ela volta a ser de todo dia. O APK novo precisa sair junto.

## ADR-0042 — Meta da semana: a casa junta pontos para uma recompensa de todo mundo

**Data:** 2026-12-25 · **Status:** ✅ Aceito · **Segue o** [ADR-0010](#adr-0010--rodízio-com-bônus-de-pontos-para-tarefa-detestada) · **Começa o** Épico 3

### Contexto

"A casa" era um número que só crescia, sem nada para comemorar junto. A revisão de UX de 2026-12-22 (fatia
6) propôs a meta coletiva do Épico 3 em versão pequena, e o Bruno a pediu em 2026-12-25, antes da
publicação na loja.

### Decisão

- **Uma meta por casa:** quantos pontos juntar na semana e uma recompensa escrita à mão ("pizza no
  sábado"). Fica em `metas_da_casa` (0030), uma linha por casa.
- **Qualquer adulto combina, troca ou tira.** Não passa pelo sim de todos, como o bônus (ADR-0038): a
  meta não muda quanto vale uma tarefa nem o saldo de ninguém.
- **Todo mundo vê a mesma barra** no topo de Tarefas, a criança também. Ela enche com a soma da casa e
  nunca diz quem pôs quanto. A tabela não tem coluna de morador, e `metaDaCasaSchema` é strict.
- **A semana vai de segunda a domingo**, no relógio da casa, e na segunda a barra recomeça com a mesma
  meta. Semana sem bater a meta não gera aviso, registro nem tela.
- **Quando enche, o cartão muda** para "A casa chegou lá!" e fica assim até domingo.
- **A meta não gasta pontos.** Eles seguem contando para a "sua parte" e para as trocas da criança.
- **Quanto já foi é lido, não gravado.** Sem job: a janela da soma anda sozinha.

### Alternativas descartadas

- **Mostrar quanto falta, ou os dias que restam:** lê como cobrança, e para a criança vira pressa.
- **Várias metas ao mesmo tempo:** uma só é o assunto da casa.
- **Dizer quanto cada um pôs:** é o pódio que o ADR-0010 proíbe.

### Consequências

- O que ficou do Épico 3 (tempo real, energia, nível e ofensiva) não entra aqui. A barra se atualiza com a
  busca de 15 segundos que a aba já faz.
- Numa casa de duas pessoas, quem olha a barra antes e depois sabe o que a outra fez. Já era assim com "A
  casa" (ADR-0010).
- O APK antigo não mostra a meta. O APK novo com o servidor antigo também não, e o resto funciona.

## ADR-0043 — Lembretes no celular: um por dia, na hora escolhida, e os pedidos das crianças juntos

**Data:** 2026-12-25 · **Status:** ✅ Aceito · **Traz do** Épico 5 a parte pequena · **Muda** a política de privacidade

### Contexto

Quem não abre o app não sabe que é a vez dele, e o adulto só vê o pedido da criança quando abre a aba. A
revisão de UX de 2026-12-22 (fatia 8) propôs um aviso por dia com horário de silêncio, mais o aviso do
pedido. O Bruno pediu em 2026-12-25, antes da publicação na loja.

### Decisão

- **Dois avisos, e só.** O lembrete do dia ("Hoje tem 3 tarefas com você.") e, para o adulto, o de pedido
  ("Tem 2 pedidos para você confirmar.").
- **Ninguém recebe sem ligar.** O convite aparece uma vez em Tarefas, depois do primeiro ponto, e a janela
  de permissão do celular só abre no "Quero". Depois disso a escolha mora em Configurações.
- **A escolha é do aparelho**, não da conta: 8h, 17h (a sugerida), 19h ou sem lembrete.
- **O lembrete conta só o que é da pessoa hoje e falta fazer.** Tarefa livre não conta. Sem nada, não sai.
- **Silêncio das 21h às 8h**, no servidor. Pedido feito à noite é avisado às 8h, se ninguém respondeu.
- **Pedidos vêm juntos**, no máximo um aviso a cada 30 minutos.
- **O texto diz quantas, nunca quais nem de quem:** ele aparece na tela bloqueada.
- **O banco reserva antes de o worker mandar** (`reserva_*`, 0031). Se o worker cai no meio, perde-se um
  aviso, e nunca saem dois. Lembrete com mais de três horas de atraso não sai.
- **Quem lê os aparelhos de todas as casas é só o `casa_auth`**, pelas funções. A contagem de tarefas roda
  como `casa_app` com a identidade de cada pessoa (ADR-0002).
- **Entrega pelo serviço de push do Expo**, que no Android usa o Firebase Cloud Messaging.
- **Sem o Firebase configurado, o app esconde os lembretes** (`extra.lembretes`). No iPhone também, até
  existir a chave da Apple.

### Alternativas descartadas

- **Agendar no próprio celular, sem servidor:** não sabe que a vez passou nem que alguém já fez, e não
  avisa o adulto do pedido.
- **Avisar a cada tarefa:** é o spam que o manifesto recusa.
- **`pg-boss` ou cron externo:** um relógio de um minuto e a reserva no banco bastam.

### Consequências

- Precisa de APK novo: `expo-notifications` é módulo nativo, e a `version` do app sobe para 0.0.2 para o
  JavaScript novo não chegar ao APK antigo. O APK antigo segue igual, sem lembretes.
- O Bruno precisa criar o projeto no Firebase e guardar a chave no Expo (passos em `apps/mobile/README.md`).
- A política de privacidade ganha o endereço de entrega e o Google, e o formulário de segurança dos dados da
  Play Store precisa dizer o mesmo.
- Se um adulto pede pela criança em "Ver como", ele também recebe o aviso daquele pedido.

## Decisões ainda em aberto

### Técnicas

| # | Pergunta | Bloqueia |
|---|---|---|
| 1 | E2E de app: Maestro × Detox (decidir junto com o `rimaai`) | Épico 6 |

Fechadas em 2026-08-28: nº 2 → [ADR-0007](#adr-0007--ota-instalado-no-bootstrap) ·
nº 3 → [ADR-0009](#adr-0009--formulários-com-react-hook-form-e-zod) ·
nº 4 → [ADR-0008](#adr-0008--refresh-token-no-épico-1).
Fechada em 2026-10-26: nº 5 → [ADR-0014](#adr-0014--produção-na-vps-do-improvisa-ai-atrás-do-vps-edge)
(backup só na VPS, como risco aceito).

### Produto (do manifesto §9)

| # | Pergunta | Bloqueia |
|---|---|---|
| 8 | Modelo de negócio sustentável | Épico 6 |
| 10 | Exportação de dados (LGPD). A exclusão da conta saiu no [ADR-0040](#adr-0040--excluir-a-conta-do-adulto-no-app-e-na-web-o-último-adulto-leva-a-casa); a política de privacidade e os termos de uso moram em `apps/api/src/links/textosLegais.ts`, servidos em `/privacidade` e `/termos` | Épico 6 |

Fechadas em 2026-08-28: nº 6 → [ADR-0011](#adr-0011--pulso-semanal-só-de-humor) ·
nº 7 → [ADR-0010](#adr-0010--rodízio-com-bônus-de-pontos-para-tarefa-detestada) ·
nº 9 → **criador da Fase 0** é a primeira tela a prototipar (é o portão de retenção do §2.3 e o que o
Épico 1 entrega; registrado no roadmap, não vira ADR).
Fechada em 2026-12-16: nº 11 → [ADR-0021](#adr-0021--lista-de-compras-simples-antes-do-realtime-uma-lista-por-lugar)
(atalho no topo da aba Tarefas, provisório até o Figma).
