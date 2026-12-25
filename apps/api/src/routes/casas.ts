import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import rateLimit from '@fastify/rate-limit'
import { z } from 'zod'
import {
  bonusDaCasaSchema,
  casaPovoadaSchema,
  combinarMetaSchema,
  metaDaCasaSchema,
  mudancasDoBonusSchema,
  casaSchema,
  conviteSchema,
  criarCasaSchema,
  criarCriancaSchema,
  criancaSchema,
  entrarComCodigoSchema,
  parametrosDeConviteSchema,
  pareamentoSchema,
  uuidSchema,
} from '@casa/contracts'
import {
  aprovaMudancaDoBonus,
  leBonusDaCasa,
  leMudancasDoBonus,
  propoeMudancaDoBonus,
  recusaMudancaDoBonus,
} from '../casa/bonus.js'
import { cancelaConvite, criaConvite, entraComConvite } from '../casa/convite.js'
import { criaCrianca, geraPareamento, removeCrianca, revogaSessoesDaCrianca } from '../casa/crianca.js'
import { combinaMeta, leMetaDaCasa, tiraMeta } from '../casa/meta.js'
import { criaCasa, leCasaPovoada } from '../casa/servico.js'
import { ErroHttp } from '../erros.js'
import { exigeIdentidade } from '../plugins/exigeIdentidade.js'
import { valida } from './valida.js'

const parametrosDeCrianca = z.object({ id: uuidSchema })
const parametrosDeMudanca = z.object({ id: uuidSchema })

/**
 * A cota é por conta. `exigeIdentidade` já rodou (é `onRequest`, e o rate limit
 * do plugin corre depois), então `usuarioId` está preenchido; o `?? ip` é rede
 * de segurança para o caso de a ordem dos ganchos mudar — sem ele, um
 * `undefined` faria todo mundo compartilhar o mesmo balde.
 */
function chaveDaIdentidade(request: FastifyRequest): string {
  return request.usuarioId ?? request.ip
}

/**
 * As rotas da Fase 0 depois que a identidade existe: criar casa, convidar,
 * entrar por convite e ler a casa povoada.
 *
 * O `onRequest` vale para este plugin inteiro e para nada além dele: é o
 * encapsulamento do Fastify usado no sentido oposto ao de `/api/auth`, onde ele
 * limita o rate limit. Hook de identidade global quebraria `/api/saude` e as
 * próprias rotas de auth — quem ainda não tem token não pode ser barrado por
 * não ter token.
 */
