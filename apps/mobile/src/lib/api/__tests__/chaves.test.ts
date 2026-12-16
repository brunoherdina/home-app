import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import {
  chaveDaCasa,
  chaveDasCompras,
  chaveDasRecompensas,
  chaveDasTarefas,
  chaveDosPedidos,
  chaveDosPontos,
  chaveDoSaldo,
  depoisDeMudarCompras,
  depoisDeMudarRecompensas,
  depoisDeMudarTarefas,
} from '../chaves'

/**
 * A regra de invalidação do Épico 2 (story 9): mudar uma tarefa deixa velhas
 * as três leituras que a mostram ou dependem dela. O teste é o que impede a
 * próxima mutação de "esquecer os pontos" — a tela continuaria funcionando,
 * só mostrando a soma de antes até o staleTime vencer.
 */
function cacheComTudo() {
  const cache = new QueryClient()
  cache.setQueryData(chaveDasTarefas, [])
  cache.setQueryData(chaveDaCasa, null)
  cache.setQueryData(chaveDosPontos, { suaParte: 0, total: 0 })
  cache.setQueryData(chaveDasCompras, [])
  cache.setQueryData([...chaveDasCompras, 'lista-1'], { itens: [] })
  cache.setQueryData(chaveDasRecompensas, [])
  cache.setQueryData(chaveDosPedidos, [])
  cache.setQueryData([...chaveDoSaldo, 'eu'], { saldo: 0 })
  cache.setQueryData([...chaveDoSaldo, 'crianca-1'], { saldo: 0 })
  cache.setQueryData(['sessao'], true)
  return cache
}

function invalidada(cache: QueryClient, chave: readonly unknown[]): boolean {
  return cache.getQueryState(chave)?.isInvalidated ?? false
}

describe('depois de mudar tarefas', () => {
  it('tarefas, casa e pontos ficam velhos — concluir soma e apagar tira conclusões do total', async () => {
    const cache = cacheComTudo()

    await depoisDeMudarTarefas(cache)

    expect(invalidada(cache, chaveDasTarefas)).toBe(true)
    expect(invalidada(cache, chaveDaCasa)).toBe(true)
    expect(invalidada(cache, chaveDosPontos)).toBe(true)
  })

  it('a sessão não é tocada: invalidá-la refaria o refresh e gastaria um token (ADR-0008)', async () => {
    const cache = cacheComTudo()

    await depoisDeMudarTarefas(cache)

    expect(invalidada(cache, ['sessao'])).toBe(false)
  })
})

describe('lista de compras', () => {
  it('apagar uma tarefa deixa as listas velhas: a ligação com ela some (0013)', async () => {
    const cache = cacheComTudo()

    await depoisDeMudarTarefas(cache)

    expect(invalidada(cache, chaveDasCompras)).toBe(true)
  })

  it('mexer num item invalida a lista de listas e o detalhe, e não as tarefas', async () => {
    const cache = cacheComTudo()

    await depoisDeMudarCompras(cache)

    expect(invalidada(cache, chaveDasCompras)).toBe(true)
    expect(invalidada(cache, [...chaveDasCompras, 'lista-1'])).toBe(true)
    expect(invalidada(cache, chaveDasTarefas)).toBe(false)
  })
})

describe('recompensas e trocas', () => {
  it('confirmar um pedido deixa velho o saldo da criança, no aparelho dela e no do adulto', async () => {
    const cache = cacheComTudo()

    await depoisDeMudarTarefas(cache)

    expect(invalidada(cache, [...chaveDoSaldo, 'eu'])).toBe(true)
    expect(invalidada(cache, [...chaveDoSaldo, 'crianca-1'])).toBe(true)
  })

  it('pedir troca ou mexer numa recompensa invalida recompensas, pedidos e saldo, e não os pontos da casa', async () => {
    const cache = cacheComTudo()

    await depoisDeMudarRecompensas(cache)

    expect(invalidada(cache, chaveDasRecompensas)).toBe(true)
    expect(invalidada(cache, chaveDosPedidos)).toBe(true)
    expect(invalidada(cache, [...chaveDoSaldo, 'eu'])).toBe(true)
    expect(invalidada(cache, chaveDosPontos)).toBe(false)
    expect(invalidada(cache, chaveDasTarefas)).toBe(false)
  })
})
