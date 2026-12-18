import * as SplashScreen from 'expo-splash-screen'

type Ouvinte = () => void

const ouvintes = new Set<Ouvinte>()
let escondida = false

/**
 * A saída do splash nativo, num lugar só.
 *
 * Quem decide QUANDO o splash sai continua sendo o boot (`app/index.tsx`) e o
 * link de convite inválido (`app/convite/[codigo].tsx`). Este módulo só avisa
 * a `AberturaAnimada` que o splash saiu, para ela fazer a transição por cima da
 * primeira tela. Sem o aviso, a animação não teria como saber o momento: o
 * splash nativo cobre tudo e não emite evento.
 */
export const abertura = {
  async esconde() {
    if (escondida) return
    escondida = true
    try {
      await SplashScreen.hideAsync()
    } finally {
      for (const ouvinte of ouvintes) ouvinte()
      ouvintes.clear()
    }
  },

  /** Chama `ouvinte` quando o splash sair (na hora, se já saiu). Devolve o cancelamento. */
  aoEsconder(ouvinte: Ouvinte): () => void {
    if (escondida) {
      ouvinte()
      return () => {}
    }
    ouvintes.add(ouvinte)
    return () => ouvintes.delete(ouvinte)
  },
}
