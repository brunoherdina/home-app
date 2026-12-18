/**
 * Tokens do Casa — único lugar do app onde cor literal é permitida.
 *
 * A guarda `npm run guards` reprova `#hex` e `rgba()` fora deste diretório. A
 * regra nasce junto com os tokens de propósito: depois da primeira tela, virar
 * mutirão de conserto em vez de guarda-corpo.
 *
 * > [!warning] Valores provisórios
 * > Os nomes vêm da identidade já definida (handoff §5); os valores hex ainda
 * > NÃO foram exportados do Figma. Substituir pelo `tokens.json` real antes da
 * > primeira tela de produto — não desenhar em cima destes.
 */
/**
 * Cores FIXAS. A cor principal da interface (botão, link, aba ativa) não sai
 * daqui: vem do tema que a pessoa escolheu, por `useCores()` ou `criaEstilos`
 * (design-system/tema.tsx). `moss` e `mossClaro` ficam como uma das cores de
 * MORADOR e como os valores do tema padrão (Musgo); uma tela não os usa como
 * acento (guarda 10 de scripts/guards).
 */
export const cores = {
  moss: '#4A5D3A', // base — PROVISÓRIO
  amber: '#E0A33E', // moeda de pontos — PROVISÓRIO
  coral: '#E5705C', // streak / ofensiva — PROVISÓRIO
  lime: '#8FBF57', // sucesso — PROVISÓRIO
  tinta: '#1C1B18', // PROVISÓRIO
  papel: '#FAF8F3', // PROVISÓRIO
  cinza: '#6F6C64', // PROVISÓRIO
  /** Fundo do cartão: um degrau acima do papel, para separar sem contorno. */
  superficie: '#FFFFFF', // PROVISÓRIO
  /** Linha suave: divisória e contorno de campo, mais leve que o cinza do texto. */
  linha: '#E4DFD3', // PROVISÓRIO
  /** Fundo da pílula de pontos (âmbar bem claro). */
  amberClaro: '#FBEED6', // PROVISÓRIO
  /** Fundo de botão suave e de coisa "sua" (musgo bem claro). */
  mossClaro: '#E7ECDF', // PROVISÓRIO
  /** Fundo do que pede atenção, como o Para confirmar. */
  coralClaro: '#FBE6E1', // PROVISÓRIO
} as const

/** Escala de espaçamento em passos de 4 — mesma origem que as cores (handoff §5). */
export const espacos = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const

/**
 * Display: Bricolage Grotesque · UI: Plus Jakarta Sans (handoff §5), carregadas
 * pelo `useFonts` do layout raiz a partir de `@expo-google-fonts/*`.
 *
 * Cada peso é uma FAMÍLIA, não um `fontWeight`: com fonte própria, o Android
 * ignora o `fontWeight` (ou desenha um negrito falso) e o iOS escolhe o arquivo
 * pelo nome. Por isso a guarda reprova `fontWeight` fora deste diretório: o
 * peso vem de `pesos.*` ou de um estilo de `textos`.
 */
export const fontes = {
  display: 'BricolageGrotesque_700Bold',
  displayMedio: 'BricolageGrotesque_600SemiBold',
  ui: 'PlusJakartaSans_400Regular',
  uiMedio: 'PlusJakartaSans_600SemiBold',
  uiForte: 'PlusJakartaSans_700Bold',
} as const

/** Peso da fonte de UI, para somar a um estilo de `textos`. */
export const pesos = {
  regular: { fontFamily: fontes.ui },
  medio: { fontFamily: fontes.uiMedio },
  forte: { fontFamily: fontes.uiForte },
} as const

/**
 * Escala de texto. `titulo` e `subtitulo` usam a fonte display; o resto, a de
 * UI. `rotulo` é o cabeçalho pequeno de seção (maiúsculo, espaçado).
 */
export const textos = {
  titulo: { fontFamily: fontes.display, fontSize: 28, lineHeight: 34 },
  subtitulo: { fontFamily: fontes.displayMedio, fontSize: 20, lineHeight: 26 },
  corpo: { fontFamily: fontes.ui, fontSize: 16, lineHeight: 24 },
  legenda: { fontFamily: fontes.ui, fontSize: 13, lineHeight: 18 },
  rotulo: {
    fontFamily: fontes.uiForte,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
} as const

/**
 * Sombra do cartão. Leve de propósito: separa o cartão do papel sem parecer
 * botão flutuando. `elevation` é o Android; o resto, o iOS.
 */
export const sombras = {
  cartao: {
    shadowColor: '#1C1B18',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  flutuante: {
    shadowColor: '#1C1B18',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
} as const

export type Cor = keyof typeof cores

/**
 * Paleta que o morador escolhe para si na Fase 0.
 *
 * São os tokens da marca reusados, e não uma paleta nova: `moradores.cor`
 * guarda o NOME do token (contracts/morador.ts), então inventar cores aqui
 * seria inventar identidade visual antes do `tokens.json` chegar do Figma —
 * exatamente o que o aviso deste arquivo manda não fazer. Quando a paleta real
 * aterrissar, esta lista cresce e `corSchema` vira `z.enum` com os mesmos nomes.
 *
 * Quatro opções é escolha de produto, não limitação: a Fase 0 tem orçamento de
 * um minuto, e grade de cor com vinte quadrados é onde esse minuto vaza.
 */
export const coresDeMorador = ['moss', 'amber', 'coral', 'lime'] as const

export type CorDeMorador = (typeof coresDeMorador)[number]

/**
 * Raios de canto. Mesma origem provisória das cores — existem para a tela não
 * espalhar `borderRadius: 12` literal, que é como valor mágico vira dívida.
 */
export const raios = {
  sm: 8,
  md: 12,
  lg: 20,
  /** Pílula: chip de cor, chip de tipo de casa. */
  pilula: 999,
} as const
