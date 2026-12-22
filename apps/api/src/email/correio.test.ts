import { describe, expect, it, vi } from 'vitest'
import {
  criaCorreioResend,
  criaCorreioSemTransporte,
  textoDaVerificacao,
  textoDoCodigo,
  textoDoRelato,
} from './correio.js'

const pedido = { para: 'a@b.com', codigo: '012345', minutosDeValidade: 15 }
const log = () => ({ warn: vi.fn(), error: vi.fn() })

describe('correio', () => {
  it('o e-mail leva o código e a validade, e diz o que fazer se não foi você', () => {
    const { assunto, texto } = textoDoCodigo('012345', 15)
    expect(assunto).toContain('012345')
    expect(texto).toContain('012345')
    expect(texto).toContain('15 minutos')
    expect(texto).toContain('pode ignorar')
  })

  it('Resend: POST com a chave no header e o remetente configurado', async () => {
    const fetch = vi.fn(async () => new Response('{"id":"x"}', { status: 200 }))
    const correio = criaCorreioResend({ chave: 're_teste', remetente: 'Casa <c@d.com>', fetch })
    await correio.enviaCodigoDeRecuperacao(pedido, log())

    expect(fetch).toHaveBeenCalledOnce()
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.resend.com/emails')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer re_teste')
    expect(JSON.parse(String(init.body))).toMatchObject({ from: 'Casa <c@d.com>', to: ['a@b.com'] })
  })

  it('Resend recusando vira erro (a rota loga), sem engolir em silêncio', async () => {
    const fetch = vi.fn(async () => new Response('{"message":"domain not verified"}', { status: 403 }))
    const correio = criaCorreioResend({ chave: 're_teste', remetente: 'Casa <c@d.com>', fetch })
    await expect(correio.enviaCodigoDeRecuperacao(pedido, log())).rejects.toThrow(/403/)
  })

  it('sem chave em PRODUÇÃO: avisa que não enviou e o código NÃO vai para o log', async () => {
    const l = log()
    await criaCorreioSemTransporte('production').enviaCodigoDeRecuperacao(pedido, l)
    expect(l.error).toHaveBeenCalledOnce()
    expect(JSON.stringify([l.error.mock.calls, l.warn.mock.calls])).not.toContain('012345')
  })

  it('sem chave em desenvolvimento: o código vai para o log, para testar sem caixa de e-mail', async () => {
    const l = log()
    await criaCorreioSemTransporte('development').enviaCodigoDeRecuperacao(pedido, l)
    expect(JSON.stringify(l.warn.mock.calls)).toContain('012345')
  })

  it('o e-mail de confirmação leva o código, vale 24 horas e não fala em senha', () => {
    const { assunto, texto } = textoDaVerificacao('987654', 24 * 60)
    expect(assunto).toContain('987654')
    expect(texto).toContain('987654')
    expect(texto).toContain('24 horas')
    expect(texto).not.toMatch(/senha/i)
  })

  it('Resend: a confirmação também sai pelo mesmo POST', async () => {
    const fetch = vi.fn(async () => new Response('{"id":"x"}', { status: 200 }))
    const correio = criaCorreioResend({ chave: 're_teste', remetente: 'Casa <c@d.com>', fetch })
    await correio.enviaCodigoDeVerificacao({ ...pedido, minutosDeValidade: 24 * 60 }, log())
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(String(init.body)).subject).toContain('012345')
  })

  it('sem chave em PRODUÇÃO: a confirmação também não vaza o código no log', async () => {
    const l = log()
    await criaCorreioSemTransporte('production').enviaCodigoDeVerificacao(pedido, l)
    expect(l.error).toHaveBeenCalledOnce()
    expect(JSON.stringify([l.error.mock.calls, l.warn.mock.calls])).not.toContain('012345')
  })

  it('relato: o assunto não leva o texto, e o corpo leva o texto e quem mandou', () => {
    const { assunto, texto } = textoDoRelato('Tarefa com palavrão na casa', 'morador-1')
    expect(assunto).not.toContain('palavrão')
    expect(texto).toContain('Tarefa com palavrão na casa')
    expect(texto).toContain('morador-1')
  })

  it('Resend: o relato vai para o contato pelo mesmo POST', async () => {
    const fetch = vi.fn(async () => new Response('{"id":"x"}', { status: 200 }))
    const correio = criaCorreioResend({ chave: 're_teste', remetente: 'Casa <c@d.com>', fetch })
    await correio.enviaRelatoDeProblema(
      { para: 'contato@exemplo.com', texto: 'Algo estranho na lista', moradorId: 'm1' },
      log(),
    )
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    const corpo = JSON.parse(String(init.body))
    expect(corpo.to).toEqual(['contato@exemplo.com'])
    expect(corpo.text).toContain('Algo estranho na lista')
  })

  it('sem chave em PRODUÇÃO: o relato falha alto, para a pessoa saber que não chegou', async () => {
    await expect(
      criaCorreioSemTransporte('production').enviaRelatoDeProblema(
        { para: 'contato@exemplo.com', texto: 'x'.repeat(20), moradorId: 'm1' },
        log(),
      ),
    ).rejects.toThrow()
  })
})
