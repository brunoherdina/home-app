import { z } from 'zod'
import type { Aviso } from './textos.js'

/**
 * Entrega dos avisos pelo serviço de push do Expo (ADR-0043), que fala com o
 * Google e a Apple. É o único lugar que conhece esse endereço.
 *
 * A entrega tem dois tempos: o Expo aceita e devolve um recibo (`ticket`), e
 * uns 15 minutos depois diz se o Google ou a Apple aceitou. É nessa segunda
 * resposta que aparece o aparelho que apagou o app, e a credencial do Firebase
 * faltando ou vencida.
 */
const ENVIO = 'https://exp.host/--/api/v2/push/send'
const RECIBOS = 'https://exp.host/--/api/v2/push/getReceipts'
/** Limites do serviço: 100 mensagens por envio, 1000 recibos por consulta. */
const POR_ENVIO = 100
const POR_CONSULTA = 1000
const ESPERA_DO_RECIBO_MS = 15 * 60_000
/** O Expo apaga o recibo em 24 horas; depois disso não há o que perguntar. */
const VIDA_DO_RECIBO_MS = 24 * 60 * 60_000
const LIMITE_DE_REDE_MS = 15_000

export type Mensagem = { token: string; aviso: Aviso }
export type LogDoCarteiro = { info(texto: string): void; error(texto: string): void }

const resultadoSchema = z.object({
  status: z.enum(['ok', 'error']),
  id: z.string().optional(),
  details: z.object({ error: z.string().optional() }).loose().optional(),
})
const envioSchema = z.object({ data: z.array(resultadoSchema) })
const recibosSchema = z.object({ data: z.record(z.string(), resultadoSchema) })

const APARELHO_SUMIU = 'DeviceNotRegistered'

export type Carteiro = {
  /** Manda e devolve os endereços que não existem mais. */
  entrega(mensagens: readonly Mensagem[]): Promise<string[]>
  /** Confere os recibos que já venceram a espera. Também devolve os que sumiram. */
  confere(): Promise<string[]>
}

export function criaCarteiro({
  fetch,
  log,
  agora = Date.now,
}: {
  fetch: typeof globalThis.fetch
  log: LogDoCarteiro
  agora?: () => number
}): Carteiro {
  // Em memória: se o worker reinicia, perde-se a conferência de uns avisos, e
  // o próximo envio ao mesmo aparelho a refaz.
  const recibos = new Map<string, { token: string; em: number }>()

  async function posta(url: string, corpo: unknown): Promise<unknown> {
    const resposta = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(LIMITE_DE_REDE_MS),
    })
    // Sem o corpo no erro: ele pode repetir endereços de entrega.
    if (!resposta.ok) throw new Error(`serviço de push respondeu ${resposta.status}`)
    return resposta.json()
  }

  /** Junta os motivos num log só, sem endereço nenhum. */
  function registraFalhas(motivos: readonly string[]) {
    if (motivos.length === 0) return
    const contagem = new Map<string, number>()
    for (const motivo of motivos) contagem.set(motivo, (contagem.get(motivo) ?? 0) + 1)
    log.error(`avisos não entregues: ${[...contagem].map(([motivo, n]) => `${motivo} (${n})`).join(', ')}`)
  }

  return {
    async entrega(mensagens) {
      const sumiram: string[] = []
      const falhas: string[] = []
      for (let i = 0; i < mensagens.length; i += POR_ENVIO) {
        const lote = mensagens.slice(i, i + POR_ENVIO)
        try {
          const { data } = envioSchema.parse(
            await posta(
              ENVIO,
              lote.map(({ token, aviso }) => ({
                to: token,
                title: aviso.titulo,
                body: aviso.corpo,
                channelId: aviso.canal,
                // Lembrete velho não serve: se o celular ficou desligado, some.
                ttl: 4 * 60 * 60,
              })),
            ),
          )
          // A resposta vem na ordem do envio.
          data.forEach((resultado, n) => {
            const token = lote[n]?.token
            if (!token) return
            if (resultado.status === 'ok') {
              if (resultado.id) recibos.set(resultado.id, { token, em: agora() })
            } else if (resultado.details?.error === APARELHO_SUMIU) sumiram.push(token)
            else falhas.push(resultado.details?.error ?? 'sem motivo')
          })
        } catch (erro) {
          // Um lote que falha não segura os outros. Não tenta de novo: não dá
          // para saber se saiu, e dois avisos iguais é pior que nenhum.
          falhas.push(...lote.map(() => (erro instanceof Error ? erro.message : 'erro')))
        }
      }
      registraFalhas(falhas)
      return sumiram
    },

    async confere() {
      const sumiram: string[] = []
      const falhas: string[] = []
      const prontos: string[] = []
      for (const [id, { em }] of recibos) {
        const idade = agora() - em
        if (idade > VIDA_DO_RECIBO_MS) recibos.delete(id)
        else if (idade >= ESPERA_DO_RECIBO_MS && prontos.length < POR_CONSULTA) prontos.push(id)
      }
      if (prontos.length === 0) return sumiram

      const { data } = recibosSchema.parse(await posta(RECIBOS, { ids: prontos }))
      for (const [id, resultado] of Object.entries(data)) {
        const recibo = recibos.get(id)
        recibos.delete(id)
        if (!recibo || resultado.status === 'ok') continue
        if (resultado.details?.error === APARELHO_SUMIU) sumiram.push(recibo.token)
        else falhas.push(resultado.details?.error ?? 'sem motivo')
      }
      registraFalhas(falhas)
      return sumiram
    },
  }
}
