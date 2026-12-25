import { z } from 'zod'
import { uuidSchema } from './comum'

/**
 * Peso de esforço, em estrelas de 1 a 5 — degraus, nunca um número livre
 * (decisão de escopo 2 do Épico 2, ampliada de 3 para 5 degraus no ADR-0027).
 * A tarefa vale tantos pontos quantas estrelas tem. Espelha o CHECK
 * `peso_de_1_a_5` do banco.
 */
export const PESO_MINIMO = 1
export const PESO_MAXIMO = 5
export const pesoDeTarefaSchema = z.number().int().min(PESO_MINIMO).max(PESO_MAXIMO)

/**
 * Os três modos do manifesto §4. Rodízio gira entre moradores, Fixo tem dono,
 * Aberta qualquer um pega — é o que a aba Tarefas chama de "Livres".
 */
export const modoDeTarefaSchema = z.enum(['rodizio', 'fixo', 'aberta'])

/**
 * Recorrente volta sempre (a louça de hoje não termina a louça); única
 * acontece uma vez e sai da lista depois de feita (ADR-0026). Espelha o enum
 * `recorrencia_de_tarefa` do banco.
 */
export const recorrenciaDeTarefaSchema = z.enum(['recorrente', 'unica'])

/**
 * Dia da semana em que a tarefa acontece (ADR-0041): 0 é domingo e 6 é sábado,
 * o número do `getDay()` do JavaScript e do `extract(dow ...)` do Postgres.
 * Espelha o CHECK `dias_so_em_recorrente`.
 */
export const diaDaSemanaSchema = z.number().int().min(0).max(6)

/** Data sem hora (`2026-12-18`), no relógio da casa. */
export const dataDaCasaSchema = z.iso.date()

export type PesoDeTarefa = z.infer<typeof pesoDeTarefaSchema>
export type ModoDeTarefa = z.infer<typeof modoDeTarefaSchema>
export type RecorrenciaDeTarefa = z.infer<typeof recorrenciaDeTarefaSchema>

/**
 * Como a tarefa está HOJE, no relógio da casa (America/Sao_Paulo) — calculado
 * no servidor a cada leitura, não é coluna (ADR-0028):
 *
 * - `livre`: dá para concluir (adulto) ou avisar que fez (criança);
 * - `esperando`: uma criança avisou que fez e falta um adulto confirmar;
 * - `feita`: alguém já concluiu hoje. A recorrente volta a `livre` amanhã.
 */
export const situacaoDeHojeSchema = z.enum(['livre', 'esperando', 'feita'])

export type SituacaoDeHoje = z.infer<typeof situacaoDeHojeSchema>

/**
 * O bônus do ADR-0010 para quem está da vez na tarefa detestada. Desde o
 * ADR-0038 é o PADRÃO: cada casa liga, desliga e escolhe o valor
 * (`bonusDaCasaSchema`), e a tarefa chega com o valor da casa em `valorDoBonus`.
 */
export const BONUS_DA_TAREFA_DETESTADA = 2
export const BONUS_MINIMO = 1
export const BONUS_MAXIMO = 5

/**
 * O bônus da tarefa detestada como ajuste da casa (ADR-0038): `GET
 * /api/casa/bonus` e o corpo de uma proposta de mudança. O valor vai de 1 a 5,
 * o mesmo teto do peso, e o banco repete o limite no CHECK `bonus_de_1_a_5`.
 */
export const bonusDaCasaSchema = z.strictObject({
  ativo: z.boolean(),
  pontos: z.number().int().min(BONUS_MINIMO).max(BONUS_MAXIMO),
})

export type BonusDaCasa = z.infer<typeof bonusDaCasaSchema>

/** Uma proposta sem decisão expira depois disto (ADR-0038). */
export const PRAZO_DA_MUDANCA_DO_BONUS_EM_DIAS = 7

export const estadoDaMudancaDoBonusSchema = z.enum(['pendente', 'aprovada', 'recusada', 'cancelada', 'expirada'])

export type EstadoDaMudancaDoBonus = z.infer<typeof estadoDaMudancaDoBonusSchema>

/** O bônus como estava ou como fica, lido do registro. Leitura não re-valida o limite. */
const bonusLidoSchema = z.object({ ativo: z.boolean(), pontos: z.number().int() })

