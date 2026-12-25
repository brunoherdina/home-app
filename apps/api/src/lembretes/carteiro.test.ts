import { describe, expect, it, vi } from 'vitest'
import { criaCarteiro, type Mensagem } from './carteiro.js'
import { avisoDePedido, lembreteDoDia } from './textos.js'

const MINUTO = 60_000
const mensagem = (n: number): Mensagem => ({ token: `ExponentPushToken[t${n}]`, aviso: lembreteDoDia(n) })
const resposta = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status })

function monta(respostas: Array<Response | Error>) {
  const fetch = vi.fn(async () => {
    const proxima = respostas.shift()
    if (proxima instanceof Error) throw proxima
    return proxima ?? resposta({ data: [] })
  })
  const log = { info: vi.fn(), error: vi.fn() }
  const relogio = { agora: 0 }
  const carteiro = criaCarteiro({ fetch: fetch as unknown as typeof globalThis.fetch, log, agora: () => relogio.agora })
  const corpoDe = (n: number) => JSON.parse(String((fetch.mock.calls[n] as unknown as [string, RequestInit])[1].body))
  const urlDe = (n: number) => (fetch.mock.calls[n] as unknown as [string])[0]
  return { carteiro, fetch, log, relogio, corpoDe, urlDe }
}

describe('textos', () => {
  it('singular e plural, sem dizer qual tarefa nem quem pediu', () => {
    expect(lembreteDoDia(1).corpo).toBe('Hoje tem 1 tarefa com você.')
    expect(lembreteDoDia(3).corpo).toBe('Hoje tem 3 tarefas com você.')
    expect(avisoDePedido(1).corpo).toBe('Tem 1 pedido para você confirmar.')
    expect(avisoDePedido(2).corpo).toBe('Tem 2 pedidos para você confirmar.')
  })
})

describe('carteiro', () => {
  it('manda o aviso no canal certo', async () => {
    const { carteiro, corpoDe } = monta([resposta({ data: [{ status: 'ok', id: 'r1' }] })])
    await carteiro.entrega([mensagem(2)])
    expect(corpoDe(0)).toEqual([
      expect.objectContaining({ to: 'ExponentPushToken[t2]', body: 'Hoje tem 2 tarefas com você.', channelId: 'lembretes' }),
    ])
  })

  it('divide em lotes de 100, e um lote que falha não segura o outro nem é repetido', async () => {
    const { carteiro, fetch, corpoDe, log } = monta([new Error('sem rede'), resposta({ data: [{ status: 'ok', id: 'r' }] })])
    await carteiro.entrega(Array.from({ length: 101 }, (_, n) => mensagem(n)))
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(corpoDe(0)).toHaveLength(100)
    expect(corpoDe(1)).toHaveLength(1)
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining('sem rede (100)'))
  })

  it('devolve quem apagou o app, e registra o resto sem o endereço', async () => {
    const { carteiro, log } = monta([
      resposta({
        data: [
          { status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } },
          { status: 'error', message: 'ExponentPushToken[t2]', details: { error: 'InvalidCredentials' } },
        ],
      }),
    ])
    expect(await carteiro.entrega([mensagem(1), mensagem(2)])).toEqual(['ExponentPushToken[t1]'])
    expect(log.error).toHaveBeenCalledWith('avisos não entregues: InvalidCredentials (1)')
  })

  it('confere o recibo só depois de 15 minutos, uma vez', async () => {
    const { carteiro, fetch, relogio, corpoDe, urlDe } = monta([
      resposta({ data: [{ status: 'ok', id: 'r1' }] }),
      resposta({ data: { r1: { status: 'error', details: { error: 'DeviceNotRegistered' } } } }),
    ])
    await carteiro.entrega([mensagem(1)])
    relogio.agora = 14 * MINUTO
    expect(await carteiro.confere()).toEqual([])
    expect(fetch).toHaveBeenCalledTimes(1)
    relogio.agora = 15 * MINUTO
    expect(await carteiro.confere()).toEqual(['ExponentPushToken[t1]'])
    expect(urlDe(1)).toContain('getReceipts')
    expect(corpoDe(1)).toEqual({ ids: ['r1'] })
    expect(await carteiro.confere()).toEqual([])
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('recibo que não chega em 24 horas é esquecido', async () => {
    const { carteiro, fetch, relogio } = monta([resposta({ data: [{ status: 'ok', id: 'r1' }] })])
    await carteiro.entrega([mensagem(1)])
    relogio.agora = 25 * 60 * MINUTO
    expect(await carteiro.confere()).toEqual([])
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
