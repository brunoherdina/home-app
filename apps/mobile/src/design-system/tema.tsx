import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { StyleSheet } from 'react-native'
import { temas, TEMA_PADRAO, type IdDoTema, type Tema } from './temas'
import { cores } from './tokens'

/**
 * As cores que uma tela usa: os tokens fixos (`cores`) mais a cor principal do
 * tema escolhido. `principal` substitui o antigo `cores.principal` em tudo que é
 * acento de interface; `cores.principal` continua existindo, mas só como uma das
 * cores de MORADOR (moradores.cor), que não muda com o tema de ninguém.
 */
export type Paleta = typeof cores & Omit<Tema, 'id' | 'nome'>

export type CorDaPaleta = {
  [Chave in keyof Paleta]: Paleta[Chave] extends string ? Chave : never
}[keyof Paleta]

function paletaDe(tema: Tema): Paleta {
  return {
    ...cores,
    principal: tema.principal,
    principalClaro: tema.principalClaro,
    sobrePrincipal: tema.sobrePrincipal,
  }
}

/** Uma paleta por tema, montada uma vez: o objeto é estável entre renders. */
const PALETAS = Object.fromEntries(
  Object.values(temas).map((tema) => [tema.id, paletaDe(tema)]),
) as Record<IdDoTema, Paleta>

type ValorDoTema = {
  tema: Tema
  paleta: Paleta
  escolheTema: (id: IdDoTema) => void
}

/**
 * Sem provedor, o padrão: um componente desenhado fora da árvore (teste,
 * storybook futuro) continua com a cara de sempre em vez de quebrar.
 */
const ContextoDoTema = createContext<ValorDoTema>({
  tema: temas[TEMA_PADRAO],
  paleta: PALETAS[TEMA_PADRAO],
  escolheTema: () => {},
})

/**
 * O tema vive no layout raiz, que sabe ler e gravar a escolha
 * (`lib/temaGuardado.ts`). O design system só recebe o id e avisa a troca: não
 * importa armazenamento, como não importa API.
 */
export function ProvedorDeTema({
  id,
  aoEscolher,
  children,
}: {
  id: IdDoTema
  aoEscolher: (id: IdDoTema) => void
  children: ReactNode
}) {
  const valor = useMemo<ValorDoTema>(
    () => ({ tema: temas[id], paleta: PALETAS[id], escolheTema: aoEscolher }),
    [id, aoEscolher],
  )
  return <ContextoDoTema.Provider value={valor}>{children}</ContextoDoTema.Provider>
}

export function useTema() {
  return useContext(ContextoDoTema)
}

/** As cores da tela, já com a principal do tema. Para `color=` e afins. */
export function useCores(): Paleta {
  return useContext(ContextoDoTema).paleta
}

/**
 * `StyleSheet.create` que acompanha o tema. Troca
 *
 *     const estilos = StyleSheet.create({ ... cores.principal ... })
 *
 * por
 *
 *     const useEstilos = criaEstilos((cores) => ({ ... cores.principal ... }))
 *     // e, dentro do componente:
 *     const estilos = useEstilos()
 *
 * O parâmetro se chama `cores` de propósito: o corpo do estilo continua igual,
 * só passa a ler a paleta do tema em vez do token fixo. O resultado fica em
 * cache por tema, então o `StyleSheet.create` roda uma vez por tema e não a
 * cada render.
 *
 * Tela sem cor principal no estilo não precisa disto: o `StyleSheet.create`
 * de sempre, com os tokens fixos, continua certo.
 */
export function criaEstilos<T extends StyleSheet.NamedStyles<T>>(
  fabrica: (cores: Paleta) => T & StyleSheet.NamedStyles<unknown>,
): () => T {
  const porTema = new Map<IdDoTema, T>()
  return function useEstilos() {
    const { tema, paleta } = useContext(ContextoDoTema)
    let estilos = porTema.get(tema.id)
    if (!estilos) {
      estilos = StyleSheet.create(fabrica(paleta))
      porTema.set(tema.id, estilos)
    }
    return estilos
  }
}
