/**
 * Como cada tela da pilha entra (layout raiz, `app/_layout.tsx`).
 *
 * Lógica pura, sem react-native, para rodar no teste em Node: quem chama passa
 * a plataforma e se "reduzir movimento" está ligado.
 *
 * - iOS: o padrão do sistema. Tela empurrada desliza da direita e formulário
 *   sobe como folha (`presentation: 'modal'`); é o que o iPhone já ensina.
 * - Android: sem isto, formulário e tela empurrada entram iguais, e o
 *   formulário não parece "por cima" da aba. Formulário sobe de baixo; tela
 *   empurrada desliza da direita, como no iOS.
 * - Troca de lugar, e não passo à frente (boot, entrar, as abas, criar a casa):
 *   esmaece. Entrar no app não é "ir mais fundo", e deslizar ali daria a
 *   impressão de que dá para voltar para a tela de senha.
 * - "Reduzir movimento" ligado: só esmaece, nas duas plataformas.
 */
export type Transicao = 'default' | 'fade' | 'slide_from_bottom' | 'ios_from_right'

/**
 * As rotas que abrem por cima das abas (as mesmas com `presentation: 'modal'`
 * no layout raiz). Rota nova de formulário entra aqui também.
 */
export const TELAS_POR_CIMA: ReadonlySet<string> = new Set([
  'tarefa/nova',
  'tarefa/[id]',
  'casa/convidar',
  'casa/nova-crianca',
  'casa/aparelho/[id]',
  'casa/nova-recompensa',
  'casa/recompensa/[id]',
  'compras/nova',
  'compras/editar/[id]',
])

/** Lugares do app em que se chega trocando de tela, sem voltar. */
export const TELAS_DE_TROCA: ReadonlySet<string> = new Set(['index', 'entrar', '(abas)', 'nova-casa'])

export function transicaoDaTela(
  rota: string,
  plataforma: string,
  semMovimento: boolean,
): Transicao {
  if (semMovimento || TELAS_DE_TROCA.has(rota)) return 'fade'
  if (plataforma !== 'android') return 'default'
  return TELAS_POR_CIMA.has(rota) ? 'slide_from_bottom' : 'ios_from_right'
}
