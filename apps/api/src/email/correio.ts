/**
 * O transporte de e-mail da API (ADR-0018 / ADR-0020 / ADR-0025).
 *
 * Interface estreita de propósito: um método por e-mail que a API manda (o
 * código de recuperação e o de confirmar o e-mail). Um `envia(para, assunto, html)` genérico convidaria cada rota a
 * montar o próprio texto, e o conteúdo do e-mail é parte do fluxo de segurança
 * (o que ele diz, o que ele NÃO diz), não detalhe de quem chama.
 */
export type Correio = {
  /** `log` é o do request: o aviso de "e-mail não saiu" fica ao lado da requisição que o pediu. */
  enviaCodigoDeRecuperacao(pedido: PedidoDeEnvio, log: Log): Promise<void>
  /** Código de confirmar o e-mail (ADR-0025). `minutosDeValidade` aqui é 24h em minutos. */
  enviaCodigoDeVerificacao(pedido: PedidoDeEnvio, log: Log): Promise<void>
  /**
   * "Reportar um problema" (conformidade com o Google Play): o relato vai para
   * o contato do Nosso Canto. Diferente dos códigos, quem chama espera o envio:
   * a pessoa precisa saber se o relato chegou.
   */
  enviaRelatoDeProblema(envio: EnvioDeRelato, log: Log): Promise<void>
}

export type PedidoDeEnvio = { para: string; codigo: string; minutosDeValidade: number }

/** `para` é o contato (`EMAIL_DE_CONTATO`); `moradorId` é quem relatou, para responder e investigar. */
export type EnvioDeRelato = { para: string; texto: string; moradorId: string }

export type Log = {
  warn(obj: object, msg: string): void
  error(obj: object, msg: string): void
}

/** Texto do e-mail. Exportado para o teste conferir o que vai e o que não vai nele. */
export function textoDoCodigo(codigo: string, minutosDeValidade: number) {
  const assunto = `${codigo} é o seu código do Nosso Canto`
  const texto = [
    'Oi!',
    '',
    `Seu código para criar uma senha nova no Nosso Canto é ${codigo}.`,
    '',
    `Ele vale por ${minutosDeValidade} minutos e só pode ser usado uma vez.`,
    '',
    'Se não foi você, está tudo certo: sua senha continua a mesma e você pode ignorar este e-mail.',
    '',
    'Um abraço,',
    'Nosso Canto',
  ].join('\n')
  return { assunto, texto }
}

/** Texto do e-mail de confirmação. Não diz que a conta trava: ela não trava. */
export function textoDaVerificacao(codigo: string, minutosDeValidade: number) {
  const horas = Math.round(minutosDeValidade / 60)
  const assunto = `${codigo} confirma o seu e-mail no Nosso Canto`
  const texto = [
    'Oi!',
    '',
    `Seu código para confirmar este e-mail no Nosso Canto é ${codigo}.`,
    '',
    `Ele vale por ${horas} horas e só pode ser usado uma vez.`,
    '',
    'Se você não criou uma conta no Nosso Canto, pode ignorar este e-mail. Nada muda para você.',
    '',
    'Um abraço,',
    'Nosso Canto',
  ].join('\n')
  return { assunto, texto }
}

/**
 * Texto do relato. O assunto não leva o relato: ele pode ter dado de alguém da
 * casa, e assunto aparece em notificação e lista de e-mails.
 */
export function textoDoRelato(texto: string, moradorId: string) {
  const assunto = 'Problema relatado no app'
  const corpo = [
    `Relato enviado pelo app por um morador (id ${moradorId}):`,
    '',
    texto,
  ].join('\n')
  return { assunto, texto: corpo }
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
  async function manda(para: string, assunto: string, texto: string) {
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
  }
  return {
    async enviaCodigoDeRecuperacao({ para, codigo, minutosDeValidade }) {
      const { assunto, texto } = textoDoCodigo(codigo, minutosDeValidade)
      await manda(para, assunto, texto)
    },
    async enviaCodigoDeVerificacao({ para, codigo, minutosDeValidade }) {
      const { assunto, texto } = textoDaVerificacao(codigo, minutosDeValidade)
      await manda(para, assunto, texto)
    },
    async enviaRelatoDeProblema({ para, texto, moradorId }) {
      const relato = textoDoRelato(texto, moradorId)
      await manda(para, relato.assunto, relato.texto)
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
    async enviaCodigoDeVerificacao({ para, codigo }, log) {
      if (ambiente === 'production') {
        log.error({}, 'RESEND_API_KEY ausente: o e-mail de confirmação não foi enviado')
        return
      }
      log.warn({ para, codigo }, 'sem RESEND_API_KEY: código de confirmação só no log (desenvolvimento)')
    },
    /**
     * Sem transporte o relato não chega a ninguém, então em produção é erro
     * para quem relatou (a rota devolve 503). Em desenvolvimento vai para o log.
     */
    async enviaRelatoDeProblema({ moradorId, texto }, log) {
      if (ambiente === 'production') {
        throw new Error('RESEND_API_KEY ausente: o relato de problema não foi enviado')
      }
      log.warn({ moradorId, texto }, 'sem RESEND_API_KEY: relato de problema só no log (desenvolvimento)')
    },
  }
}
