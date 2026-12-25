import {
  boolean,
  date,
  index,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  uniqueIndex,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'

/**
 * Fonte da verdade do schema (ADR-0005). O `.sql` sai do `drizzle-kit generate`;
 * policy, GRANT e `down.sql` são escritos à mão ao lado dele.
 *
 * Épico 1, leva 1: identidade (ADR-0012), credencial e sessões (ADR-0008,
 * ADR-0013). As tabelas sensíveis (frustração/aspiração/pulso) NÃO nascem aqui
 * de propósito — o DDL delas chega no Épico 4, junto com quem escreve nelas
 * (decisão registrada no roadmap: tabela fantasma envelhece errado).
 */

/**
 * Cada tipo tem um template de tarefas que o backend semeia ao criar a casa
 * (Épico 1, story 6). Tipo novo aqui sem template correspondente é casa
 * nascendo vazia — os dois andam juntos, no mesmo PR (ver contracts/casa.ts).
 */
export const tipoDeCasa = pgEnum('tipo_de_casa', ['casal', 'republica', 'familia'])

/**
 * Adulto ou criança (ADR-0019). A criança é moradora de verdade — tem tarefas,
 * pontos e vê a casa —, mas não muda a casa: criar, editar e apagar tarefa e
 * convidar são de adulto, e o que ela conclui vira pedido até um adulto
 * confirmar. Quem barra é a policy (`papel_atual()`, 0009), não o handler.
 */
export const papelMorador = pgEnum('papel_morador', ['adulto', 'crianca'])

export const casas = pgTable('casas', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull(),
  tipo: tipoDeCasa('tipo').notNull(),
  criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  /**
   * O bônus da tarefa detestada (ADR-0010, ADR-0036) como ajuste da casa
   * (ADR-0038): ligado ou não, e quantos pontos vale. Os padrões são o +2 fixo
   * de antes. O casa_app não muda estas colunas: só `confere_mudanca_do_bonus()`
   * (0027), quando todos os adultos aprovaram. O CHECK `bonus_de_1_a_5` é à mão.
   */
  bonusAtivo: boolean('bonus_ativo').notNull().default(true),
  bonusPontos: smallint('bonus_pontos').notNull().default(2),
})

