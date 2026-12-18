import { useMutation, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { FormularioDeRecompensa } from '../../componentes/recompensas/FormularioDeRecompensa'
import { criaRecompensa, depoisDeMudarRecompensas } from '../../lib/api/recompensas'
import { mensagemDoErro } from '../../lib/erros'

/**
 * Nova recompensa (ADR-0022): uma atividade com um preço em pontos e, se for o
 * caso, um tempo. Tela própria, aberta da aba Casa, para o teclado não cobrir o
 * campo.
 */
export default function NovaRecompensa() {
  const cache = useQueryClient()
  const cadastro = useMutation({
    mutationFn: criaRecompensa,
    onSuccess: async () => {
      await depoisDeMudarRecompensas(cache)
      router.back()
    },
  })

  return (
    <FormularioDeRecompensa
      titulo="O que os pontos compram?"
      legenda="Uma atividade, com tempo ou sem. A criança pede a troca e um adulto libera."
      valoresIniciais={{ titulo: '', minutos: 30, custo: null }}
      rotuloDoEnvio="Adicionar recompensa"
      aoEnviar={(dados) => cadastro.mutate(dados)}
      enviando={cadastro.isPending}
      erro={cadastro.isError ? mensagemDoErro(cadastro.error) : undefined}
    />
  )
}