/**
 * Uma proposta de mudar o bônus e o que aconteceu com ela (ADR-0038). Mudar o
 * bônus precisa do sim de todos os adultos da casa, e este é o registro que
 * todos eles veem: quem propôs, quem aprovou, quem recusou e quando.
 *
 * `aprovadaPor` é a lista de quem disse sim, na ordem; um id que não está mais
 * entre os moradores é de quem saiu da casa.
 */
export const mudancaDoBonusSchema = z.object({
  id: uuidSchema,
  de: bonusLidoSchema,
  para: bonusLidoSchema,
  estado: estadoDaMudancaDoBonusSchema,
  propostaPor: uuidSchema.nullable(),
  aprovadaPor: z.array(uuidSchema),
  /** Quem recusou ou cancelou. */
  decididaPor: uuidSchema.nullable(),
  criadaEm: z.iso.datetime(),
  decididaEm: z.iso.datetime().nullable(),
  /** Até quando a pendente espera; depois expira sem mudar nada. */
  expiraEm: z.iso.datetime(),
})

export type MudancaDoBonus = z.infer<typeof mudancaDoBonusSchema>

/**
 * `GET /api/casa/bonus/mudancas` (só adulto): o bônus de agora, a proposta que
 * espera aprovação (no máximo uma) e as decididas, das mais novas para as mais
 * antigas. As rotas de propor, aprovar e recusar devolvem o mesmo.
 */
export const mudancasDoBonusSchema = z.object({
  atual: bonusLidoSchema,
  pendente: mudancaDoBonusSchema.nullable(),
  historico: z.array(mudancaDoBonusSchema),
})

export type MudancasDoBonus = z.infer<typeof mudancasDoBonusSchema>

/**
 * Pontos que uma conclusão desta tarefa vale AGORA.
 *
 * O bônus só entra em Rodízio — a mesma regra do CHECK `bonus_so_em_rodizio`
 * (migration 0006), repetida aqui porque o banco só vê a linha, e a linha
 * gravada nunca viola o CHECK; o que esta função protege é o CÁLCULO: um
 * PATCH que troque o modo e esqueça o bônus não pode virar +2 para o dono.
 */
export function pontosDaTarefa(tarefa: {
  peso: PesoDeTarefa
  modo: ModoDeTarefa
  bonusDetestada: boolean
  /** Todos os adultos marcaram "Detesto" (ADR-0036). Calculado no servidor. */
  bonusAutomatico?: boolean
  /** O bônus da casa agora (ADR-0038); 0 se desligado. Sem o campo, o padrão. */
  valorDoBonus?: number
}): number {
  // Uma estrela, um ponto (ADR-0027): a UI mostra estrelas, e o servidor
  // grava `conclusoes.pontos` a partir DAQUI. O cliente pode calcular para
  // mostrar, mas o que vale é o que o handler calcula ao concluir.
  const base = tarefa.peso
  return base + (temBonus(tarefa) ? valorDoBonusDe(tarefa) : 0)
}

/**
 * Se a tarefa dá o bônus de detestada a quem está da vez: só em Rodízio, com
 * a marca manual (ADR-0010) ou porque todos os adultos detestam (ADR-0036). Os
 * dois são o mesmo bônus, nunca somados. Com o bônus desligado na casa
 * (ADR-0038), `valorDoBonus` chega 0 e nenhuma tarefa tem bônus.
 */
export function temBonus(tarefa: {
  modo: ModoDeTarefa
  bonusDetestada: boolean
  bonusAutomatico?: boolean
  valorDoBonus?: number
}): boolean {
  return (
    tarefa.modo === 'rodizio' &&
    valorDoBonusDe(tarefa) > 0 &&
    (tarefa.bonusDetestada || tarefa.bonusAutomatico === true)
  )
}

/** Quanto o bônus vale na casa da tarefa. Sem o campo (servidor antigo), o padrão. */
export function valorDoBonusDe(tarefa: { valorDoBonus?: number }): number {
  return tarefa.valorDoBonus ?? BONUS_DA_TAREFA_DETESTADA
}

/**
 * Título — o que aparece no cartão. `trim` antes do `min` pelo mesmo motivo do
 * apelido: teclado mobile completa com espaço. O teto de 64 cabe no maior
 * título do template ("Arrumar a cozinha depois do jantar") com folga e ainda
 * cabe numa linha do cartão; título de dois parágrafos é descrição, e
 * descrição não existe neste épico.
 */
