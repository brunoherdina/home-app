#!/usr/bin/env node
/**
 * Guardas de camada do Casa (casa-qa).
 *
 * Leitura de fonte, não teste funcional — e é esse o ponto: as erosões abaixo
 * deixam a suíte inteira verde enquanto quebram o projeto.
 *
 *   1. componente com `fetch` direto  → não dá pra cachear, mockar nem trocar transporte
 *   2. handler com o pool cru         → fura o SET LOCAL do ADR-0002; a RLS vira decoração
 *   3. `#hex` fora do design system   → identidade visual vira dívida em duas telas
 *   4. conclusões agrupadas/ordenadas por morador → ranking sem tela (ADR-0010, §2.1)
 *   5. `conclusoes.morador_id` saindo num SELECT   → pontos de terceiro na resposta
 *   6. `ranking`/`placar`/`pódio` como nome         → o pódio já tem nome antes de ter tela
 *   7. lista ou item de compra com autoria          → item contado por pessoa (ADR-0021)
 *   8. saldo em lista ou agrupado por criança       → saldo vira placar entre irmãos (ADR-0022)
 *   9. rota de saldo além das duas portas           → uma resposta com o saldo de várias crianças
 *  10. `cores.moss` como acento de interface        → a tela ignora a cor que a pessoa escolheu
 *  11. `preferencias.morador_id` saindo num SELECT  → a marca de uma pessoa na resposta de outra (ADR-0035)
 *
 * Cada guarda carrega os próprios exemplos (`reprova` / `aceita`) e é conferida
 * contra eles ANTES de ler o repositório: guarda que não reprova o exemplo
 * canônico da violação não é guarda, e a regex que envelhece em silêncio é
 * exatamente o defeito que estas guardas existem para impedir.
 *
 * Uso: npm run guards
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = fileURLToPath(new URL('../../', import.meta.url))
const IGNORADOS = new Set(['node_modules', '.git', '.expo', 'dist', 'android', 'ios', 'build'])

function arquivos(dir, extensoes) {
  if (!existsSync(dir)) return []
  const saida = []
  for (const nome of readdirSync(dir)) {
    if (IGNORADOS.has(nome)) continue
    const caminho = join(dir, nome)
    if (statSync(caminho).isDirectory()) saida.push(...arquivos(caminho, extensoes))
    else if (extensoes.some((e) => nome.endsWith(e))) saida.push(caminho)
  }
  return saida
}

/**
 * Remove comentários para não acusar o que só é documentação — este próprio
 * arquivo cita as violações que procura. Bloco vira só as quebras de linha que
 * tinha, para o número de linha reportado continuar sendo o do arquivo.
 */
