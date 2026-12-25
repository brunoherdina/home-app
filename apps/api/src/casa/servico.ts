import { asc, eq, sql, type SQL } from 'drizzle-orm'
import type { Casa, CasaPovoada, CriarCasa, SituacaoDeHoje } from '@casa/contracts'
import type { CasaDb } from '../plugins/withUser.js'
import { codigoPg } from '../db/erros.js'
import { moradorDaTransacao } from '../db/identidade.js'
import { casas, conclusoes, moradores, pedidos, tarefas } from '../db/schema.js'
import { ErroHttp } from '../erros.js'
import { TEMPLATES } from './templates.js'

/**
 * A tarefa como o contrato a devolve (`tarefaSchema`) — a MESMA projeção em
 * todo lugar que lê tarefa (aqui e em `tarefas/servico.ts`), para a resposta
 * de `GET /api/casa` e a de `POST /api/tarefas` não divergirem por um campo.
 * Sem `casaId` (a resposta já é da sua casa) e sem `criadoEm` (nada exibe).
 */
/** O dia de hoje no relógio da casa — o mesmo de `pedidos.dia` (0011). */
export const HOJE_NA_CASA = sql`(now() at time zone 'America/Sao_Paulo')::date`

/**
 * Como a tarefa está hoje (ADR-0028): `feita` se alguém a concluiu hoje,
 * `esperando` se há pedido de criança pendente para ela, `livre` no resto.
 * Lido sob a RLS de quem pergunta: o adulto vê os pedidos da casa toda; a
 * criança só os dela, e por isso o pedido de OUTRA criança não aparece para
 * ela como `esperando` (a aprovação recusa a segunda, ver `pedido.ts`).
 *
 * O pedido pendente conta em qualquer dia: enquanto um adulto não responde,
 * ele continua em "Para confirmar" e a tarefa continua esperando.
 */
export function situacaoDeHoje(tarefaId: SQL | string) {
  return sql<SituacaoDeHoje>`case
    when exists (
      select 1 from ${conclusoes}
       where ${conclusoes.tarefaId} = ${tarefaId}
         and (${conclusoes.concluidaEm} at time zone 'America/Sao_Paulo')::date = ${HOJE_NA_CASA}
    ) then 'feita'
    when exists (
      select 1 from ${pedidos}
       where ${pedidos.tarefaId} = ${tarefaId}
         and ${pedidos.tipo} = 'concluir_tarefa'
         and ${pedidos.estado} = 'pendente'
    ) then 'esperando'
    else 'livre'
  end`
}

export const colunasDaTarefa = {
  id: tarefas.id,
  titulo: tarefas.titulo,
  peso: tarefas.peso,
  modo: tarefas.modo,
  responsavelId: tarefas.responsavelId,
  bonusDetestada: tarefas.bonusDetestada,
  // Todos os adultos marcaram "Detesto" (ADR-0036). Só um sim ou não, e só em
  // rodízio: fora dele o bônus não existe, e perguntar só ali estreita o que
  // dá para descobrir sobre a marca dos outros.
  bonusAutomatico: bonusAutomatico().as('bonus_automatico'),
  valorDoBonus: valorDoBonus().as('valor_do_bonus'),
  recorrencia: tarefas.recorrencia,
  // ISO em UTC, como o `toISOString()` das outras datas do contrato. Formatado
  // no SQL porque esta projeção serve SELECT e RETURNING iguais.
  prazo: sql<string | null>`to_char(${tarefas.prazo} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`.as(
    'prazo',
  ),
  hoje: situacaoDeHoje(sql`${tarefas.id}`).as('hoje'),
  obrigatoria: tarefas.obrigatoria,
  diasDaSemana: tarefas.diasDaSemana,
  inicio: tarefas.inicio,
  fim: tarefas.fim,
  valeHoje: valeHoje().as('vale_hoje'),
} as const

/**
 * O bônus da tarefa detestada que liga sozinho (ADR-0036): em rodízio, quando
 * todos os adultos da casa marcaram "Detesto". A conta é da função
 * `todos_os_adultos_detestam()` (0025), que olha a marca de todos e devolve só
 * o booleano; a RLS de `preferencias` continua mostrando a cada um só a sua.
 */
export function bonusAutomatico() {
  // Com o bônus desligado na casa (ADR-0038) não há bônus para ligar, e a
  // função nem é chamada: o sim ou não sobre as marcas dos adultos não sai.
  return sql<boolean>`(${tarefas.modo} = 'rodizio'
    and exists (select 1 from ${casas} where ${casas.id} = ${tarefas.casaId} and ${casas.bonusAtivo})
    and todos_os_adultos_detestam(${tarefas.id}))`
}

/**
 * Quanto o bônus vale na casa da tarefa (ADR-0038): os pontos do ajuste, ou 0
 * com o bônus desligado. Lido sob a RLS de `casas`, que mostra a cada morador
 * só a própria casa — a mesma da tarefa.
 */
export function valorDoBonus() {
  return sql<number>`coalesce((select case when ${casas.bonusAtivo} then ${casas.bonusPontos} else 0 end
    from ${casas} where ${casas.id} = ${tarefas.casaId}), 0)::int`
}

/**
 * Se a tarefa é de hoje, no relógio da casa, como `hoje`: hoje é um dos dias
 * dela (sem dias é todo dia, ADR-0041) e está dentro do período, que só a
 * obrigatória tem (ADR-0030).
 */
export function valeHoje() {
  return sql<boolean>`(
    (${tarefas.diasDaSemana} is null or extract(dow from ${HOJE_NA_CASA})::smallint = any(${tarefas.diasDaSemana}))
    and (${tarefas.inicio} is null or ${tarefas.inicio} <= ${HOJE_NA_CASA})
    and (${tarefas.fim} is null or ${tarefas.fim} >= ${HOJE_NA_CASA})
  )`
}

