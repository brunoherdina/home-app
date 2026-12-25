import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { mudaAvisos, temLembretes } from '../../lib/lembretes'
import { leAvisos } from '../../lib/lembretesGuardados'

/**
 * Os avisos deste aparelho para quem está usando. `avisos` é `undefined`
 * enquanto lê (ou se não deu para ler) e `null` se a pessoa ainda não escolheu.
 */
export function useAvisos(moradorId: string) {
  const cache = useQueryClient()
  const chave = ['lembretes', moradorId] as const
  const consulta = useQuery({
    queryKey: chave,
    queryFn: () => leAvisos(moradorId),
    enabled: temLembretes,
    staleTime: Infinity,
  })
  const mudanca = useMutation({
    mutationFn: (avisos: Parameters<typeof mudaAvisos>[1]) => mudaAvisos(moradorId, avisos),
    onSuccess: (avisos) => cache.setQueryData(chave, avisos),
  })
  return { avisos: consulta.data, mudanca }
}
