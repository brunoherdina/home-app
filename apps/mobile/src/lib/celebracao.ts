/**
 * O que a criança ainda não comemorou (C3): pontos que um adulto confirmou e
 * trocas que um adulto liberou desde a última vez que ela abriu a tela.
 *
 * Só lógica pura, sem expo: o app guarda o `Visto` no aparelho e chama
 * `oQueCelebrar` com o que acabou de chegar do servidor.
 *
 * Duas escolhas que importam:
 *
 *   * Pontos novos saem da "sua parte", que é a soma de TODAS as conclusões
 *     dela e só cresce. O saldo não serve: ele cai quando uma troca é
 *     liberada, e as duas leituras chegam em momentos diferentes.
 *   * Troca nova é a aprovada depois do `decididoEm` mais novo que ela já viu.
 *     A comparação é entre datas do SERVIDOR; o relógio do aparelho, que a
 *     criança pode mudar, não entra.
 *
 * A primeira vez num aparelho só marca o ponto de partida, sem festa: o
 * aparelho não sabe o que ela já viu em outro.
 */
export type Visto = {
  suaParte: number
  /** O `decididoEm` da troca liberada mais nova que ela já viu, ou `null`. */
  ultimaTroca: string | null
}

export type TrocaLiberada = { id: string; titulo: string | null; minutos: number | null; decididoEm: string | null }

export type Celebracao =
  | { tipo: 'pontos'; pontos: number }
  | { tipo: 'troca'; id: string; titulo: string; minutos: number }

export type Resultado = { celebrar: Celebracao[]; visto: Visto }

function maisNova(trocas: readonly TrocaLiberada[], desde: string | null): string | null {
  let maior = desde
  for (const troca of trocas) {
    if (!troca.decididoEm) continue
    if (maior === null || Date.parse(troca.decididoEm) > Date.parse(maior)) maior = troca.decididoEm
  }
  return maior
}

export function oQueCelebrar(
  anterior: Visto | null,
  agora: { suaParte: number; trocasLiberadas: readonly TrocaLiberada[] },
): Resultado {
  const visto: Visto = {
    suaParte: Math.max(anterior?.suaParte ?? 0, agora.suaParte),
    ultimaTroca: maisNova(agora.trocasLiberadas, anterior?.ultimaTroca ?? null),
  }
  if (anterior === null) return { celebrar: [], visto }

  const celebrar: Celebracao[] = []
  const novos = agora.suaParte - anterior.suaParte
  if (novos > 0) celebrar.push({ tipo: 'pontos', pontos: novos })

  const desde = anterior.ultimaTroca === null ? null : Date.parse(anterior.ultimaTroca)
  const novas = agora.trocasLiberadas
    .filter((troca) => troca.decididoEm && (desde === null || Date.parse(troca.decididoEm) > desde))
    .sort((a, b) => Date.parse(a.decididoEm ?? '') - Date.parse(b.decididoEm ?? ''))
  for (const troca of novas) {
    celebrar.push({ tipo: 'troca', id: troca.id, titulo: troca.titulo ?? 'Troca', minutos: troca.minutos ?? 0 })
  }
  return { celebrar, visto }
}

/** A frase grande da festa. */
export function fraseDaCelebracao(celebracao: Celebracao): string {
  if (celebracao.tipo === 'pontos') {
    return `+${celebracao.pontos} ${celebracao.pontos === 1 ? 'ponto' : 'pontos'}!`
  }
  return 'Troca liberada!'
}

/** A linha de baixo, curta: quem confirmou não aparece (ADR-0010). */
export function detalheDaCelebracao(celebracao: Celebracao): string {
  if (celebracao.tipo === 'pontos') return 'Um adulto confirmou. Muito bem!'
  return celebracao.minutos > 0
    ? `${celebracao.titulo}: pode aproveitar ${celebracao.minutos} minutos.`
    : `${celebracao.titulo}: pode aproveitar.`
}