export const tituloDeTarefaSchema = z.string().trim().min(1).max(64)

/**
 * A tarefa como a API a devolve a partir do Épico 2.
 *
 * `responsavelId` e não o morador embutido: o app já tem a lista de moradores
 * da casa em cache (`GET /api/casa`) e resolve apelido/cor por ela. Embutir
 * repetiria três campos por tarefa e criaria uma segunda cópia do morador
 * que a UI teria de manter coerente com a primeira.
 *
 * Nada de contador, "quantas vezes concluiu" ou último morador a concluir:
 * histórico por pessoa é o breakdown que o ADR-0010 proíbe, e a tarefa não é
 * o lugar de guardá-lo.
 *
 * Campos crus (`z.string()`, `z.boolean()`) e não os schemas de entrada:
 * leitura não re-normaliza o que o banco guardou (mesmo princípio de
 * `casaSchema` e `moradorPublicoSchema`).
 */
export const tarefaSchema = z.object({
  id: uuidSchema,
  titulo: z.string(),
  peso: z.number().int(),
  modo: modoDeTarefaSchema,
  responsavelId: uuidSchema.nullable(),
  bonusDetestada: z.boolean(),
  /**
   * O bônus ligou sozinho porque todos os adultos da casa marcaram "Detesto"
   * (ADR-0036). Só em Rodízio, e só um sim ou não: quantos detestam e quem
   * nunca vem. Separado de `bonusDetestada` porque esse é a marca manual que o
   * formulário edita. `false` com servidor antigo.
   */
  bonusAutomatico: z.boolean().default(false),
  /**
   * Quanto o bônus vale na casa agora (ADR-0038): os pontos do ajuste, ou 0 se
   * a casa desligou o bônus. Vem em toda tarefa, tenha ela bônus ou não, para o
   * formulário dizer quanto a marca dá. Servidor antigo não manda: vale o +2.
   */
  valorDoBonus: z.number().int().min(0).default(BONUS_DA_TAREFA_DETESTADA),
  recorrencia: recorrenciaDeTarefaSchema,
  /** ISO 8601 com fuso. Só em tarefa única; passar dele não muda nada no servidor. */
  prazo: z.iso.datetime().nullable(),
  /** `livre` por padrão: servidor antigo, sem o campo, não trava nada no app. */
  hoje: situacaoDeHojeSchema.default('livre'),
  /**
   * Obrigatória da criança (ADR-0030), com o período em que vale. Os defaults
   * são os de uma tarefa comum: servidor antigo, sem os campos, não muda nada
   * no app.
   */
  obrigatoria: z.boolean().default(false),
  /**
   * Os dias da semana em que a tarefa acontece (ADR-0041), de 0 (domingo) a 6
   * (sábado). `null` é todo dia. Só em recorrente.
   */
  diasDaSemana: z.array(z.number().int()).nullable().default(null),
  inicio: z.string().nullable().default(null),
  fim: z.string().nullable().default(null),
  /**
   * Se a tarefa é de hoje: não é fora dos dias dela nem, na obrigatória, fora
   * do período. Aí ela some da lista da criança e desce para "Outros dias" na do
   * adulto. Calculado no servidor, no relógio da casa, como `hoje`.
   */
  valeHoje: z.boolean().default(true),
})

export type Tarefa = z.infer<typeof tarefaSchema>

/**
 * `GET /api/tarefas` — todas as tarefas da casa, na ordem em que nasceram.
 *
 * Sem filtro no servidor: Todas / Minhas / Livres são três recortes da MESMA
 * lista, que o app já tem em cache — três endpoints seriam três chaves de
 * cache para invalidar a cada conclusão.
 */
export const listaDeTarefasSchema = z.array(tarefaSchema)

