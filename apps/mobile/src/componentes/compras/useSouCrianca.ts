import { useQuery } from '@tanstack/react-query'
import { buscaCasa, chaveDaCasa } from '../../lib/api/casa'

/**
 * O papel de quem está usando, lido da casa em cache. `undefined` enquanto a
 * casa carrega: a tela não mostra ação de adulto antes de saber.
 *
 * É só para esconder botão: quem recusa a criança de verdade é a policy (0013).
 */
export function useSouCrianca(): boolean | undefined {
  const casa = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  if (!casa.data) return undefined
  return casa.data.moradores.find((morador) => morador.id === casa.data?.euId)?.papel === 'crianca'
}
