/**
 * Temas de cor do Casa: a pessoa escolhe a COR PRINCIPAL do app.
 *
 * Só a cor principal muda. O âmbar continua sendo pontos, o coral continua
 * pedindo atenção e o limão continua sendo sucesso em todos os temas: são
 * significado, não enfeite, e um tema que pintasse o botão de coral faria o
 * "Concluir" parecer erro. O papel, a tinta e o cinza também ficam, e é isso
 * que deixa o contraste previsível — cada tema só precisa provar três pares
 * (ver `__tests__/temas.test.ts`).
 *
 * Arquivo puro, sem React nem React Native, para o teste de contraste rodar
 * em Node (vitest.config.mts).
 */

export type Tema = {
  id: IdDoTema
  /** Nome que a pessoa lê na escolha. Copy curta, uma palavra. */
  nome: string
  /** Botão principal, aba ativa, texto de link, títulos de destaque. */
  principal: string
  /** Fundo de botão suave e de coisa "sua", um tom bem claro da principal. */
  principalClaro: string
  /** Texto e ícone em cima da principal (o rótulo do botão primário). */
  sobrePrincipal: string
}

export const idsDeTema = ['musgo', 'mar', 'uva', 'framboesa', 'pinho', 'grafite'] as const

export type IdDoTema = (typeof idsDeTema)[number]

/**
 * Seis temas: escolha que cabe numa linha do celular sem virar paleta de
 * pintor. Os tons são escuros o bastante para o branco ler em cima (botão) e
 * para eles mesmos lerem em cima do papel e do próprio claro (link, chip
 * escolhido) com folga sobre os 4,5:1 do WCAG AA.
 */
export const temas: Record<IdDoTema, Tema> = {
  musgo: {
    id: 'musgo',
    nome: 'Musgo',
    principal: '#4A5D3A',
    principalClaro: '#E7ECDF',
    sobrePrincipal: '#FFFFFF',
  },
  mar: {
    id: 'mar',
    nome: 'Mar',
    principal: '#2B5D87',
    principalClaro: '#E0EAF3',
    sobrePrincipal: '#FFFFFF',
  },
  uva: {
    id: 'uva',
    nome: 'Uva',
    principal: '#66489A',
    principalClaro: '#ECE5F5',
    sobrePrincipal: '#FFFFFF',
  },
  framboesa: {
    id: 'framboesa',
    nome: 'Framboesa',
    principal: '#9B3A68',
    principalClaro: '#F6E2EC',
    sobrePrincipal: '#FFFFFF',
  },
  pinho: {
    id: 'pinho',
    nome: 'Pinho',
    principal: '#2D6A62',
    principalClaro: '#DDEDEA',
    sobrePrincipal: '#FFFFFF',
  },
  grafite: {
    id: 'grafite',
    nome: 'Grafite',
    principal: '#3E3C37',
    principalClaro: '#E8E6E1',
    sobrePrincipal: '#FFFFFF',
  },
}

/** O tema de quem nunca escolheu: o verde da identidade original do Casa. */
export const TEMA_PADRAO: IdDoTema = 'musgo'

/**
 * Lê um id vindo de fora (o que ficou guardado no aparelho) sem confiar nele:
 * um valor velho ou corrompido cai no padrão em vez de quebrar a tela.
 */
export function temaPorId(id: string | null | undefined): Tema {
  return (idsDeTema as readonly string[]).includes(id ?? '') ? temas[id as IdDoTema] : temas[TEMA_PADRAO]
}

/** Contraste WCAG 2.1 entre duas cores `#RRGGBB`, de 1 a 21. */
export function contraste(a: string, b: string): number {
  const [maior, menor] = [luminancia(a), luminancia(b)].sort((x, y) => y - x)
  return (maior + 0.05) / (menor + 0.05)
}

function luminancia(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16)
  const canais = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((valor) => {
    const c = valor / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * canais[0] + 0.7152 * canais[1] + 0.0722 * canais[2]
}
