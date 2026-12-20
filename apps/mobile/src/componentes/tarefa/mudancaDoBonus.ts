import type { EstadoDaMudancaDoBonus, MoradorPublico, MudancaDoBonus } from '@casa/contracts'
import { dataCurta } from './prazo'

type Bonus = { ativo: boolean; pontos: number }

/** "+4 pontos" ou "desligado". */
export function descreveBonus(bonus: Bonus): string {
  if (!bonus.ativo) return 'desligado'
  return bonus.pontos === 1 ? '+1 ponto' : `+${bonus.pontos} pontos`
}

/** O que a proposta muda, numa frase curta: "de +2 para +4 pontos", "desligar o bônus". */
export function descreveMudanca(mudanca: Pick<MudancaDoBonus, 'de' | 'para'>): string {
  const { de, para } = mudanca
  if (!para.ativo) return 'desligar o bônus'
  if (!de.ativo) return `ligar o bônus valendo ${descreveBonus(para)}`
  return `de ${descreveBonus(de)} para ${descreveBonus(para)}`
}

/** O apelido de quem está na casa; quem saiu não está mais na lista. */
export function nomeDe(id: string | null, moradores: readonly MoradorPublico[]): string {
  if (id === null) return 'alguém que saiu da casa'
  return moradores.find((morador) => morador.id === id)?.apelido ?? 'alguém que saiu da casa'
}

/** Os adultos de agora que ainda não aprovaram a proposta. */
export function quemFaltaAprovar(mudanca: MudancaDoBonus, moradores: readonly MoradorPublico[]): MoradorPublico[] {
  return moradores.filter((morador) => morador.papel !== 'crianca' && !mudanca.aprovadaPor.includes(morador.id))
}

/** "Ana, Beto e Carla". */
export function listaDeNomes(nomes: readonly string[]): string {
  if (nomes.length <= 1) return nomes.join('')
  return `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`
}

const ESTADOS: Record<EstadoDaMudancaDoBonus, string> = {
  pendente: 'esperando',
  aprovada: 'aprovada',
  recusada: 'recusada',
  cancelada: 'cancelada',
  expirada: 'expirou',
}

/** Uma linha do registro: "sex., 19/12 · de +2 para +4 pontos · aprovada por Ana e Beto". */
export function linhaDoRegistro(mudanca: MudancaDoBonus, moradores: readonly MoradorPublico[]): string {
  const quando = dataCurta(new Date(mudanca.decididaEm ?? mudanca.criadaEm))
  const oque = descreveMudanca(mudanca)
  let como: string
  if (mudanca.estado === 'aprovada') {
    como = `aprovada por ${listaDeNomes(mudanca.aprovadaPor.map((id) => nomeDe(id, moradores)))}`
  } else if (mudanca.estado === 'recusada' || mudanca.estado === 'cancelada') {
    como = `${ESTADOS[mudanca.estado]} por ${nomeDe(mudanca.decididaPor, moradores)}`
  } else {
    como = ESTADOS[mudanca.estado]
  }
  return `${quando} · ${oque} · ${como}`
}
