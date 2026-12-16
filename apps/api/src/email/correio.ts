/**
 * O transporte de e-mail da API (ADR-0018 / ADR-0020).
 *
 * Interface estreita de propósito: hoje só existe UM e-mail, o do código de
 * recuperação. Um `envia(para, assunto, html)` genérico convidaria cada rota a
 * montar o próprio texto, e o conteúdo do e-mail é parte do fluxo de segurança
 * (o que ele diz, o que ele NÃO diz), não detalhe de quem chama.
 */
export type Correio = {
  /** `log` é o do request: o aviso de "e-mail não saiu" fica ao lado da requisição que o pediu. */
  enviaCodigoDeRecuperacao(pedido: PedidoDeEnvio, log: Log): Promise<void>
}

export type PedidoDeEnvio = { para: string; codigo: string; minutosDeValidade: number }

export type Log = {
  warn(obj: object, msg: string): void
  error(obj: object, msg: string): void
}

/** Texto do e-mail. Exportado para o teste conferir o que vai e o que não vai nele. */
export function textoDoCodigo(codigo: string, minutosDeValidade: number) {
  const assunto = `${codigo} é o seu código do Casa`
  const texto = [
    `Seu código para criar uma senha nova no Casa é ${codigo}.`,
    '',
    `Ele vale por ${minutosDeValidade} minutos e só pode ser usado uma vez.`,
    '',
    'Se não foi você que pediu, pode ignorar este e-mail: sua senha continua a mesma.',
  ].join('\n')
  return { assunto, texto }
}

/**
 * Resend por `fetch` direto, sem o SDK: é uma chamada HTTP só, e uma
 * dependência a mais na imagem da API por um POST não se paga.
 * Documentação: https://resend.com/docs/api-reference/emails/send-email
 */
export function criaCorreioResend(opcoes: {
  chave: string
  remetente: string
  fetch?: typeof fetch
}): Correio {
  const enviar = opcoes.fetch ?? fetch
  return {
    async enviaCodigoDeRecuperacao({ para, codigo, minutosDeValidade }) {
      const { assunto, texto } = textoDoCodigo(codigo, minutosDeValidade)
      const resposta = await enviar('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${opcoes.chave}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ from: opcoes.remetente, to: [para], subject: assunto, text: texto }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!resposta.ok) {
        // O corpo do erro do Resend não tem o código nem a chave; o status e a
        // mensagem bastam para diagnosticar (domínio não verificado, chave
        // revogada, limite do plano).
        const corpo = await resposta.text().catch(() => '')
        throw new Error(`Resend recusou o envio (status=${resposta.status}): ${corpo.slice(0, 300)}`)
      }
    },
  }
}

/**
 * Sem chave do Resend. Em desenvolvimento, o código vai para o log — é como se
 * testa o fluxo inteiro no celular sem caixa de e-mail. Em produção, NUNCA: o
 * log da VPS não é canal para credencial, e quem lê o log não é quem esqueceu a
 * senha. Lá fica só o aviso de que o e-mail não saiu.
 */
export function criaCorreioSemTransporte(ambiente: string): Correio {
  return {
    async enviaCodigoDeRecuperacao({ para, codigo }, log) {
      if (ambiente === 'production') {
        log.error({}, 'RESEND_API_KEY ausente: o e-mail de recuperação de senha não foi enviado')
        return
      }
      log.warn({ para, codigo }, 'sem RESEND_API_KEY: código de recuperação só no log (desenvolvimento)')
    },
  }
}
