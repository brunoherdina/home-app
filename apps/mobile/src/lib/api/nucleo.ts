/**
 * Núcleo do cliente HTTP — lógica pura, sem nenhum import de expo-*.
 *
 * A separação existe para o interceptor de sessão rodar em teste Node
 * (vitest) sem mock pesado de Expo: baseUrl, fetch e sessão chegam injetados.
 * cliente.ts é o fio fino que liga isto ao runtime do app.
 */
import { parDeTokensSchema } from '@casa/contracts'
import type { SessaoDoCliente } from '../sessao/sessao'

export class ErroDaApi extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem)
  }
}

/**
 * Falha que NÃO é o servidor negando a credencial: rede fora, timeout, 5xx.
 * Ganha código próprio porque a UI (story 9) decide coisas opostas a partir
 * dele — "tente de novo" aqui, "entre de novo" no SESSAO_EXPIRADA.
 * `status: 0` = a request nem chegou a ter resposta.
 */
function erroTransitorio(status: number) {
  return new ErroDaApi(
    status,
    'SEM_CONEXAO',
    'Não conseguimos falar com o Nosso Canto agora. Tente de novo daqui a pouco.',
  )
}

/**
 * Rotas públicas de auth, isentas do interceptor: 401 nelas é **resposta**,
 * não sessão vencida.
 *
 * `/api/auth/login` devolve 401 de propósito para credencial inválida — sem a
 * isenção, errar a senha renovaria a sessão à toa e, se ela estivesse viva
 * (trocar de conta, criar conta já logado), o POST seria REPETIDO contra o
 * rate limit do próprio login. `refresh` é o endpoint da renovação: renovar
 * para renovar seria recursão.
 */
const SEM_RENOVACAO = /^\/api\/auth\/(login|register|refresh)\b/

/**
 * Quanto uma request espera pela resposta antes de desistir.
 *
 * O fetch do React Native não tem prazo nenhum. Com o telefone numa rede que
 * não alcança a API (dados móveis apontando para um IP de LAN), o pacote se
 * perde em silêncio e o botão gira por uns dois minutos, até o sistema
 * desistir da conexão — sem dizer nada. Quinze segundos cobrem uma rede ruim
 * de verdade e ainda devolvem "sem conexão" enquanto a pessoa está olhando.
 */
const PRAZO_PADRAO_MS = 15_000

export type OpcoesDoNucleo = {
  baseUrl: string
  sessao: SessaoDoCliente
  /** Injetável para teste; no app é o fetch global do React Native. */
  fetchFn?: typeof fetch
  /** Injetável para teste; no app é `PRAZO_PADRAO_MS`. */
  prazoMs?: number
}

export type Requisita = <T>(
  caminho: string,
  opcoes: RequestInit & { valida: (dado: unknown) => T },
) => Promise<T>

export type Cliente = {
  requisita: Requisita
  /**
   * Troca o refresh guardado no cofre por um par novo — a reidratação da
   * sessão no boot (ADR-0008: o access só vive em memória, então todo início a
   * frio começa sem nenhum).
   *
   * `true` = a sessão vive; `false` = o servidor NEGOU o refresh (ou não havia
   * nenhum) e o cofre já foi limpo; **lança** quando a renovação apenas não
   * pôde acontecer agora. Os três estados são os três destinos do boot: casa,
   * tela de entrar, e "sem conexão — tente de novo" — que não é login.
   *
   * Existe além do interceptor porque o interceptor reage a um 401, e no boot
   * esse 401 seria PROVOCADO: a primeira request sairia sem `Authorization`
   * só para tomar a recusa que já se sabe que vem. Restaurar antes troca três
   * idas ao servidor por duas e dá ao splash um único `await` para segurar.
   * Compartilha o single-flight com o interceptor — restauração e um 401
   * concorrente não geram dois refreshes com o mesmo token.
   */
  restauraSessao: () => Promise<boolean>
}