export const moradores = pgTable(
  'moradores',
  {
    /** Mesmo uuid que vira `app.current_user_id` na transação (ADR-0002). */
    id: uuid('id').primaryKey().defaultRandom(),
    /**
     * Nullable de propósito: no register a conta nasce ANTES de existir casa
     * (Fase 0, ramo do criador). Uma casa por conta no v1 (ADR-0012) — por isso
     * a coluna mora aqui e não numa tabela de vínculo.
     */
    casaId: uuid('casa_id').references(() => casas.id),
    apelido: text('apelido').notNull(),
    /** Token de cor do design system, não `#hex` — ver casa-ux-ui. */
    cor: text('cor').notNull(),
    /**
     * Normalizado (trim + minúsculas) no contract ANTES de chegar aqui.
     * Nullable só para criança (ADR-0019): ela entra por código de pareamento,
     * sem e-mail nem senha. O CHECK `email_so_falta_para_crianca` (0009, à mão)
     * mantém o e-mail obrigatório para adulto.
     */
    email: text('email').unique(),
    /** Nullable: conta social (Google/Apple) não tem senha local (ADR-0003). */
    hashSenha: text('hash_senha'),
    googleSub: text('google_sub').unique(),
    /**
     * Apple Sign In só entra no Épico 6 (exige conta paga + build iOS), mas a
     * coluna nasce agora para não virar migration de identidade depois.
     */
    appleSub: text('apple_sub').unique(),
    /** O token de 24 h é gerado no Épico 1; o TRANSPORTE do e-mail é Épico 0b. */
    emailVerificadoEm: timestamp('email_verificado_em', { withTimezone: true }),
    /** Default `adulto`: toda conta que já existe é de adulto, e o register continua criando adulto. */
    papel: papelMorador('papel').notNull().default('adulto'),
    /**
     * O adulto mostra o próprio "Curto" e "Detesto" aos outros adultos da casa
     * (ADR-0037). Cada um decide sobre as próprias marcas; nasce desligado.
     */
    mostraPreferencias: boolean('mostra_preferencias').notNull().default(false),
    /**
     * O adulto que cadastrou a criança (`cria_crianca()`, 0009). NULL em conta
     * de adulto. `set null`: apagar a conta de quem cadastrou não apaga a criança.
     */
    criadoPor: uuid('criado_por').references((): AnyPgColumn => moradores.id, { onDelete: 'set null' }),
    /**
     * Quando o adulto que cadastrou declarou ser responsável pela criança e
     * autorizou o cadastro (LGPD art. 14, ADR-0023). `cria_crianca()` grava
     * `now()` e recusa cadastro sem a declaração (0015, à mão). NULL em conta
     * de adulto e em criança cadastrada antes do aviso existir.
     */
    responsavelAutorizouEm: timestamp('responsavel_autorizou_em', { withTimezone: true }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (tabela) => [
    // A policy "mesma casa" (ADR-0012) filtra por casa_id em toda leitura.
    index('moradores_casa_id_idx').on(tabela.casaId),
  ],
)

/**
 * Refresh tokens com rotação (ADR-0008). Uma linha por refresh emitido; a
 * "sessão" do ponto de vista do usuário é a FAMÍLIA, não a linha.
 */
export const sessoes = pgTable(
  'sessoes',
  {
    /**
     * O `jti` do refresh token assinado — PK natural. Sem defaultRandom: quem
     * gera o id é quem assina o JWT, e o banco só registra; um default aqui
     * abriria espaço para linha órfã que nenhum token consegue referenciar.
     */
    jti: uuid('jti').primaryKey(),
    /** Cascade: exclusão de conta (LGPD, Épico 6) leva as sessões junto. */
    moradorId: uuid('morador_id')
      .notNull()
      .references(() => moradores.id, { onDelete: 'cascade' }),
    /**
     * Cadeia de rotação: o login abre uma família e cada refresh herda o id.
     * Reuso detectado fora da janela de graça revoga TODAS as linhas da
     * família numa query só — sem precisar caminhar a cadeia token a token.
     */
    familiaId: uuid('familia_id').notNull(),
    /**
     * O sucessor emitido na rotação. Com `consumida_em`, viabiliza a janela de
     * graça de ~30 s: reuso logo após o consumo devolve o MESMO par sucessor
     * (relido por este ponteiro) em vez de revogar a família — dois requests
     * paralelos com o mesmo refresh não deslogam ninguém. `set null` para o
     * worker de limpeza poder apagar expirados sem ordem obrigatória.
     */
    substituidaPor: uuid('substituida_por').references((): AnyPgColumn => sessoes.jti, {
      onDelete: 'set null',
    }),
    /**
     * Quando o refresh foi usado na rotação. Consumo é o caminho FELIZ; o
     * sinal de vazamento é reuso de token já consumido além da graça — por
     * isso é timestamp, não boolean: a janela se mede contra ele.
     */
    consumidaEm: timestamp('consumida_em', { withTimezone: true }),
    /** Vida do refresh (30–90 d). Indexado para a limpeza do worker de cron. */
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
    /**
     * Revogação explícita (logout, revogação de família). Separado de
     * `consumida_em` porque consumo é rotação normal e revogação é
     * encerramento — colapsar os dois esconderia o próprio sinal de reuso.
     */
    revogadaEm: timestamp('revogada_em', { withTimezone: true }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (tabela) => [
    index('sessoes_familia_id_idx').on(tabela.familiaId),
    index('sessoes_expira_em_idx').on(tabela.expiraEm),
  ],
)

/**
 * Blocklist de `jti` de ACCESS token (ADR-0003, delta 2 — Postgres no lugar do
 * Redis do improvisa-ai). Linha existe = token revogado antes de expirar
 * (logout). TTL implícito: o worker de cron apaga o que passou de `expira_em`.
 */
export const revokedTokens = pgTable(
  'revoked_tokens',
  {
    jti: uuid('jti').primaryKey(),
    /** Igual ao `exp` do access revogado: depois disso a linha é lixo coletável. */
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
  },
  (tabela) => [index('revoked_tokens_expira_em_idx').on(tabela.expiraEm)],
)

/**
 * Os três modos do manifesto §4: Rodízio gira entre moradores, Fixo tem dono,
 * Aberta qualquer um pega (é o filtro "Livres").
 */
export const modoDeTarefa = pgEnum('modo_de_tarefa', ['rodizio', 'fixo', 'aberta'])

/**
 * Se a tarefa volta (louça) ou acontece uma vez (buscar o celular no
 * conserto). Espelha `recorrenciaDeTarefaSchema` (contrato).
 */
export const recorrenciaDeTarefa = pgEnum('recorrencia_de_tarefa', ['recorrente', 'unica'])

/**
 * Tarefas da casa — semeadas pelo template ao criar a casa (Épico 1, story 6)
 * e, a partir do Épico 2, criadas e divididas pelas pessoas.
 *
 * Os defaults não são conveniência: são o que o template semeia. Tarefa nasce
 * `aberta` e sem responsável porque atribuir dono na Fase 0 transforma o
 * primeiro minuto do app numa divisão que ninguém combinou (templates.ts);
 * nasce `medio` porque é o único peso que não afirma nada.
 *
 * O que continua fora: `criado_por` (nenhum fluxo lê autoria de tarefa) e
 * qualquer coluna de conclusão — concluir é EVENTO, na tabela `conclusoes`
 * (decisão de escopo 1). Tarefa doméstica é recorrente por natureza: a louça
 * de hoje não "termina" a louça.
 */
export const tarefas = pgTable(
  'tarefas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Cascade: casa apagada não deixa tarefa órfã que policy nenhuma alcança. */
    casaId: uuid('casa_id')
      .notNull()
      .references(() => casas.id, { onDelete: 'cascade' }),
    titulo: text('titulo').notNull(),
    /**
     * Peso de esforço em estrelas, de 1 a 5 (ADR-0027) — degraus, não número
     * livre (decisão de escopo 2 do Épico 2): quem digita "7" numa tarefa e
     * "3" na outra está negociando placar com quem mora junto. O CHECK
     * `peso_de_1_a_5` (0017, à mão) guarda os degraus. Vira pontos no
     * servidor (uma estrela, um ponto), nunca no cliente.
     */
    peso: smallint('peso').notNull().default(2),
    modo: modoDeTarefa('modo').notNull().default('aberta'),
    /**
     * Quem está da vez (Rodízio) ou o dono (Fixo). NULL em Aberta — o CHECK
     * `tarefa_aberta_sem_responsavel` (migration 0006, à mão) garante que
     * uma tarefa "que qualquer um pega" não tem alguém de posse dela.
     *
     * Nullable também em Rodízio/Fixo, de propósito: a FK é `set null`, e
     * uma conta apagada (LGPD, Épico 6) não pode falhar por deixar tarefa
     * sem ninguém. A rotação trata NULL como "começa do primeiro".
     *
     * A policy (0006) recusa responsável de OUTRA casa — no banco, não no
     * handler.
     */
    responsavelId: uuid('responsavel_id').references(() => moradores.id, {
      onDelete: 'set null',
    }),
    /**
     * Marcação MANUAL de "todo mundo detesta" (ADR-0010) — atributo da tarefa,
     * nunca da pessoa, é o que preserva a ausência de atribuição. Vale +2 a
     * quem está da vez, e só em Rodízio: o CHECK `bonus_so_em_rodizio` (0006)
     * impede que o bônus vire aumento permanente do dono (Fixo) ou corrida
     * por pontos (Aberta). No Épico 4 passa a ser derivada das preferências.
     */
    bonusDetestada: boolean('bonus_detestada').notNull().default(false),
    /**
     * Recorrente é o que sempre foi: concluir não termina a tarefa. Única sai
     * da lista depois da primeira conclusão — e isso é LIDO de `conclusoes`
     * (existe uma linha para esta tarefa?), não gravado aqui: a tarefa
     * continua sem coluna de "feita", e concluir continua sendo evento
     * (ADR-0026).
     */
    recorrencia: recorrenciaDeTarefa('recorrencia').notNull().default('recorrente'),
    /**
     * Até quando (data e hora) uma tarefa única tem de ser feita. Só existe
     * em tarefa única — o CHECK `prazo_so_em_tarefa_unica` (0016, à mão);
     * prazo de recorrente depende de frequência, que é Épico 4. Passar do
     * prazo não muda nada no banco: o app só mostra que passou.
     */
    prazo: timestamp('prazo', { withTimezone: true }),
    /**
     * Obrigatória da criança (ADR-0030): a tarefa Fixa e recorrente que ela
     * TEM de fazer nos dias escolhidos. Fora disso a tarefa é opcional, o
     * "mais pontos". Os CHECKs `obrigatoria_*` (0020, à mão) amarram a forma;
     * que o responsável seja criança é o serviço que confere (CHECK não lê
     * outra tabela).
     */
    obrigatoria: boolean('obrigatoria').notNull().default(false),
    /**
     * Dias da semana em que a tarefa acontece, 0 = domingo a 6 = sábado (o
     * `extract(dow ...)` do Postgres). NULL é todo dia (ADR-0041). Só em
     * recorrente e nunca vazio: o CHECK `dias_so_em_recorrente` (0029, à mão).
     * A obrigatória tem sempre os dias escritos (`obrigatoria_tem_dias`).
     */
    diasDaSemana: smallint('dias_da_semana').array(),
    /** Primeiro e último dia em que a obrigatória vale, no relógio da casa. Os dois são opcionais. */
    inicio: date('inicio', { mode: 'string' }),
    fim: date('fim', { mode: 'string' }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  // Toda leitura de tarefa é escopada por casa (`casa_atual()`), então este
  // índice é o caminho da consulta, não otimização especulativa. "Minhas"
  // filtra por responsável DENTRO da casa — poucas linhas, sem índice próprio.
  (tabela) => [index('tarefas_casa_id_idx').on(tabela.casaId)],
)

/**
 * Conclusões — o evento "alguém fez esta tarefa", append-only.
 *
 * `pontos` é FOTO do momento (peso + bônus quando concluiu), não referência à
 * tarefa: mudar o peso da louça depois não reescreve o passado de quem já a
 * lavou. Calculado no servidor; o valor que o cliente mandar é ignorado.
 *
 * `casa_id` é redundante com `tarefas.casa_id` de propósito: é o predicado da
 * policy (`casa_id = casa_atual()`, ADR-0012) e o caminho da agregação de
 * "total da casa" — sem join com uma tabela que também está sob RLS.
 *
 * `morador_id` é `set null`, não cascade: a conta que sai (LGPD, Épico 6)
 * deixa a contribuição no coletivo, sem nome. O total da casa não encolhe
 * porque alguém foi embora — é a única leitura consistente com "coletivo
 * acima de individual".
 *
 * > [!danger] Esta tabela tem pontos POR PESSOA — matéria-prima de pódio.
 * > Ela alimenta duas leituras e nada mais: "sua parte" (a soma das MINHAS
 * > linhas) e o total da casa. Query que agrupa por `morador_id` e ordena é
 * > ranking mesmo sem tela (ADR-0010); a guarda é teste (story 8), não review.
 */
export const conclusoes = pgTable(
  'conclusoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Cascade: tarefa apagada leva o histórico dela — não há o que ler sem ela. */
    tarefaId: uuid('tarefa_id')
      .notNull()
      .references(() => tarefas.id, { onDelete: 'cascade' }),
    casaId: uuid('casa_id')
      .notNull()
      .references(() => casas.id, { onDelete: 'cascade' }),
    moradorId: uuid('morador_id').references(() => moradores.id, { onDelete: 'set null' }),
    pontos: smallint('pontos').notNull(),
    /**
     * O pedido da criança que esta conclusão confirma (ADR-0019), ou NULL quando
     * um adulto concluiu por si. Único: um pedido aprovado vira UMA conclusão.
     * A policy de INSERT (0011) só aceita `morador_id` de outra pessoa quando o
     * pedido foi aprovado por quem está gravando.
     */
    pedidoId: uuid('pedido_id')
      .unique()
      .references((): AnyPgColumn => pedidos.id, { onDelete: 'set null' }),
    concluidaEm: timestamp('concluida_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (tabela) => [
    // As duas leituras que a tabela serve: total da casa (prefixo) e "sua
    // parte" (casa + morador). Um índice só por morador_id não existe de
    // propósito — não há leitura de "as linhas de fulano" fora da própria casa.
    index('conclusoes_casa_id_morador_id_idx').on(tabela.casaId, tabela.moradorId),
    // Cascade da tarefa e "última conclusão desta tarefa" (rotação).
    index('conclusoes_tarefa_id_idx').on(tabela.tarefaId),
  ],
)

/**
 * Convites por código curto — o ramo *tem convite* da Fase 0.
 *
 * O código é a PK: não há uuid além dele, porque não existe nada que aponte
 * para um convite. Uma coluna de id seria identificador sem referência, e o
 * código já é único por construção (32^6 e uso único).
 *
 * Uso único e não contador de vagas: convite é para UMA pessoa, e "quantas
 * vezes ainda dá para usar" é estado que só faz sentido quando a casa tiver
 * papéis — o que não é o v1 (ADR-0012). Reenviar é gerar outro.
 *
 * Sem `usado_por` e sem `revogado_em`: nenhum fluxo lê os dois. Cancelar
 * convite e "quem entrou por qual código" chegam junto com a tela que os
 * mostra — coluna sem fluxo envelhece errado, a mesma regra que manteve
 * frustração e aspiração fora do schema.
 */
export const convites = pgTable(
  'convites',
  {
    /** Normalizado pelo contrato (maiúsculo, sem separador) antes de chegar. */
    codigo: text('codigo').primaryKey(),
    /** Cascade: casa apagada não deixa convite que abriria porta para o nada. */
    casaId: uuid('casa_id')
      .notNull()
      .references(() => casas.id, { onDelete: 'cascade' }),
    /**
     * Quem convidou. Cascade pelo mesmo motivo do `casa_id`: conta apagada
     * (LGPD, Épico 6) não deixa convite vivo emitido por ninguém.
     */
    criadoPor: uuid('criado_por')
      .notNull()
      .references(() => moradores.id, { onDelete: 'cascade' }),
    /**
     * Validade curta é metade da proteção do código (a outra é o rate limit
     * do aceite): reduz a janela em que um código vazado — print, conversa
     * arquivada — ainda abre a casa.
     */
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
    /** Timestamp e não boolean: "quando" responde suporte, "se" não. */
    usadoEm: timestamp('usado_em', { withTimezone: true }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  // Toda leitura por casa_app é escopada por casa (`casa_atual()`); a busca
  // pelo código é PK e não precisa de índice.
  (tabela) => [index('convites_casa_id_idx').on(tabela.casaId)],
)

/**
 * O que a criança pode pedir em troca dos pontos dela (ADR-0022): uma atividade
 * de que ela gosta, com um custo em pontos e, se for o caso, um tempo ("1 h de
 * TV"; "andar de bicicleta" não tem tempo, é só a permissão). Vale para todas as
 * crianças da casa. Só adulto cadastra e muda.
 *
 * Remover não apaga a linha (0019): o pedido de troca aponta para ela e é o
 * histórico do saldo. Remover marca `removida_em`, tira a recompensa das duas
 * listas e a fecha para edição; desativar só a tira da lista da criança.
 *
 * Sem coluna de morador: a recompensa é da casa, não de quem cadastrou.
 */
export const recompensas = pgTable(
  'recompensas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    casaId: uuid('casa_id')
      .notNull()
      .references(() => casas.id, { onDelete: 'cascade' }),
    titulo: text('titulo').notNull(),
    /**
     * Minutos de atividade que a troca libera (5 a 240, CHECK em 0014). Nulo é
     * recompensa sem tempo, só a permissão (0019).
     */
    minutos: smallint('minutos'),
    /** Pontos que a troca custa (1 a 500, CHECK em 0014). */
    custo: smallint('custo').notNull(),
    ativa: boolean('ativa').notNull().default(true),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    /** Quando um adulto removeu (0019). Removida é sempre inativa (CHECK). */
    removidaEm: timestamp('removida_em', { withTimezone: true }),
  },
  (tabela) => [index('recompensas_casa_id_idx').on(tabela.casaId)],
)

export const tipoDePedido = pgEnum('tipo_de_pedido', ['concluir_tarefa', 'trocar_recompensa'])

export const estadoDePedido = pgEnum('estado_de_pedido', ['pendente', 'aprovado', 'recusado'])

/**
 * Os ajustes de UMA criança, que um adulto da casa configura (ADR-0031).
 * Sem linha, nada é limitado: é o padrão de toda criança.
 *
 * `limite_diario`: quantos pontos ela pode gastar em trocas num dia, contando
 * as liberadas e as que esperam um adulto. Nulo é sem limite. Quem confere é o
 * trigger `saldo_cobre_a_troca` (0021), no pedido e na liberação.
 *
 * Cascade nos dois lados: remover a criança (ADR-0023) ou a casa leva os
 * ajustes junto.
 */
export const ajustesDaCrianca = pgTable('ajustes_da_crianca', {
  criancaId: uuid('crianca_id')
    .primaryKey()
    .references(() => moradores.id, { onDelete: 'cascade' }),
  casaId: uuid('casa_id')
    .notNull()
    .references(() => casas.id, { onDelete: 'cascade' }),
  limiteDiario: smallint('limite_diario'),
  /** ADR-0032: quando o saldo zera — 'mes', 'semana' ou 'nunca' (CHECK em 0022). */
  zeraEm: text('zera_em').notNull().default('mes'),
  /** Dia do mês (1 a 31) ou da semana (0 = domingo); nulo com 'nunca'. */
  zeraNoDia: smallint('zera_no_dia').default(1),
  /** ADR-0037: os adultos veem o curto e detesto da criança. Um adulto decide; nasce desligado. */
  adultosVeemPreferencias: boolean('adultos_veem_preferencias').notNull().default(false),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * O que a criança fez ou quer, e espera um adulto confirmar (ADR-0019): concluir
 * uma tarefa ou trocar pontos por uma recompensa (ADR-0022). O CHECK
 * `pedido_tem_o_alvo_do_tipo` (0014) amarra cada tipo às colunas dele.
 *
 * Sem DELETE para ninguém: pedido recusado fica como histórico, e é o estado
 * `recusado` que libera a criança a pedir de novo no mesmo dia.
 */
export const pedidos = pgTable(
  'pedidos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    casaId: uuid('casa_id')
      .notNull()
      .references(() => casas.id, { onDelete: 'cascade' }),
    criancaId: uuid('crianca_id')
      .notNull()
      .references(() => moradores.id, { onDelete: 'cascade' }),
    tipo: tipoDePedido('tipo').notNull(),
    /** Cascade: tarefa apagada leva os pedidos dela, como leva as conclusões. */
    tarefaId: uuid('tarefa_id').references(() => tarefas.id, { onDelete: 'cascade' }),
    /**
     * Só em troca (ADR-0022). Sem cascade nem `set null`: recompensa não se
     * apaga (não há DELETE; remover só marca `removida_em`), e o pedido
     * aprovado é o histórico do saldo.
     */
    recompensaId: uuid('recompensa_id').references(() => recompensas.id),
    /**
     * Pontos e minutos copiados da recompensa no pedido: mudar o preço depois
     * não muda a troca. Minutos nulos: a recompensa não tinha tempo (0019).
     */
    custo: smallint('custo'),
    minutos: smallint('minutos'),
    estado: estadoDePedido('estado').notNull().default('pendente'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    /** `set null`: apagar a conta de quem decidiu não desfaz a decisão. */
    decididoPor: uuid('decidido_por').references(() => moradores.id, { onDelete: 'set null' }),
    decididoEm: timestamp('decidido_em', { withTimezone: true }),
    /**
     * O dia do pedido no fuso da casa, para o índice de "um pedido por tarefa
     * por dia". Fuso fixo de São Paulo enquanto a casa não tem fuso próprio.
     */
    dia: date('dia', { mode: 'string' })
      .notNull()
      .generatedAlwaysAs(sql`(("criado_em" AT TIME ZONE 'America/Sao_Paulo'))::date`),
  },
  (tabela) => [
    index('pedidos_casa_id_estado_idx').on(tabela.casaId, tabela.estado),
    uniqueIndex('pedidos_uma_conclusao_por_dia')
      .on(tabela.tarefaId, tabela.criancaId, tabela.dia)
      .where(sql`"estado" <> 'recusado' AND "tipo" = 'concluir_tarefa'`),
    index('pedidos_crianca_id_tipo_idx').on(tabela.criancaId, tabela.tipo),
  ],
)

/**
 * O tempo de uma troca liberada, usado em pedaços (ADR-0034): cada linha é um
 * "Começar" até o "Pausar". O que resta é sempre os minutos do pedido menos a
 * soma dos pedaços — não há coluna de tempo restante para divergir.
 *
 * Quem conta o tempo é o relógio do banco: `inicio`, `ate` e `fim` são
 * escritos pelo trigger de 0023, nunca pelo app. `ate` é quando o pedaço acaba
 * sozinho (o começo mais o que restava), então uma troca que ninguém pausou
 * para de contar no fim do tempo sem precisar de job. `fim` nulo: rodando.
 *
 * Recompensa sem tempo ("andar de bicicleta") tem um pedaço só, de duração
 * zero: é o "Usei".
 */
export const usosDaTroca = pgTable(
  'usos_da_troca',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    casaId: uuid('casa_id')
      .notNull()
      .references(() => casas.id, { onDelete: 'cascade' }),
    /** Cascade: a troca sai com a criança (remover criança, 0015), e o uso junto. */
    pedidoId: uuid('pedido_id')
      .notNull()
      .references(() => pedidos.id, { onDelete: 'cascade' }),
    inicio: timestamp('inicio', { withTimezone: true }).notNull().defaultNow(),
    ate: timestamp('ate', { withTimezone: true }).notNull().defaultNow(),
    fim: timestamp('fim', { withTimezone: true }),
  },
  (tabela) => [
    index('usos_da_troca_pedido_id_idx').on(tabela.pedidoId),
    uniqueIndex('usos_da_troca_um_rodando').on(tabela.pedidoId).where(sql`"fim" IS NULL`),
  ],
)

/**
 * Código de uso único que liga o aparelho da criança à conta dela (ADR-0019).
 * Quem gera é um adulto da casa; quem usa é o aparelho, sem e-mail nem senha.
 *
 * O código não fica guardado, só o hash: a tabela não serve para ler código de
 * ninguém. casa_app só INSERE (sem SELECT), e quem procura pelo hash e marca o
 * uso é `pareia_crianca()` (0010), chamada pelo casa_auth.
 */
export const pareamentos = pgTable(
  'pareamentos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    casaId: uuid('casa_id')
      .notNull()
      .references(() => casas.id, { onDelete: 'cascade' }),
    /** Cascade: criança apagada não deixa código que abriria sessão para ninguém. */
    criancaId: uuid('crianca_id')
      .notNull()
      .references(() => moradores.id, { onDelete: 'cascade' }),
    /** sha-256 em hex do código já normalizado pelo contrato. */
    codigoHash: text('codigo_hash').notNull(),
    /**
     * 15 minutos, decididos pelo banco: casa_app não tem INSERT nesta coluna,
     * então ninguém emite código que vale mais do que isso.
     */
    expiraEm: timestamp('expira_em', { withTimezone: true })
      .notNull()
      .default(sql`now() + interval '15 minutes'`),
    usadoEm: timestamp('usado_em', { withTimezone: true }),
    criadoPor: uuid('criado_por')
      .notNull()
      .references(() => moradores.id, { onDelete: 'cascade' }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (tabela) => [index('pareamentos_codigo_hash_idx').on(tabela.codigoHash)],
)

/**
 * Recuperação de senha (ADR-0020): um código de 6 números que vai por e-mail,
 * vale 15 minutos, aceita 5 palpites e serve uma vez só.
 *
 * Código digitado, e não link: o app ainda não abre link direto (story 13b), e
 * um link que só funciona no navegador obrigaria uma página web de redefinição
 * que o projeto não tem. Seis números se digitam olhando o e-mail no mesmo
 * celular.
 */
export const recuperacoesDeSenha = pgTable(
  'recuperacoes_senha',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Cascade: conta apagada não deixa código que redefiniria senha de ninguém. */
    moradorId: uuid('morador_id')
      .notNull()
      .references(() => moradores.id, { onDelete: 'cascade' }),
    /** sha-256 em hex do código. O código em claro só existe no e-mail. */
    codigoHash: text('codigo_hash').notNull(),
    /**
     * 15 minutos, decididos pelo banco: casa_auth não tem INSERT nesta coluna,
     * então nem um bug na API emite código que vale mais do que isso.
     */
    expiraEm: timestamp('expira_em', { withTimezone: true })
      .notNull()
      .default(sql`now() + interval '15 minutes'`),
    /** Preenchido quando o código troca a senha OU quando um pedido novo o substitui. */
    usadoEm: timestamp('usado_em', { withTimezone: true }),
    /**
     * Palpites errados. Com 6 números há um milhão de códigos; 5 palpites por
     * código dão 1 chance em 200 mil, e o rate limit da rota fecha o resto.
     */
    tentativas: smallint('tentativas').notNull().default(0),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (tabela) => [index('recuperacoes_senha_morador_id_idx').on(tabela.moradorId)],
)

/**
 * Código de confirmação de e-mail (ADR-0025). O desenho é o de
 * `recuperacoes_senha`: só o hash, validade e contador decididos pelo banco.
 */
export const verificacoesEmail = pgTable(
  'verificacoes_email',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Cascade: conta apagada leva junto o código. */
    moradorId: uuid('morador_id')
      .notNull()
      .references(() => moradores.id, { onDelete: 'cascade' }),
    /** sha-256 em hex do código. O código em claro só existe no e-mail. */
    codigoHash: text('codigo_hash').notNull(),
    /**
     * 24 horas (ADR-0003), decididas pelo banco. Mais longo que o da senha
     * porque a pessoa pode confirmar no dia seguinte, e a rota exige estar
     * logado: quem palpita já é dono da conta.
     */
    expiraEm: timestamp('expira_em', { withTimezone: true })
      .notNull()
      .default(sql`now() + interval '24 hours'`),
    /** Preenchido quando o código confirma o e-mail OU quando um pedido novo o substitui. */
    usadoEm: timestamp('usado_em', { withTimezone: true }),
    /** Palpites errados; 5 matam o código, como na recuperação. */
    tentativas: smallint('tentativas').notNull().default(0),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (tabela) => [index('verificacoes_email_morador_id_idx').on(tabela.moradorId)],
)

/**
 * Lista de compras por lugar (ADR-0021): "Mercado", "Padaria". Pode apontar
 * para uma tarefa da casa; terminar a lista oferece concluir essa tarefa, e o
 * ponto continua vindo só dela (ADR-0015).
 *
 * Sem coluna de morador, de propósito: nem a lista nem o item sabem quem os
 * criou ou comprou, então não existe consulta que conte item por pessoa (§2,
 * regra 1). A guarda `compras-sem-autoria` reprova quem acrescentar uma.
 */
export const listasDeCompra = pgTable(
  'listas_de_compra',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    casaId: uuid('casa_id')
      .notNull()
      .references(() => casas.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    /** `set null`: apagar a tarefa desfaz a ligação, não a lista. */
    tarefaId: uuid('tarefa_id').references(() => tarefas.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (tabela) => [
    index('listas_de_compra_casa_id_idx').on(tabela.casaId),
    /** Duas "Padaria" na mesma casa seriam duas idas para o mesmo lugar. */
    uniqueIndex('listas_de_compra_nome_por_casa').on(tabela.casaId, sql`lower(${tabela.nome})`),
  ],
)

/**
 * Item de uma lista. `compradoEm` preenchido é "já comprado"; voltar a NULL
 * devolve o item para a lista (o pão de todo dia). Limpar comprados apaga.
 */
export const itensDeCompra = pgTable(
  'itens_de_compra',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    casaId: uuid('casa_id')
      .notNull()
      .references(() => casas.id, { onDelete: 'cascade' }),
    listaId: uuid('lista_id')
      .notNull()
      .references(() => listasDeCompra.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    /** Texto livre ("2 kg", "1 pacote"): ninguém faz conta com ela. */
    quantidade: text('quantidade'),
    compradoEm: timestamp('comprado_em', { withTimezone: true }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (tabela) => [index('itens_de_compra_lista_id_idx').on(tabela.listaId)],
)

/**
 * O que cada pessoa acha de uma tarefa (Épico 4, fatia 1 do plano "curte e
 * detesta"): `curto` ou `detesto`. "Tanto faz" é não ter linha — tarefa sem
 * marca nunca conta como detestada.
 *
 * Esta é a primeira tabela com dado de uma pessoa sobre a casa, e por isso a
 * regra mora na policy (0024), não no handler: cada um lê, grava e apaga SÓ a
 * própria linha. `morador_id` existe para o `WHERE`, nunca para sair numa
 * resposta — nem para quem mora junto (manifesto §2.2). O que o resto do app
 * vai saber, na fatia do bônus, é um sim ou não por tarefa, sem contagem.
 *
 * Por enquanto só adulto marca (a policy de INSERT exige `papel_atual()`).
 * Cascade nas três FKs: a marca sai com a tarefa, com a pessoa (remover
 * criança, apagar conta) e com a casa.
 */
export const preferencias = pgTable(
  'preferencias',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    casaId: uuid('casa_id')
      .notNull()
      .references(() => casas.id, { onDelete: 'cascade' }),
    moradorId: uuid('morador_id')
      .notNull()
      .references(() => moradores.id, { onDelete: 'cascade' }),
    tarefaId: uuid('tarefa_id')
      .notNull()
      .references(() => tarefas.id, { onDelete: 'cascade' }),
    /** 'curto' ou 'detesto' (CHECK `valor_curto_ou_detesto`, 0024). */
    valor: text('valor').notNull(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (tabela) => [uniqueIndex('preferencias_uma_por_tarefa').on(tabela.moradorId, tabela.tarefaId)],
)

/**
 * Cada proposta de mudar o bônus da casa (ADR-0038), com o antes e o depois.
 * Mudar o bônus precisa do sim de todos os adultos, e esta tabela é o registro
 * de quando e como mudou. Ninguém escreve direto: as funções de 0027
 * (`propoe_`, `aprova_`, `recusa_` e `confere_mudanca_do_bonus`) fazem tudo, e
 * a policy deixa só os adultos da casa lerem. CHECKs, a policy e o índice de
 * uma pendente por casa são escritos à mão.
 */
export const mudancasDoBonus = pgTable(
  'mudancas_do_bonus',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    casaId: uuid('casa_id')
      .notNull()
      .references(() => casas.id, { onDelete: 'cascade' }),
    propostaPor: uuid('proposta_por').references(() => moradores.id, { onDelete: 'set null' }),
    deAtivo: boolean('de_ativo').notNull(),
    dePontos: smallint('de_pontos').notNull(),
    ativo: boolean('ativo').notNull(),
    pontos: smallint('pontos').notNull(),
    /** pendente, aprovada, recusada, cancelada ou expirada (CHECK `estado_da_mudanca`). */
    estado: text('estado').notNull().default('pendente'),
    criadaEm: timestamp('criada_em', { withTimezone: true }).notNull().defaultNow(),
    decididaEm: timestamp('decidida_em', { withTimezone: true }),
    decididaPor: uuid('decidida_por').references(() => moradores.id, { onDelete: 'set null' }),
  },
  (tabela) => [index('mudancas_do_bonus_casa_id_idx').on(tabela.casaId)],
)

/** O sim de cada adulto a uma mudança do bônus (ADR-0038). Um por adulto e mudança. */
export const aprovacoesDoBonus = pgTable(
  'aprovacoes_do_bonus',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    mudancaId: uuid('mudanca_id')
      .notNull()
      .references(() => mudancasDoBonus.id, { onDelete: 'cascade' }),
    casaId: uuid('casa_id')
      .notNull()
      .references(() => casas.id, { onDelete: 'cascade' }),
    moradorId: uuid('morador_id')
      .notNull()
      .references(() => moradores.id, { onDelete: 'cascade' }),
    aprovadaEm: timestamp('aprovada_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (tabela) => [uniqueIndex('aprovacoes_do_bonus_uma_por_adulto').on(tabela.mudancaId, tabela.moradorId)],
)

/**
 * A meta da casa (ADR-0042): quantos pontos juntar na semana e a recompensa de
 * todo mundo. Uma linha por casa, e nada aqui diz quanto já foi: isso é a soma
 * da casa em `conclusoes`, lida na hora. Sem autor, de propósito: a meta é da
 * casa. CHECKs, GRANTs e policies são escritos à mão em 0030.
 */
export const metasDaCasa = pgTable('metas_da_casa', {
  casaId: uuid('casa_id')
    .primaryKey()
    .references(() => casas.id, { onDelete: 'cascade' }),
  pontos: smallint('pontos').notNull(),
  recompensa: text('recompensa').notNull(),
  atualizadaEm: timestamp('atualizada_em', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * Os celulares que pediram lembrete (ADR-0043): um por linha, com o endereço
 * de entrega do Expo e o que ESTE aparelho quer receber. Desligar tudo apaga a
 * linha. Gravar passa por `guarda_aparelho()` (o mesmo celular pode ter
 * trocado de conta), e só o worker lê o endereço dos outros, pelas funções
 * `reserva_*` que o casa_auth executa. Tudo isso é SQL à mão em 0031.
 */
export const aparelhos = pgTable(
  'aparelhos',
  {
    token: text('token').primaryKey(),
    moradorId: uuid('morador_id')
      .notNull()
      .references(() => moradores.id, { onDelete: 'cascade' }),
    /** A hora do lembrete do dia, no relógio da casa. NULL = não quer. */
    hora: smallint('hora'),
    /** Adulto: avisar quando uma criança pede para confirmar. */
    pedidos: boolean('pedidos').notNull().default(false),
    /** O último dia em que o lembrete foi resolvido, com aviso ou sem nada a dizer. */
    lembradoEm: date('lembrado_em', { mode: 'string' }),
    /** Até quando os pedidos já foram avisados neste aparelho. */
    avisadoEm: timestamp('avisado_em', { withTimezone: true }).notNull(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (tabela) => [index('aparelhos_morador_id_idx').on(tabela.moradorId)],
)

export type Casa = typeof casas.$inferSelect
export type NovaCasa = typeof casas.$inferInsert
export type Morador = typeof moradores.$inferSelect
export type NovoMorador = typeof moradores.$inferInsert
export type Sessao = typeof sessoes.$inferSelect
export type NovaSessao = typeof sessoes.$inferInsert
export type RevokedToken = typeof revokedTokens.$inferSelect
export type NovoRevokedToken = typeof revokedTokens.$inferInsert
export type Tarefa = typeof tarefas.$inferSelect
export type NovaTarefa = typeof tarefas.$inferInsert
export type Conclusao = typeof conclusoes.$inferSelect
export type NovaConclusao = typeof conclusoes.$inferInsert
export type Convite = typeof convites.$inferSelect
export type NovoConvite = typeof convites.$inferInsert
export type Pareamento = typeof pareamentos.$inferSelect
export type Pedido = typeof pedidos.$inferSelect
export type Recompensa = typeof recompensas.$inferSelect
export type RecuperacaoDeSenha = typeof recuperacoesDeSenha.$inferSelect
export type VerificacaoDeEmail = typeof verificacoesEmail.$inferSelect
export type ListaDeCompra = typeof listasDeCompra.$inferSelect
export type ItemDeCompra = typeof itensDeCompra.$inferSelect
