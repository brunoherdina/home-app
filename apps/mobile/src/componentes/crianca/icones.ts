import type { NomeDeIcone } from '../../design-system/componentes/Icone'

/**
 * O ícone grande da tela da criança (C3), escolhido pelo título da tarefa ou
 * da recompensa. A criança pequena reconhece a figura antes de ler a frase.
 *
 * Só lógica pura, sem expo: roda no vitest. O título não tem categoria no
 * banco, então a escolha é por palavra-chave, sem acento e sem maiúscula, e
 * cada palavra conta a partir do começo de uma palavra do título ("cama" acha
 * "Arrumar a cama", mas "cao" não acha "organização"). Sem palavra conhecida,
 * vale o ícone padrão: a figura é ajuda, nunca informação que falta.
 */
type Regra = { icone: NomeDeIcone; palavras: readonly string[] }

const REGRAS_DE_TAREFA: readonly Regra[] = [
  { icone: 'restaurant', palavras: ['louca', 'prato', 'pia', 'mesa', 'cozinha', 'janta', 'almoco', 'talher'] },
  { icone: 'bed', palavras: ['cama', 'quarto', 'travesseiro', 'lencol'] },
  { icone: 'trash', palavras: ['lixo', 'lixeira', 'reciclave', 'reciclagem'] },
  { icone: 'cube', palavras: ['brinquedo', 'lego', 'boneca', 'carrinho'] },
  { icone: 'shirt', palavras: ['roupa', 'meia', 'camiseta', 'uniforme', 'varal', 'gaveta'] },
  { icone: 'water', palavras: ['banho', 'dente', 'escova', 'toalha'] },
  { icone: 'paw', palavras: ['cachorro', 'gato', 'cao', 'peixe', 'passarinho', 'pet', 'racao'] },
  { icone: 'leaf', palavras: ['planta', 'regar', 'jardim', 'horta', 'flor'] },
  {
    icone: 'book',
    palavras: ['dever', 'licao', 'estud', 'ler', 'leitura', 'livro', 'escola', 'mochila'],
  },
  { icone: 'brush', palavras: ['varr', 'aspira', 'limpa', 'limpeza', 'poeira', 'chao', 'tirar o po'] },
  { icone: 'cart', palavras: ['compra', 'mercado', 'feira', 'padaria'] },
]

const REGRAS_DE_RECOMPENSA: readonly Regra[] = [
  { icone: 'game-controller', palavras: ['videogame', 'video game', 'jogo', 'game', 'console', 'jogar'] },
  { icone: 'tv', palavras: ['tv', 'televisao', 'desenho', 'filme', 'serie', 'youtube'] },
  { icone: 'phone-portrait', palavras: ['celular', 'tablet', 'ipad', 'telefone'] },
  { icone: 'laptop', palavras: ['computador', 'pc', 'notebook'] },
  { icone: 'bicycle', palavras: ['bicicleta', 'bike', 'patinete', 'skate', 'patins'] },
  { icone: 'sunny', palavras: ['parque', 'praca', 'passeio', 'piscina', 'praia', 'brincar fora'] },
  { icone: 'ice-cream', palavras: ['sorvete', 'doce', 'chocolate', 'pipoca', 'bala'] },
]

export const ICONE_PADRAO_DE_TAREFA: NomeDeIcone = 'sparkles'
export const ICONE_PADRAO_DE_RECOMPENSA: NomeDeIcone = 'gift'

/** Minúsculo e sem acento: "Louça" e "louca" são a mesma palavra aqui. */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function escolhe(titulo: string, regras: readonly Regra[], padrao: NomeDeIcone): NomeDeIcone {
  const texto = ` ${semAcento(titulo).replace(/[^a-z0-9]+/g, ' ')}`
  const regra = regras.find((r) => r.palavras.some((palavra) => texto.includes(` ${palavra}`)))
  return regra?.icone ?? padrao
}

export function iconeDaTarefa(titulo: string): NomeDeIcone {
  return escolhe(titulo, REGRAS_DE_TAREFA, ICONE_PADRAO_DE_TAREFA)
}

export function iconeDaRecompensa(titulo: string): NomeDeIcone {
  return escolhe(titulo, REGRAS_DE_RECOMPENSA, ICONE_PADRAO_DE_RECOMPENSA)
}
