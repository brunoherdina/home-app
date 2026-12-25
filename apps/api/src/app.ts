import Fastify from 'fastify'
import { config } from './config.js'
import { withUserPlugin } from './plugins/withUser.js'
import { semIdentidadePlugin } from './plugins/semIdentidade.js'
import { rotaSaude } from './routes/saude.js'
import { rotasAuth } from './routes/auth.js'
import { rotasCasa } from './routes/casas.js'
import { rotasSessao } from './routes/sessao.js'
import { rotasConta } from './routes/conta.js'
import { rotasTarefas } from './routes/tarefas.js'
import { rotasPedidos } from './routes/pedidos.js'
import { rotasCompras } from './routes/compras.js'
import { rotasRecompensas } from './routes/recompensas.js'
import { rotasLembretes } from './routes/lembretes.js'
import { rotasProblemas } from './routes/problemas.js'
import { rotasLinks, type OpcoesDosLinks } from './routes/links.js'
import { rotasExclusaoWeb } from './routes/exclusao.js'
import { ErroHttp, PayloadInvalidoError } from './erros.js'
import type { Erro } from '@casa/contracts'
import type { Correio } from './email/correio.js'

type OpcoesDoApp = {
  /** Ver `PROXY_CONFIAVEL` no config. Parâmetro para o teste provar os dois lados. */
  proxyConfiavel?: string
  /** Ver `rotasAuth`. O teste injeta um correio que guarda o código em memória. */
  correio?: Correio
  /** Ver `rotasLinks`. O teste injeta os dois lados: configurado e vazio. */
  links?: OpcoesDosLinks
  /**
   * Ver `rotasProblemas`. O teste injeta o contato, com e sem; ausente, vale o
   * `EMAIL_DE_CONTATO` do config.
   */
  problemas?: { contato: string | undefined }
}

export async function criaApp({
  proxyConfiavel = config.PROXY_CONFIAVEL,
  correio,
  links = { androidSha256: config.ANDROID_CERT_SHA256, appleTeamId: config.APPLE_TEAM_ID },
  problemas,
}: OpcoesDoApp = {}) {
  const app = Fastify({
    // Por endereço, nunca `true`: o `X-Forwarded-For` só é lido quando o socket
    // vem do proxy, e só a entrada que ELE anotou vale como IP do cliente.
    trustProxy: proxyConfiavel || false,
    logger: {
      level: config.NODE_ENV === 'production' ? 'info' : 'debug',
      // Sem body nem header no log: token e payload de dado sensível não viram
      // linha de log (casa-seguranca-privacidade).
      redact: ['req.headers.authorization'],
    },
  })

  // ANTES dos registros, e isso não é estilo: `await app.register(...)` carrega
  // o plugin na hora, e o contexto encapsulado do plugin herda o error handler
  // que existir NAQUELE instante. Definido depois, o handler valeria só para a
  // raiz — toda rota responderia com o envelope padrão do Fastify
  // (`{statusCode, error, message}`) em vez do `erroSchema` do contrato, e a
  // mensagem crua da exceção vazaria para o cliente. Foi assim que a primeira
  // versão desta story devolveu um hash de senha dentro de um 500.
  app.setErrorHandler((erro: Error & { statusCode?: number }, request, reply) => {
    if (erro instanceof ErroHttp) {
      // Erro previsto do domínio é `warn`, não `error`: senha errada é operação
      // normal, e alertar nela treina quem opera a ignorar o log.
      request.log.warn({ codigo: erro.codigo, status: erro.status }, 'requisição recusada')
      const corpo: Erro = { codigo: erro.codigo, mensagem: erro.message }
      // `detalhes` só no payload inválido, e vindo do zod: é o único erro em que
      // o cliente consegue agir sobre o motivo. Credencial e sessão respondem
      // sem detalhe de propósito.
      if (erro instanceof PayloadInvalidoError) corpo.detalhes = erro.detalhes
      return reply.status(erro.status).send(corpo)
    }

    request.log.error({ erro }, 'erro não tratado')
    const corpo: Erro = {
      codigo: 'ERRO_INTERNO',
      mensagem: 'Algo deu errado do nosso lado. Tente de novo daqui a pouco.',
    }
    return reply.status(erro.statusCode ?? 500).send(corpo)
  })

  await app.register(withUserPlugin)
  await app.register(semIdentidadePlugin)
  await app.register(rotaSaude, { prefix: '/api' })
  await app.register(rotasAuth, { prefix: '/api', ...(correio ? { correio } : {}) })
  await app.register(rotasSessao, { prefix: '/api' })
  await app.register(rotasConta, { prefix: '/api', ...(correio ? { correio } : {}) })
  await app.register(rotasCasa, { prefix: '/api' })
  await app.register(rotasTarefas, { prefix: '/api' })
  await app.register(rotasPedidos, { prefix: '/api' })
  await app.register(rotasCompras, { prefix: '/api' })
  await app.register(rotasRecompensas, { prefix: '/api' })
  await app.register(rotasLembretes, { prefix: '/api' })
  await app.register(rotasProblemas, {
    prefix: '/api',
    ...(correio ? { correio } : {}),
    ...(problemas ? { contato: problemas.contato } : {}),
  })
  // Fora de `/api/`: a página do link do convite e o `.well-known` (story 13b).
  await app.register(rotasLinks, links)
  // Fora de `/api/` também: a página para excluir a conta sem o app (ADR-0040).
  await app.register(rotasExclusaoWeb)

  return app
}