export const rotasCasa: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', exigeIdentidade)

  // `global: false`: o plugin fica disponível e nenhuma rota herda cota — quem
  // define é o `config` de cada uma. Hoje só o aceite de convite tem.
  //
  // O `errorResponseBuilder` repete o de `/api/auth` pelo mesmo motivo que está
  // documentado lá: o que o builder devolve é LANÇADO, e sem um `ErroHttp` de
  // verdade o error handler não reconhece o tipo, cai no ramo genérico e o 429
  // vira 500 com "Algo quebrou aqui dentro" — o limite funciona e mente sobre
  // o motivo.
  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: () =>
      new ErroHttp(429, 'MUITAS_TENTATIVAS', 'Muitas tentativas. Espere um pouco e tente de novo.'),
  })

  app.post('/casas', async (request, reply) => {
    const dados = valida(criarCasaSchema, request.body)
    const casa = await request.withUser((db) => criaCasa(db, dados))
    return reply.status(201).send(casaSchema.parse(casa))
  })

  app.post('/convites', async (request, reply) => {
    const convite = await request.withUser((db) => criaConvite(db))
    return reply.status(201).send(conviteSchema.parse(convite))
  })

  app.delete('/convites/:codigo', async (request, reply) => {
    const { codigo } = valida(parametrosDeConviteSchema, request.params)
    await request.withUser((db) => cancelaConvite(db, codigo))
    return reply.status(204).send()
  })

  /**
   * O ramo *tem convite* da Fase 0.
   *
   * Rate limit próprio e apertado — é a única rota da API em que acertar um
   * palpite dá acesso a dado de outra casa. 32^6 códigos com pouquíssimos vivos
   * por vez já tornam o sorteio inviável; o limite é o que garante que
   * "inviável" não vire "demorado, mas automatizável".
   *
   * A chave é a IDENTIDADE, não o IP: as duas pessoas de uma casa entram pelo
   * mesmo NAT doméstico, e um limite por IP faria a segunda esperar pela
   * primeira. Contra quem cria contas para multiplicar a cota, quem segura é o
   * limite de registro (10/h, `routes/auth.ts`) — e criar conta é bem mais caro
   * que chutar código.
   */
  app.post(
    '/casas/entrar',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 hour', keyGenerator: chaveDaIdentidade } },
    },
    async (request, reply) => {
      const { codigo } = valida(entrarComCodigoSchema, request.body)
      const casa = await request.withUser((db) => entraComConvite(db, codigo))
      return reply.send(casaSchema.parse(casa))
    },
  )

  /** ADR-0019 — um adulto cadastra uma criança na própria casa. */
  app.post('/casa/criancas', async (request, reply) => {
    const dados = valida(criarCriancaSchema, request.body)
    const crianca = await request.withUser((db) => criaCrianca(db, dados))
    return reply.status(201).send(criancaSchema.parse(crianca))
  })

  /**
   * Gera o código que liga o aparelho da criança. Rate limit por identidade:
   * gerar código não dá acesso a nada sozinho, mas um adulto não precisa de
   * mais do que alguns por hora.
   */
  app.post(
    '/casa/criancas/:id/pareamentos',
    {
      config: { rateLimit: { max: 20, timeWindow: '1 hour', keyGenerator: chaveDaIdentidade } },
    },
    async (request, reply) => {
      const { id } = valida(parametrosDeCrianca, request.params)
      const pareamento = await request.withUser((db) => geraPareamento(db, id))
      return reply.status(201).send(pareamentoSchema.parse(pareamento))
    },
  )

  /** Desliga os aparelhos da criança (perdeu o tablet, trocou de aparelho). */
  app.delete('/casa/criancas/:id/sessoes', async (request, reply) => {
    const { id } = valida(parametrosDeCrianca, request.params)
    await request.withUser((db) => revogaSessoesDaCrianca(db, id))
    return reply.status(204).send()
  })

  /**
   * ADR-0023 — um adulto remove a criança da casa e os dados que são só dela.
   * Os pontos das tarefas feitas ficam no total da casa, sem nome.
   */
  app.delete('/casa/criancas/:id', async (request, reply) => {
    const { id } = valida(parametrosDeCrianca, request.params)
    await request.withUser((db) => removeCrianca(db, id))
    return reply.status(204).send()
  })

  /** ADR-0038 — o bônus da tarefa detestada: ligado ou não, e quanto vale. */
  app.get('/casa/bonus', async (request, reply) => {
    const bonus = await request.withUser((db) => leBonusDaCasa(db))
    return reply.send(bonusDaCasaSchema.parse(bonus))
  })

  /**
   * O registro das mudanças do bônus e a proposta que espera (só adulto).
   * Mudar o bônus precisa do sim de todos os adultos; as regras são do banco
   * (funções de 0027), e as quatro rotas devolvem o registro inteiro.
   */
  app.get('/casa/bonus/mudancas', async (request, reply) => {
    const mudancas = await request.withUser((db) => leMudancasDoBonus(db))
    return reply.send(mudancasDoBonusSchema.parse(mudancas))
  })

  app.post('/casa/bonus/mudancas', async (request, reply) => {
    const dados = valida(bonusDaCasaSchema, request.body)
    const mudancas = await request.withUser((db) => propoeMudancaDoBonus(db, dados))
    return reply.status(201).send(mudancasDoBonusSchema.parse(mudancas))
  })

  app.post('/casa/bonus/mudancas/:id/aprovacao', async (request, reply) => {
    const { id } = valida(parametrosDeMudanca, request.params)
    const mudancas = await request.withUser((db) => aprovaMudancaDoBonus(db, id))
    return reply.send(mudancasDoBonusSchema.parse(mudancas))
  })

  app.post('/casa/bonus/mudancas/:id/recusa', async (request, reply) => {
    const { id } = valida(parametrosDeMudanca, request.params)
    const mudancas = await request.withUser((db) => recusaMudancaDoBonus(db, id))
    return reply.send(mudancasDoBonusSchema.parse(mudancas))
  })

  /**
   * ADR-0042 — a meta da semana e o quanto a casa já juntou. Todo mundo lê;
   * combinar, trocar e tirar é de qualquer adulto. `metaDaCasaSchema` é strict:
   * a resposta não tem lugar para pontos por pessoa.
   */
  app.get('/casa/meta', async (request, reply) => {
    const meta = await request.withUser((db) => leMetaDaCasa(db))
    return reply.send(metaDaCasaSchema.parse(meta))
  })

  app.put('/casa/meta', async (request, reply) => {
    const dados = valida(combinarMetaSchema, request.body)
    const meta = await request.withUser((db) => combinaMeta(db, dados))
    return reply.send(metaDaCasaSchema.parse(meta))
  })

  app.delete('/casa/meta', async (request, reply) => {
    await request.withUser((db) => tiraMeta(db))
    return reply.status(204).send()
  })

  app.get('/casa', async (request, reply) => {
    const povoada = await request.withUser((db) => leCasaPovoada(db))

    // 404 e não 200 com `null`: "ainda não tem casa" é um lugar diferente do
    // app (a Fase 0), não um estado vazio da tela da casa. O código é o que o
    // cliente usa para rotear — a mensagem é para humano.
    if (!povoada) {
      throw new ErroHttp(404, 'SEM_CASA', 'Você ainda não tem uma casa.')
    }

    return reply.send(casaPovoadaSchema.parse(povoada))
  })
}