/**
 * Payload de `POST /api/tarefas` — e de `PATCH /api/tarefas/:id`, que recebe
 * o formulário INTEIRO e não um diff. A tela de tarefa edita os cinco campos
 * de uma vez, e as duas regras cruzadas abaixo só se deixam validar quando
 * `modo`, `responsavelId` e `bonusDetestada` chegam juntos: um diff que
 * mandasse só `modo: 'aberta'` passaria aqui e cairia no CHECK do banco, com
 * a mesma regra dando erro de formulário numa hora e 409 na outra.
 *
 * As duas regras são as CHECKs de 0006 escritas na língua do formulário:
 * `tarefa_aberta_sem_responsavel` e `bonus_so_em_rodizio`. Repetir aqui não
 * substitui o CHECK — é o que faz a pessoa ver o erro no campo certo antes
 * de o servidor recusar (ADR-0009: o mesmo schema roda no resolver e no
 * handler).
 *
 * ADR-0009: FORMA, nunca autoridade. `responsavelId` de outra casa passa
 * neste schema e é a POLICY quem recusa (`WITH CHECK` de 0006).
 */
export const criarTarefaSchema = z
  .object({
    titulo: tituloDeTarefaSchema,
    peso: pesoDeTarefaSchema.default(2),
    modo: modoDeTarefaSchema.default('aberta'),
    responsavelId: uuidSchema.nullable().default(null),
    bonusDetestada: z.boolean().default(false),
    recorrencia: recorrenciaDeTarefaSchema.default('recorrente'),
    /** Data e hora com fuso (o app manda `toISOString()`). */
    prazo: z.iso.datetime({ offset: true }).nullable().default(null),
    obrigatoria: z.boolean().default(false),
    /** `null` é todo dia (ADR-0041); com dias, pelo menos um, sem repetir. */
    diasDaSemana: z.array(diaDaSemanaSchema).min(1, 'Escolha pelo menos um dia da semana.').max(7).nullable().default(null),
    inicio: dataDaCasaSchema.nullable().default(null),
    fim: dataDaCasaSchema.nullable().default(null),
  })
  .refine((tarefa) => tarefa.modo !== 'aberta' || tarefa.responsavelId === null, {
    message: 'Tarefa livre não tem dono: quem puder, pega.',
    path: ['responsavelId'],
  })
  .refine((tarefa) => !tarefa.bonusDetestada || tarefa.modo === 'rodizio', {
    message: 'O bônus da tarefa detestada só existe em rodízio.',
    path: ['bonusDetestada'],
  })
  .refine((tarefa) => tarefa.prazo === null || tarefa.recorrencia === 'unica', {
    message: 'Prazo só existe em tarefa que acontece uma vez.',
    path: ['prazo'],
  })
  // As regras da obrigatória (ADR-0030) são os CHECKs `obrigatoria_*` de 0020 e
  // 0029 na língua do formulário. Que o responsável seja CRIANÇA é a policy quem
  // decide; aqui só se exige que haja alguém.
  .refine(
    (tarefa) =>
      !tarefa.obrigatoria ||
      (tarefa.modo === 'fixo' && tarefa.recorrencia === 'recorrente' && tarefa.responsavelId !== null),
    {
      message: 'O combinado vale para tarefa Fixa, que repete, com uma criança.',
      path: ['obrigatoria'],
    },
  )
  .refine((tarefa) => !tarefa.obrigatoria || (tarefa.diasDaSemana?.length ?? 0) > 0, {
    message: 'Escolha pelo menos um dia da semana.',
    path: ['diasDaSemana'],
  })
  .refine(
    (tarefa) =>
      tarefa.diasDaSemana === null || new Set(tarefa.diasDaSemana).size === tarefa.diasDaSemana.length,
    { message: 'Cada dia aparece uma vez só.', path: ['diasDaSemana'] },
  )
  .refine((tarefa) => tarefa.diasDaSemana === null || tarefa.recorrencia === 'recorrente', {
    message: 'Dias da semana só existem em tarefa que repete.',
    path: ['diasDaSemana'],
  })
  .refine((tarefa) => tarefa.obrigatoria || (tarefa.inicio === null && tarefa.fim === null), {
    message: 'Período só existe em tarefa do combinado.',
    path: ['fim'],
  })
  .refine((tarefa) => tarefa.inicio === null || tarefa.fim === null || tarefa.fim >= tarefa.inicio, {
    message: 'O fim vem depois do começo.',
    path: ['fim'],
  })

/** Ver `criarTarefaSchema`: editar é mandar o formulário inteiro de novo. */
export const editarTarefaSchema = criarTarefaSchema

export type CriarTarefa = z.infer<typeof criarTarefaSchema>
export type EditarTarefa = z.infer<typeof editarTarefaSchema>
