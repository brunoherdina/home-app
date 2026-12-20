import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { StyleSheet, Text } from 'react-native'
import { Botao } from '../../design-system/componentes/Botao'
import { Cartao } from '../../design-system/componentes/Cartao'
import { cores, espacos, textos } from '../../design-system/tokens'
import { buscaMudancasDoBonus, chaveDasMudancasDoBonus } from '../../lib/api/casa'
import { descreveMudanca } from './mudancaDoBonus'

type Props = { euId: string }

/**
 * Aviso na aba Casa do adulto quando uma proposta de mudar o bônus espera o
 * sim dele (ADR-0038). Sem isso, a proposta só apareceria em Configurações, e
 * expiraria sem ninguém ver. Some quando ele já aprovou, e em qualquer erro.
 */
export function MudancaDoBonusEsperando({ euId }: Props) {
  const consulta = useQuery({ queryKey: chaveDasMudancasDoBonus, queryFn: buscaMudancasDoBonus })
  const pendente = consulta.data?.pendente
  if (!pendente || pendente.aprovadaPor.includes(euId)) return null

  return (
    <Cartao destaque="amber" style={estilos.cartao}>
      <Text style={estilos.texto}>Proposta para o bônus: {descreveMudanca(pendente)}. Falta o seu sim.</Text>
      <Botao
        titulo="Ver proposta"
        variante="suave"
        compacto
        aoTocar={() => router.push('/configuracoes')}
      />
    </Cartao>
  )
}

const estilos = StyleSheet.create({
  cartao: { gap: espacos.sm },
  texto: { ...textos.corpo, color: cores.tinta },
})
