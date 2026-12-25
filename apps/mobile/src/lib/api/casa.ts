import {
  bonusDaCasaSchema,
  casaPovoadaSchema,
  metaDaCasaSchema,
  mudancasDoBonusSchema,
  casaSchema,
  type BonusDaCasa,
  type Casa,
  type CasaPovoada,
  type CombinarMeta,
  type CriarCasa,
  type MetaDaCasa,
  type MudancasDoBonus,
} from '@casa/contracts'
import { ErroDaApi, requisita } from './cliente'

/** Chave única da casa no cache — a tela e o boot leem a MESMA entrada. */
export { chaveDaCasa, chaveDaMeta, chaveDasMudancasDoBonus, chaveDoBonus } from './chaves'

/**
 * `null` = a conta existe e ainda não tem casa.
 *
 * Na rede isso é `404 SEM_CASA`, e está certo assim: o recurso não existe. No
 * cliente vira `null` porque, para o app, "ainda não criou a casa" é um ESTADO
 * esperado do boot — o ramo do criador da Fase 0 — e não uma falha. Deixá-lo
 * chegar como erro faria a tela ter de destrinchar `codigo` para saber se
 * mostra "tente de novo" ou o formulário de criar casa.
 *
 * Só o `SEM_CASA` é traduzido. Qualquer outro erro sobe: 401 é sessão, 500 é
 * servidor, e nenhum dos dois significa casa inexistente.
 */
export async function buscaCasa(): Promise<CasaPovoada | null> {
  try {
    return await requisita('/api/casa', {
      valida: (dado) => casaPovoadaSchema.parse(dado),
    })
  } catch (erro) {
    if (erro instanceof ErroDaApi && erro.codigo === 'SEM_CASA') return null
    throw erro
  }
}

/**
 * Devolve só a casa recém-criada, não a casa povoada: quem semeia o template é
 * o backend (story 6), e o app relê `GET /api/casa` para descobrir o que
 * nasceu. Montar a lista aqui a partir do que o app "sabe" que o template tem
 * seria duplicar conteúdo de produto no cliente.
 */
export function criaCasa(dados: CriarCasa): Promise<Casa> {
  return requisita('/api/casas', {
    method: 'POST',
    body: JSON.stringify(dados),
    valida: (dado) => casaSchema.parse(dado),
  })
}

/** O bônus da tarefa detestada (ADR-0038): ligado ou não, e quanto vale. */
export function buscaBonusDaCasa(): Promise<BonusDaCasa> {
  return requisita('/api/casa/bonus', { valida: (dado) => bonusDaCasaSchema.parse(dado) })
}

/** O registro das mudanças do bônus e a proposta que espera. Só adulto. */
export function buscaMudancasDoBonus(): Promise<MudancasDoBonus> {
  return requisita('/api/casa/bonus/mudancas', { valida: (dado) => mudancasDoBonusSchema.parse(dado) })
}

/** Propõe mudar o bônus; vale quando todos os adultos aprovarem. */
export function propoeMudancaDoBonus(dados: BonusDaCasa): Promise<MudancasDoBonus> {
  return requisita('/api/casa/bonus/mudancas', {
    method: 'POST',
    body: JSON.stringify(dados),
    valida: (dado) => mudancasDoBonusSchema.parse(dado),
  })
}

export function aprovaMudancaDoBonus(id: string): Promise<MudancasDoBonus> {
  return requisita(`/api/casa/bonus/mudancas/${id}/aprovacao`, {
    method: 'POST',
    body: '{}',
    valida: (dado) => mudancasDoBonusSchema.parse(dado),
  })
}

/** Recusa; quando é de quem propôs, cancela. */
export function recusaMudancaDoBonus(id: string): Promise<MudancasDoBonus> {
  return requisita(`/api/casa/bonus/mudancas/${id}/recusa`, {
    method: 'POST',
    body: '{}',
    valida: (dado) => mudancasDoBonusSchema.parse(dado),
  })
}

/** A meta da semana e quanto a CASA já juntou (ADR-0042). Nunca por pessoa. */
export function buscaMeta(): Promise<MetaDaCasa> {
  return requisita('/api/casa/meta', { valida: (dado) => metaDaCasaSchema.parse(dado) })
}

/** Combina a meta, ou troca a que existe. Qualquer adulto. */
export function combinaMeta(dados: CombinarMeta): Promise<MetaDaCasa> {
  return requisita('/api/casa/meta', {
    method: 'PUT',
    body: JSON.stringify(dados),
    valida: (dado) => metaDaCasaSchema.parse(dado),
  })
}

export async function tiraMeta(): Promise<void> {
  await requisita('/api/casa/meta', { method: 'DELETE', valida: () => undefined })
}