function semComentarios(codigo) {
  return codigo
    .replace(/\/\*[\s\S]*?\*\//g, (bloco) => bloco.replace(/[^\n]/g, ''))
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
}

/**
 * Onde o padrão bate no texto (já sem comentários), uma entrada por linha.
 *
 * Roda sobre o ARQUIVO, não linha a linha: `groupBy(` numa linha e
 * `conclusoes.moradorId` na seguinte é a forma que o prettier dá a uma query, e
 * uma guarda por linha deixaria passar exatamente o que procura.
 */
function ocorrencias(padrao, codigo) {
  const texto = semComentarios(codigo)
  const linhas = texto.split('\n')
  const flags = padrao.flags.includes('g') ? padrao.flags : `${padrao.flags}g`
  const vistas = new Set()
  const saida = []
  for (const encontro of texto.matchAll(new RegExp(padrao.source, flags))) {
    const linha = texto.slice(0, encontro.index).split('\n').length
    if (vistas.has(linha)) continue
    vistas.add(linha)
    saida.push({ linha, trecho: linhas[linha - 1].trim() })
  }
  return saida
}

const API = join(RAIZ, 'apps/api/src')
const MOBILE = join(RAIZ, 'apps/mobile')
const CONTRACTS = join(RAIZ, 'packages/contracts/src')

const guardas = [
  {
    nome: 'app: nenhum componente faz fetch direto (tudo por lib/api/)',
    dirs: [MOBILE],
    extensoes: ['.ts', '.tsx'],
    isento: (rel) => rel.includes(`src${sep}lib${sep}api${sep}`),
    padrao: /\bfetch\s*\(/,
    dica: 'mova a chamada para apps/mobile/src/lib/api/ e importe a função de domínio',
    reprova: ["const r = await fetch('/api/casa')"],
    aceita: ['const r = await leCasa()', 'prefetchQuery(chave)'],
  },
  {
    nome: 'api: nenhuma rota toca o pool cru (tudo por withUser ou semIdentidade)',
    dirs: [join(API, 'routes')],
    extensoes: ['.ts'],
    isento: () => false,
    // `pool\w*` e não `pool`: o ADR-0013 trouxe um segundo pool (`poolAuth`), e
    // uma rota de auth pegando ELE cru fura o mesmo contrato — com o agravante
    // de que o role dele alcança credencial e sessão.
    padrao: /from\s+['"][^'"]*db\/pool(\.js)?['"]|\bpool\w*\.(query|connect)\b/,
    dica: 'use request.withUser(...) ou, em rota sem identidade, request.semIdentidade(...) — ADR-0002 e ADR-0013',
    reprova: ["import { pool } from '../db/pool.js'", 'await poolAuth.query(sql)'],
    aceita: ['await request.withUser((db) => leCasa(db))'],
  },
  {
    nome: 'ui: nenhuma cor literal fora do design system',
    dirs: [MOBILE],
    extensoes: ['.ts', '.tsx'],
    isento: (rel) => rel.includes(`src${sep}design-system${sep}`),
    padrao: /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(/,
    dica: 'use os tokens de apps/mobile/src/design-system/',
    reprova: ["color: '#1A2B3C'", 'background: rgba(0, 0, 0, 0.4)'],
    aceita: ['color: cores.texto', "const titulo = 'Casa #2'"],
  },
  {
    /**
     * Com fonte própria o Android ignora fontWeight: cada peso é uma família.
     * O peso vem de `pesos` (ou da escala `textos`) do design system.
     */
    nome: 'ui: nenhum fontWeight fora do design system',
    dirs: [MOBILE],
    extensoes: ['.ts', '.tsx'],
    isento: (rel) => rel.includes(`src${sep}design-system${sep}`),
    padrao: /\bfontWeight\s*:/,
    dica: 'use ...pesos.medio / pesos.forte de apps/mobile/src/design-system/tokens',
    reprova: ["titulo: { fontSize: 16, fontWeight: '600' }"],
    aceita: ['titulo: { ...textos.corpo, ...pesos.medio }'],
  },
  {
    /**
     * Desde os temas de cor, o acento da interface é `cores.principal` (via
     * `useCores()` ou `criaEstilos`), que segue a cor que a pessoa escolheu.
     * `moss` continua sendo uma das cores de MORADOR, mas essa é lida pelo nome
     * guardado (`cores[morador.cor]`), nunca escrita à mão. Um `cores.moss`
     * literal numa tela é o botão que ficou verde no tema Uva.
     */
    nome: 'ui: acento pela cor do tema, não pelo musgo fixo',
    dirs: [MOBILE],
    extensoes: ['.ts', '.tsx'],
    isento: (rel) =>
      [`design-system${sep}tokens.ts`, `design-system${sep}temas.ts`, `design-system${sep}tema.tsx`].some((fim) =>
        rel.endsWith(fim),
      ) || rel.includes(`${sep}__tests__${sep}`),
    padrao: /\bcores\.moss(Claro)?\b|\bcor="moss"/,
    dica: 'use cores.principal / cores.principalClaro de useCores() ou criaEstilos (design-system/tema.tsx)',
    reprova: ['color: cores.moss', 'backgroundColor: cores.mossClaro', '<Icone nome="add" cor="moss" />'],
    aceita: ['color: cores.principal', 'cores[morador.cor as Cor]', "moss: 'Musgo'"],
  },
  {
    /**
     * ADR-0010: pontos por pessoa são matéria-prima de pódio. As duas únicas
     * leituras de `conclusoes` são "sua parte" (`where morador_id = eu`) e o
     * total da casa — nenhuma agrupa por morador, nenhuma ordena por pontos.
     * Uma query que faça isso é ranking mesmo sem tela, e a policy não
     * distingue "somar tudo" de "somar por pessoa e comparar" — por isso a
     * guarda é leitura de fonte, não RLS.
     */
    nome: 'api: nenhuma query agrupa por morador nem ordena por pontos (ADR-0010)',
    dirs: [API],
    extensoes: ['.ts'],
    isento: () => false,
    padrao:
      /\bgroupBy\s*\([^)]*morador|\bgroup\s+by[^;`]{0,120}?morador|\borderBy\s*\([^)]*pontos|\border\s+by[^;`]{0,120}?pontos/i,
    dica: 'só existem duas leituras de conclusões: a soma das SUAS linhas e a soma da casa — sem group by morador, sem order by pontos (ADR-0010, regra §2.1)',
    reprova: [
      'db.select({ m: conclusoes.moradorId, p: sum(conclusoes.pontos) }).from(conclusoes).groupBy(conclusoes.moradorId)',
      '.groupBy(\n  conclusoes.moradorId,\n)',
      'sql`select morador_id, sum(pontos) from conclusoes group by morador_id`',
      '.orderBy(desc(sum(conclusoes.pontos)))',
      'sql`select morador_id, sum(pontos) as total from conclusoes group by 1 order by total desc, pontos`',
    ],
    aceita: [
      'db.select({ total: sum(conclusoes.pontos) }).from(conclusoes)',
      '.where(eq(conclusoes.moradorId, eu))',
      '.orderBy(asc(moradores.criadoEm))',
      'sql`select count(*) from moradores where casa_id = $1 order by criado_em`',
    ],
  },
  {
    /**
     * `conclusoes.morador_id` existe para UM predicado: `where morador_id = eu`.
     * Saindo num SELECT ele vira "quem fez quanto" na resposta — e a resposta
     * não precisa dizer quem fez, porque quem lê é quem fez (contracts:
     * `conclusaoSchema` não tem `moradorId` de propósito). `select()` sem
     * projeção e a API relacional (`db.query.conclusoes`) devolvem a coluna
     * junto, e por isso contam como a mesma violação.
     */
    nome: 'api: conclusoes.morador_id entra no WHERE, nunca sai no SELECT',
    dirs: [API],
    extensoes: ['.ts'],
    isento: () => false,
    padrao:
      /\bselect\s*\(\s*\{[^}]*conclusoes\.moradorId|\bselect\s*\(\s*\)\s*\.from\s*\(\s*conclusoes\b|\bquery\.conclusoes\b|\bselect\b[^;`]{0,200}?\bmorador_id\b[^;`]{0,200}?\bfrom\s+"?conclusoes\b/i,
    dica: 'projete só o que a resposta precisa (pontos, tarefa, quando) — o "quem" é a identidade da transação, não uma coluna da resposta',
    reprova: [
      'db.select({ moradorId: conclusoes.moradorId, pontos: conclusoes.pontos }).from(conclusoes)',
      'db.select({\n  quem: conclusoes.moradorId,\n}).from(conclusoes)',
      'db.select().from(conclusoes)',
      'db.query.conclusoes.findMany()',
      'sql`select morador_id, pontos from conclusoes where casa_id = casa_atual()`',
    ],
    aceita: [
      'db.select({ pontos: conclusoes.pontos }).from(conclusoes).where(eq(conclusoes.moradorId, eu))',
      'db.select({ id: tarefas.id, responsavelId: tarefas.responsavelId }).from(tarefas)',
      'sql`select coalesce(sum(pontos), 0) from conclusoes where morador_id = ${eu}`',
      'sql`select id from moradores where casa_id = casa_atual()`',
    ],
  },
  {
    /**
     * ADR-0035: o "curto" e o "detesto" de uma pessoa nunca aparecem para os
     * outros (manifesto §2.2). `preferencias.morador_id` existe para UM
     * predicado, `where morador_id = eu`; saindo num SELECT, vira "quem
     * detesta o quê". Contar ou agrupar as marcas por tarefa também não: numa
     * casa de dois, "1 detesta" já diz quem foi. O que o resto do app vai
     * saber (o bônus automático) sai de uma função do banco que devolve só um
     * sim ou não.
     */
    nome: 'api: preferencias.morador_id entra no WHERE, nunca sai no SELECT, e marca não se conta',
    dirs: [API],
    extensoes: ['.ts'],
    // ADR-0037: um arquivo só mostra a marca de alguém, e quem decide o que
    // volta é a policy de leitura (0026), não ele. Fora dele, a regra segue.
    isento: (rel) => rel.endsWith(`tarefas${sep}marcasDaCasa.ts`),
    padrao:
      /\bselect\s*\(\s*\{[^}]*preferencias\.moradorId|\bselect\s*\(\s*\)\s*\.from\s*\(\s*preferencias\b|\bquery\.preferencias\b|\bselect\b[^;`]{0,200}?\bmorador_id\b[^;`]{0,200}?\bfrom\s+"?preferencias\b|\b(count|sum)\s*\([^)]*preferencias\.|\bgroupBy\s*\([^)]*preferencias\./i,
    dica: 'leia só a SUA marca (`where morador_id = eu`), projetando o valor; nada de contagem por tarefa (ADR-0035, manifesto §2.2)',
    reprova: [
      'db.select({ quem: preferencias.moradorId, valor: preferencias.valor }).from(preferencias)',
      'db.select().from(preferencias)',
      'db.query.preferencias.findMany()',
      'sql`select morador_id, valor from preferencias where tarefa_id = ${id}`',
      'db.select({ n: count(preferencias.id) }).from(preferencias)',
      '.groupBy(preferencias.tarefaId)',
    ],
    aceita: [
      'db.select({ valor: preferencias.valor }).from(preferencias).where(eq(preferencias.moradorId, eu))',
      '.where(and(eq(preferencias.tarefaId, id), eq(preferencias.moradorId, moradorDaTransacao())))',
      'sql`select valor from preferencias where morador_id = ${eu}`',
    ],
  },
  {
    /**
     * Tripwire de nome, para as três camadas: quem constrói um pódio o chama
     * pelo nome antes de ter tela. Testes ficam de fora porque é neles que
     * o nome aparece como exemplo do que o schema REJEITA.
     */
    nome: 'nenhum ranking, placar ou pódio — nem de nome (regra inviolável §2.1)',
    dirs: [API, CONTRACTS, join(MOBILE, 'src')],
    extensoes: ['.ts', '.tsx'],
    isento: (rel) => /\.test\.tsx?$/.test(rel),
    padrao: /\b(ranking|leaderboard|p[oó]dio|placar)/i,
    dica: 'o Casa não compara pessoas: "sua parte" e o total da casa são as únicas leituras de pontos',
    reprova: ["const ranking = await leRanking(db)", "<Text>Placar da semana</Text>", 'podioSchema'],
    aceita: ['const pontos = await lePontosDaCasa(db)', 'suaParte'],
  },
  {
    /**
     * ADR-0021: nem a lista de compras nem o item sabem quem os criou,
     * adicionou ou comprou. Sem a coluna, não existe query que conte item por
     * pessoa — a mesma ideia do ADR-0010 aplicada antes de alguém precisar
     * dela. Olha o schema do Drizzle e o SQL das migrations: coluna que aponta
     * para `moradores` ou cujo nome é de autoria (`morador`, `*_por`).
     */
    nome: 'api: lista e item de compra sem coluna de autoria (ADR-0021)',
    dirs: [join(API, 'db')],
    extensoes: ['.ts', '.sql'],
    isento: (rel) => /\.test\.ts$/.test(rel),
    padrao:
      /pgTable\(\s*['"](?:listas|itens)_de_compra['"](?:(?!\n\}?\)|\nexport )[\s\S])*?(?:moradores\.id|['"](?:\w*morador\w*|\w*_por)['"])|CREATE TABLE "(?:listas|itens)_de_compra"[^;]*?"(?:\w*morador\w*|\w*_por)"|ALTER TABLE "(?:listas|itens)_de_compra"[^;]*?(?:REFERENCES "public"\."moradores"|ADD COLUMN "(?:\w*morador\w*|\w*_por)")/,
    dica: 'a lista de compras não guarda quem adicionou nem quem comprou: sem a coluna, não há item contado por pessoa (ADR-0021, regra §2.1)',
    reprova: [
      "pgTable('itens_de_compra', {\n  compradoPor: uuid('comprado_por').references(() => moradores.id),\n})\n",
      "pgTable(\n  'listas_de_compra',\n  {\n    criadoPor: uuid('criado_por'),\n  },\n)\n",
      'CREATE TABLE "itens_de_compra" (\n\t"id" uuid,\n\t"morador_id" uuid NOT NULL\n);',
      'ALTER TABLE "itens_de_compra" ADD CONSTRAINT "x_fk" FOREIGN KEY ("quem") REFERENCES "public"."moradores"("id");',
      'ALTER TABLE "listas_de_compra" ADD COLUMN "adicionado_por" uuid;',
    ],
    aceita: [
      "pgTable('itens_de_compra', {\n  compradoEm: timestamp('comprado_em'),\n})\nexport const pedidos = pgTable('pedidos', {\n  criancaId: uuid('crianca_id').references(() => moradores.id),\n})\n",
      'CREATE TABLE "itens_de_compra" (\n\t"id" uuid,\n\t"comprado_em" timestamp\n);\nCREATE TABLE "pedidos" ("decidido_por" uuid);',
      'ALTER TABLE "itens_de_compra" ADD CONSTRAINT "x_fk" FOREIGN KEY ("lista_id") REFERENCES "public"."listas_de_compra"("id");',
    ],
  },
  {
    /**
     * ADR-0022: o saldo é de UMA criança e é lido sozinho — pela própria
     * criança ou por um adulto ao lado de UM pedido dela. Uma lista de saldos,
     * um `group by` por criança ou um laço que busca o saldo de cada uma é o
     * placar entre irmãos que o Casa não tem, mesmo sem tela. Testes ficam de
     * fora: é neles que duas crianças aparecem lado a lado de propósito.
     */
    nome: 'saldo nunca em lista nem agrupado por criança (ADR-0022)',
    dirs: [API, CONTRACTS, join(MOBILE, 'src')],
    extensoes: ['.ts', '.tsx'],
    isento: (rel) => /\.test\.tsx?$/.test(rel),
    padrao:
      /\bz\.array\(\s*saldoSchema|\bsaldos(?:[A-Z_]\w*)?\b|\bgroup\s+by[^;`]{0,120}?crianca_id|\bgroupBy\s*\([^)]*criancaId|\.(?:map|forEach|flatMap)\s*\([^;]{0,200}?\b(?:buscaSaldoDaCrianca|leSaldoDaCrianca|saldoDe)\s*\(|\bPromise\.all\s*\([^;]{0,200}?\b(?:buscaSaldoDaCrianca|leSaldoDaCrianca|saldoDe)\s*\(/,
    dica: 'o saldo é lido de uma criança por vez: a dela (/eu/saldo) ou a de UMA criança ao lado do pedido dela — nunca em lista, nunca comparado (ADR-0022, regra §2.1)',
    reprova: [
      'export const listaDeSaldosSchema = z.array(saldoSchema)',
      'const saldos = await leSaldos(db)',
      'sql`select crianca_id, count(*) from pedidos group by crianca_id`',
      '.groupBy(pedidos.criancaId)',
      'criancas.map((c) => buscaSaldoDaCrianca(c.id))',
      'await Promise.all(\n  ids.map(async (id) => leSaldoDaCrianca(db, id)),\n)',
    ],
    aceita: [
      'export const saldoSchema = z.strictObject({ saldo: z.number() })',
      'queryFn: () => buscaSaldoDaCrianca(criancaId)',
      'const saldo = await saldoDe(db, criancaId)',
      'sql`select l.id, count(i.id) from listas_de_compra l group by l.id`',
      'pedidos.map((p) => <SaldoDaCrianca criancaId={p.criancaId} />)',
      'throw new SaldoInsuficienteError()',
    ],
  },
  {
    /**
     * O saldo tem duas portas, e só duas: `/eu/saldo` (a criança, o dela) e
     * `/casa/criancas/:id/saldo` (um adulto, de UMA criança). Qualquer outro
     * caminho com "saldo" é uma terceira porta — e a terceira costuma ser a
     * que devolve o de todo mundo.
     */
    nome: 'api: só duas rotas de saldo, cada uma de uma criança (ADR-0022)',
    dirs: [join(API, 'routes')],
    extensoes: ['.ts'],
    isento: (rel) => /\.test\.ts$/.test(rel),
    padrao:
      /\b(?:get|post|put|patch|delete|route|all)\s*\(\s*(['"`])(?!\/eu\/saldo\1|\/casa\/criancas\/:id\/saldo\1)[^'"`]*saldo/i,
    dica: 'o saldo sai por /eu/saldo ou por /casa/criancas/:id/saldo, uma criança por resposta — rota nova de saldo é o placar com outro nome (ADR-0022)',
    reprova: [
      "app.get('/casa/saldos', handler)",
      "app.get('/casa/criancas/saldo', handler)",
      'app.get(`/eu/saldo/historico`, handler)',
    ],
    aceita: [
      "app.get('/eu/saldo', handler)",
      "app.get('/casa/criancas/:id/saldo', handler)",
      "app.get('/recompensas', handler)",
    ],
  },
]

/**
 * Cada guarda contra os próprios exemplos. Falha aqui é defeito da GUARDA, não
 * do repositório — e sai antes da varredura para não se confundir com ele.
 */
function provaAsGuardas() {
  const defeitos = []
  for (const guarda of guardas) {
    for (const exemplo of guarda.reprova) {
      if (ocorrencias(guarda.padrao, exemplo).length === 0) {
        defeitos.push(`${guarda.nome}\n         não reprova: ${JSON.stringify(exemplo)}`)
      }
    }
    for (const exemplo of guarda.aceita) {
      if (ocorrencias(guarda.padrao, exemplo).length > 0) {
        defeitos.push(`${guarda.nome}\n         reprova à toa: ${JSON.stringify(exemplo)}`)
      }
    }
  }
  return defeitos
}

const defeitos = provaAsGuardas()
if (defeitos.length > 0) {
  console.log('Guardas de camada — as próprias guardas falharam na prova:')
  for (const d of defeitos) console.log(`  FALHA ${d}`)
  process.exit(1)
}

let falhas = 0
console.log('Guardas de camada')

for (const guarda of guardas) {
  const violacoes = []
  for (const dir of guarda.dirs) {
    for (const caminho of arquivos(dir, guarda.extensoes)) {
      const rel = relative(RAIZ, caminho)
      if (guarda.isento(rel)) continue
      for (const { linha, trecho } of ocorrencias(guarda.padrao, readFileSync(caminho, 'utf8'))) {
        violacoes.push(`${rel}:${linha}  ${trecho}`)
      }
    }
  }

  if (violacoes.length === 0) {
    console.log(`  ok   ${guarda.nome}`)
  } else {
    console.log(`  FALHA ${guarda.nome}`)
    for (const v of violacoes) console.log(`         ${v}`)
    console.log(`         → ${guarda.dica}`)
    falhas += violacoes.length
  }
}

if (falhas > 0) {
  console.log(`\n${falhas} violação(ões) de camada.`)
  process.exit(1)
}
console.log('\nCamadas intactas.')