export function criaRequisita({
  baseUrl,
  sessao,
  fetchFn = fetch,
  prazoMs = PRAZO_PADRAO_MS,
}: OpcoesDoNucleo): Cliente {
  let refreshEmVoo: Promise<boolean> | null = null

  /**
   * O fetch com prazo. Qualquer falha antes de haver resposta — rede fora,
   * DNS, prazo estourado — vira `SEM_CONEXAO`: sem isso a tela recebia um
   * `TypeError` cru e mostrava "algo deu errado", que não diz à pessoa que
   * basta tentar de novo.
   */
  async function buscaComPrazo(url: string, init: RequestInit): Promise<Response> {
    const desistencia = new AbortController()
    const prazo = setTimeout(() => desistencia.abort(), prazoMs)
    // Quem chama ainda pode cancelar por conta própria.
    init.signal?.addEventListener('abort', () => desistencia.abort())
    try {
      return await fetchFn(url, { ...init, signal: desistencia.signal })
    } catch {
      throw erroTransitorio(0)
    } finally {
      clearTimeout(prazo)
    }
  }

  /** Toda request sai com o access da memória — se houver um (ADR-0008). */
  function executa(caminho: string, init: RequestInit): Promise<Response> {
    const accessToken = sessao.leAccessToken()
    return buscaComPrazo(`${baseUrl}${caminho}`, {
      ...init,
      headers: {
        // Só quando HÁ corpo. O Fastify recusa `application/json` com corpo
        // vazio (FST_ERR_CTP_EMPTY_JSON_BODY, 400) — e request sem corpo é
        // caminho normal aqui: gerar convite, apagar tarefa. Declarar o tipo
        // de um corpo que não existe fazia essas duas falharem no servidor.
        ...(init.body != null ? { 'content-type': 'application/json' } : {}),
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
        ...init.headers,
      },
    })
  }

  /**
   * Single-flight: N requests paralelas que tomaram 401 compartilham UMA
   * chamada de refresh. É a contraparte cliente da janela de graça do
   * ADR-0008 — com rotação a cada uso e detecção de reuso no servidor, dois
   * refreshes concorrentes com o mesmo token pareceriam vazamento e
   * revogariam a família inteira de tokens. O cliente evita provocar essa
   * corrida em vez de depender só da tolerância do servidor.
   */
  function renovaSessao(): Promise<boolean> {
    refreshEmVoo ??= executaRefresh().finally(() => {
      refreshEmVoo = null
    })
    return refreshEmVoo
  }

  /**
   * Devolve `true` se renovou, `false` se o servidor NEGOU a credencial —
   * e **lança** quando a renovação apenas não pôde acontecer agora — seja
   * porque a rede não foi, seja porque o cofre não pôde ser lido.
   *
   * A distinção é a regra central deste arquivo: `sessao.expira()` apaga o
   * refresh do secure store, e credencial apagada não volta. Só o servidor
   * pode declarar a credencial morta; rede ruim e API reiniciando, não. Sem
   * isso, o metrô sem sinal ou um 502 de 20 s do proxy produziriam
   * exatamente o logout que o ADR-0008 existe para eliminar — e por queda de
   * rede, não pelos 7 dias que a ADR ataca.
   */
  async function executaRefresh(): Promise<boolean> {
    let refreshToken: string | null
    try {
      refreshToken = await sessao.leRefreshToken()
    } catch {
      // Cofre ilegível não é cofre vazio. O secure store falha por condição
      // passageira — Keychain `WHEN_UNLOCKED` com o device bloqueado, restore
      // de backup no Android — e nesses casos o refresh continua lá, válido.
      // Cair no ramo de ausência abaixo chamaria `expira()` →
      // `deleteItemAsync`, que funciona com o device bloqueado: a credencial
      // boa morreria por não ter sido lida, e não volta.
      throw erroTransitorio(0)
    }

    if (!refreshToken) {
      // Sem refresh guardado não há o que renovar. `encerra` e não `expira`: o
      // evento de expiração é um AVISO de que a sessão morreu sem a pessoa
      // pedir, e aqui não havia sessão para morrer — é o estado normal de quem
      // abre o app pela primeira vez. Emitindo, o boot vira laço: quem escuta o
      // evento limpa o cache e navega para a tela de entrar, a limpeza faz a
      // restauração rodar de novo, e ela emite de novo. Quem tinha uma request
      // em voo não perde o sinal: o `false` vira `SESSAO_EXPIRADA` logo abaixo.
      await sessao.encerra()
      return false
    }

    // Rede fora, DNS, prazo estourado: ninguém negou nada. `buscaComPrazo`
    // lança `SEM_CONEXAO`, o cofre fica, e o próximo 401 tenta de novo. O
    // prazo importa aqui também: no boot o splash espera por esta chamada.
    const resposta = await buscaComPrazo(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })

    // Negação explícita (refresh revogado, reusado ou expirado — ADR-0008):
    // é aqui, e só aqui, que a credencial é destruída.
    if (resposta.status === 401 || resposta.status === 403) {
      await sessao.expira()
      return false
    }

    // 500/502/503: a API está fora do ar, o refresh continua válido.
    if (!resposta.ok) throw erroTransitorio(resposta.status)

    // Rotação (ADR-0008): o par novo substitui o antigo imediatamente —
    // reapresentar o refresh consumido dispararia a detecção de reuso.
    // Corpo fora do contrato também não é negação: o erro sobe (como em
    // `valida` no fim de `requisita`) sem levar o cofre junto.
    await sessao.guardaTokens(parDeTokensSchema.parse(await resposta.json()))
    return true
  }

  async function requisita<T>(
    caminho: string,
    opcoes: RequestInit & { valida: (dado: unknown) => T },
  ): Promise<T> {
    const { valida, ...init } = opcoes
    let resposta = await executa(caminho, init)

    // A isenção precisa vir antes do bloco: `requisita` é o único ponto de
    // saída HTTP do app, então login e register da story 9 passam por aqui
    // obrigatoriamente — e o 401 deles é a resposta esperada.
    if (resposta.status === 401 && !SEM_RENOVACAO.test(caminho)) {
      if (!(await renovaSessao())) {
        // renovaSessao já limpou a sessão e emitiu o evento de expiração.
        throw new ErroDaApi(401, 'SESSAO_EXPIRADA', 'A sessão expirou. Entre de novo.')
      }
      // Repete UMA única vez, com o access recém-rotacionado. Um segundo 401
      // significa que o problema não é expiração — desistir evita loop de refresh.
      resposta = await executa(caminho, init)
      if (resposta.status === 401) {
        await sessao.expira()
        throw new ErroDaApi(401, 'SESSAO_EXPIRADA', 'A sessão expirou. Entre de novo.')
      }
    }

    const corpo: unknown = await resposta.json().catch(() => null)

    if (!resposta.ok) {
      const erro = corpo as { codigo?: string; mensagem?: string } | null
      throw new ErroDaApi(
        resposta.status,
        erro?.codigo ?? 'ERRO_DESCONHECIDO',
        erro?.mensagem ?? 'Algo deu errado do nosso lado. Tente de novo daqui a pouco.',
      )
    }

    // Valida a resposta com o mesmo schema zod que a API usou para produzi-la
    // (ADR-0009). Contrato quebrado aparece aqui, não três telas adiante.
    return valida(corpo)
  }

  return { requisita, restauraSessao: renovaSessao }
}