/**
 * As tarefas que ainda aparecem: toda recorrente, e a única que ninguém
 * concluiu (ADR-0026). "Feita" é lido de `conclusoes` — basta existir uma
 * linha da tarefa, sem olhar quem —, não é coluna da tarefa.
 */
export const tarefaAindaAparece = sql`(${tarefas.recorrencia} = 'recorrente' or not exists (
  select 1 from ${conclusoes} where ${conclusoes.tarefaId} = ${tarefas.id}
))`

/** SQLSTATEs que `cria_casa()` levanta (ver 0003_casa_e_tarefas.sql). */
const JA_TEM_CASA = 'C0001'

/**
 * Cria a casa, vincula quem pediu e semeia o template do tipo — tudo na
 * transação do `withUser`, que ou commita inteira ou não aconteceu.
 *
 * A atomicidade não é preciosismo: casa criada sem morador é uma linha que
 * policy nenhuma alcança (ninguém tem `casa_atual()` igual a ela), e morador
 * vinculado a casa sem tarefa é exatamente a tela vazia que a Fase 0 existe
 * para não mostrar.
 */
export async function criaCasa(db: CasaDb, dados: CriarCasa): Promise<Casa> {
  let casaId: string

  try {
    // A função é o único caminho para um morador passar a ter casa — casa_app
    // não tem INSERT em `casas` nem UPDATE em `moradores.casa_id`. O porquê
    // está na migration: com esses privilégios, entrar em casa alheia seria um
    // UPDATE com o uuid certo.
    const { rows } = await db.execute<{ id: string }>(
      sql`select cria_casa(${dados.nome}, ${dados.tipo}::tipo_de_casa) as id`,
    )
    const id = rows[0]?.id
    // `cria_casa()` ou devolve uuid ou levanta exceção — linha nenhuma aqui
    // significa que a função mudou de contrato, e seguir com `undefined`
    // semearia tarefas sem casa.
    if (!id) throw new Error('cria_casa() não devolveu o id da casa')
    casaId = id
  } catch (erro) {
    if (codigoPg(erro) === JA_TEM_CASA) {
      throw new ErroHttp(409, 'JA_TEM_CASA', 'Você já mora numa casa.')
    }
    throw erro
  }

  // Só agora `casa_atual()` devolve a casa nova — e é por isso que o seed vem
  // DEPOIS do vínculo, e não entre o INSERT da casa e o UPDATE do morador: a
  // policy de INSERT de `tarefas` compara `casa_id` com `casa_atual()`, que
  // ainda seria NULL no meio do caminho.
  const modelo = TEMPLATES[dados.tipo]
  await db.insert(tarefas).values(modelo.map(({ titulo, dias }) => ({ casaId, titulo, diasDaSemana: dias ? [...dias] : null })))

  // Relê em vez de devolver o payload de entrada: a resposta passa a ser o que
  // a policy DEIXA a pessoa ler, e não o que o handler acha que gravou. Se o
  // vínculo tivesse falhado silenciosamente, isto viria vazio em vez de
  // devolver uma casa que a próxima request não enxerga.
  const [casa] = await db
    .select({ id: casas.id, nome: casas.nome, tipo: casas.tipo })
    .from(casas)
    .where(eq(casas.id, casaId))
    .limit(1)

  if (!casa) throw new Error('casa criada não é visível para quem a criou — vínculo falhou')

  return casa
}

/**
 * A casa da identidade da transação, ou `null` se ela ainda não tem uma.
 *
 * Sem `where`: a RLS é que escopa (ADR-0002), e por isso o `limit(1)` não é
 * "pega qualquer uma" — a policy de `casas` só deixa passar `casa_atual()`, e
 * uma conta tem no máximo uma casa no v1 (ADR-0012). Um filtro explícito aqui
 * esconderia o dia em que a policy parasse de negar: o teste continuaria verde
 * pelo motivo errado.
 */
export async function leCasaDaIdentidade(db: CasaDb): Promise<Casa | null> {
  const [casa] = await db
    .select({ id: casas.id, nome: casas.nome, tipo: casas.tipo })
    .from(casas)
    .limit(1)

  return casa ?? null
}

/**
 * A casa de quem está pedindo, com moradores e tarefas. `null` quando a pessoa
 * ainda não tem casa — é o estado normal entre o registro e a Fase 0, não erro.
 *
 * Nenhuma das três consultas filtra por casa: quem filtra é a RLS (ADR-0002).
 */
export async function leCasaPovoada(db: CasaDb): Promise<CasaPovoada | null> {
  const casa = await leCasaDaIdentidade(db)

  if (!casa) return null

  const [identidade, moradoresDaCasa, tarefasDaCasa] = await Promise.all([
    db.execute<{ id: string }>(sql`select ${moradorDaTransacao()} as id`),
    db
      .select({ id: moradores.id, apelido: moradores.apelido, cor: moradores.cor, papel: moradores.papel })
      .from(moradores)
      .orderBy(asc(moradores.criadoEm)),
    db.select(colunasDaTarefa).from(tarefas).where(tarefaAindaAparece).orderBy(asc(tarefas.criadoEm)),
  ])

  // Ter casa já implica ter identidade (a policy de `casas` usa a mesma
  // variável); `null` aqui é o `withUser` quebrado, não estado do produto.
  const euId = identidade.rows[0]?.id
  if (!euId) throw new Error('casa visível sem identidade na transação')

  return { casa, euId, moradores: moradoresDaCasa, tarefas: tarefasDaCasa }
}
