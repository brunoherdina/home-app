import type { Opcao } from '../design-system/componentes/Chips'
import { cores, coresDeMorador, type CorDeMorador } from '../design-system/tokens'

/**
 * O nome de cada cor é copy de produto, não token — por isso mora aqui e não em
 * `design-system/tokens.ts`, que é a fonte dos VALORES. A amostra vem do token;
 * o que é gravado em `moradores.cor` é o nome dele, nunca o hex
 * (contracts/morador.ts). Serve ao cadastro do adulto e ao da criança.
 */
const NOMES_DE_COR: Record<CorDeMorador, string> = {
  moss: 'Musgo',
  amber: 'Âmbar',
  coral: 'Coral',
  lime: 'Limão',
}

export const OPCOES_DE_COR: readonly Opcao<string>[] = coresDeMorador.map((cor) => ({
  valor: cor,
  rotulo: NOMES_DE_COR[cor],
  amostra: cores[cor],
}))
