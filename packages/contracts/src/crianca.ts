import { z } from 'zod'
import { apelidoSchema, corSchema, moradorPublicoSchema } from './morador'
import { codigoDeConviteSchema } from './convite'

/**
 * Criança moradora (ADR-0019): cadastro por um adulto e pareamento do aparelho
 * dela por código. O código usa o MESMO alfabeto e a mesma normalização do
 * convite (Crockford, 6 caracteres): é o mesmo gesto de digitar, e a criança
 * erra O por 0 tanto quanto um adulto.
 */

/** Validade do código de pareamento. Quem decide é o default do banco (0010); o número aqui é para a tela. */
export const MINUTOS_DE_VALIDADE_DO_PAREAMENTO = 15

/**
 * `POST /api/casa/criancas` — um adulto cadastra uma criança na própria casa.
 *
 * `souResponsavel` é a declaração de quem cadastra: é pai, mãe ou responsável
 * legal e autoriza o cadastro (LGPD art. 14, ADR-0023). Só `true` passa, e o
 * banco recusa de novo sem ela (`cria_crianca()`, 0015).
 */
export const criarCriancaSchema = z.object({
  apelido: apelidoSchema,
  cor: corSchema,
  souResponsavel: z.literal(true, {
    error: 'Confirme que você é responsável pela criança para cadastrar.',
  }),
})

export const criancaSchema = moradorPublicoSchema

/** Resposta de `POST /api/casa/criancas/:id/pareamentos` — o código só aparece aqui, uma vez. */
export const pareamentoSchema = z.object({
  codigo: z.string(),
  expiraEm: z.iso.datetime(),
})

/** `POST /api/auth/pareamento` — o aparelho da criança troca o código por uma sessão. */
export const parearAparelhoSchema = z.object({
  codigo: codigoDeConviteSchema,
})

export type CriarCrianca = z.infer<typeof criarCriancaSchema>
export type Crianca = z.infer<typeof criancaSchema>
export type Pareamento = z.infer<typeof pareamentoSchema>
export type ParearAparelho = z.infer<typeof parearAparelhoSchema>

/** O maior limite de pontos por dia que um adulto escolhe. Espelha o CHECK `limite_diario_de_1_a_500` (0021). */
export const LIMITE_DIARIO_MAXIMO = 500

/** Quando o saldo zera (ADR-0032): num dia do mês, num dia da semana, ou nunca. */
export const ZERA_EM = ['mes', 'semana', 'nunca'] as const
export type ZeraEm = (typeof ZERA_EM)[number]

/**
 * O padrão sem ajustes gravados: zera todo dia 1º. Espelha os DEFAULTs de
 * `ajustes_da_crianca` e `periodo_dos_pontos` (0022).
 */
export const ZERA_PADRAO = { zeraEm: 'mes', zeraNoDia: 1 } as const satisfies {
  zeraEm: ZeraEm
  zeraNoDia: number | null
}

/**
 * Os ajustes de UMA criança (ADR-0031, ADR-0032), que um adulto da casa
 * configura: `GET`/`PUT /api/casa/criancas/:id/ajustes` (o adulto) e
 * `GET /api/eu/ajustes` (a criança, os dela).
 *
 * `limiteDiario`: quantos pontos ela pode gastar em trocas num dia, contando
 * as liberadas e as que esperam um adulto. `null` é sem limite, o padrão.
 *
 * `zeraEm` + `zeraNoDia`: quando o saldo volta a zero, à meia-noite do relógio
 * da casa. `mes` com o dia do mês (1 a 31; em mês mais curto, o último dia),
 * `semana` com o dia da semana (0 = domingo … 6 = sábado), `nunca` sem dia.
 * Espelha o CHECK `zera_no_dia_combina` (0022).
 *
 * `strictObject`: é a regra de uma criança, nunca uma lista.
 */
export const ajustesDaCriancaSchema = z
  .strictObject({
    limiteDiario: z.number().int().min(1).max(LIMITE_DIARIO_MAXIMO).nullable(),
    zeraEm: z.enum(ZERA_EM),
    zeraNoDia: z.number().int().min(0).max(31).nullable(),
  })
  .superRefine(({ zeraEm, zeraNoDia }, ctx) => {
    const combina =
      zeraEm === 'mes'
        ? zeraNoDia !== null && zeraNoDia >= 1 && zeraNoDia <= 31
        : zeraEm === 'semana'
          ? zeraNoDia !== null && zeraNoDia >= 0 && zeraNoDia <= 6
          : zeraNoDia === null
    if (combina) return
    ctx.addIssue({
      code: 'custom',
      path: ['zeraNoDia'],
      message:
        zeraEm === 'mes'
          ? 'Escolha um dia do mês, de 1 a 31.'
          : zeraEm === 'semana'
            ? 'Escolha um dia da semana.'
            : 'Sem dia quando os pontos não zeram.',
    })
  })

/** `PUT` manda os ajustes inteiros, como o formulário de tarefa. */
export const editarAjustesDaCriancaSchema = ajustesDaCriancaSchema

export type AjustesDaCrianca = z.infer<typeof ajustesDaCriancaSchema>

export type ZeraOsPontos = Pick<AjustesDaCrianca, 'zeraEm' | 'zeraNoDia'>

// ── O período dos pontos (ADR-0032), a mesma conta de `inicio_do_periodo` e
// `proxima_virada` (0022), para o app avisar a criança e não reservar troca
// de um período que já virou. Datas no formato do dia da casa, 'AAAA-MM-DD'.

const DIA_EM_MS = 24 * 60 * 60 * 1000

function paraData(dia: string): Date {
  return new Date(`${dia}T00:00:00Z`)
}

function paraDia(data: Date): string {
  return data.toISOString().slice(0, 10)
}

function somaDias(dia: string, dias: number): string {
  return paraDia(new Date(paraData(dia).getTime() + dias * DIA_EM_MS))
}

/** O dia em que zera no mês de `ano`/`mes` (0 a 11): o escolhido, ou o último do mês. */
function diaDeZerarNoMes(ano: number, mes: number, zeraNoDia: number): string {
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate()
  return paraDia(new Date(Date.UTC(ano, mes, Math.min(zeraNoDia, ultimo))))
}

/**
 * O primeiro dia do período em que `dia` cai: a última virada, contando o
 * próprio dia. `null` quando os pontos nunca zeram.
 */
export function inicioDoPeriodo(dia: string, zera: ZeraOsPontos): string | null {
  if (zera.zeraEm === 'nunca' || zera.zeraNoDia === null) return null
  const data = paraData(dia)
  if (zera.zeraEm === 'semana') {
    return somaDias(dia, -((data.getUTCDay() - zera.zeraNoDia + 7) % 7))
  }
  const ano = data.getUTCFullYear()
  const mes = data.getUTCMonth()
  const desteMes = diaDeZerarNoMes(ano, mes, zera.zeraNoDia)
  return dia >= desteMes ? desteMes : diaDeZerarNoMes(ano, mes - 1, zera.zeraNoDia)
}

/** O dia da próxima virada depois de `dia`: os pontos somem à meia-noite que o abre. `null` se nunca zeram. */
export function proximaVirada(dia: string, zera: ZeraOsPontos): string | null {
  const inicio = inicioDoPeriodo(dia, zera)
  if (inicio === null || zera.zeraNoDia === null) return null
  if (zera.zeraEm === 'semana') return somaDias(inicio, 7)
  const data = paraData(inicio)
  return diaDeZerarNoMes(data.getUTCFullYear(), data.getUTCMonth() + 1, zera.zeraNoDia)
}
