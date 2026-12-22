import { useMutation, useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef } from 'react'
import { ActivityIndicator, Text, View } from 'react-native'
import { horaDoPareamento } from '../../../componentes/horaDoPareamento'
import { Aviso } from '../../../design-system/componentes/Aviso'
import { Avatar } from '../../../design-system/componentes/Avatar'
import { Botao } from '../../../design-system/componentes/Botao'
import { Tela } from '../../../design-system/componentes/Tela'
import { espacos, raios, textos } from '../../../design-system/tokens'
import { buscaCasa, chaveDaCasa } from '../../../lib/api/casa'
import { geraPareamento } from '../../../lib/api/crianca'
import { mensagemDoErro } from '../../../lib/erros'
import { criaEstilos, useCores } from '../../../design-system/tema'

/**
 * Ligar o aparelho de uma criança (ADR-0019): o código de seis caracteres,
 * grande, num painel só dele, com o passo a passo para o outro celular.
 *
 * O código é gerado ao ABRIR esta tela, uma vez: chegar aqui já é o toque em
 * "Ligar aparelho" (ou o fim do cadastro). Antes ele aparecia dentro do
 * cartão da criança e empurrava a aba Casa inteira para baixo.
 *
 * Vale 15 minutos e uma vez só; o servidor guarda só o hash.
 */
export default function LigarAparelho() {
  const cores = useCores()
  const estilos = useEstilos()
  const { id } = useLocalSearchParams<{ id: string }>()
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })
  const pareamento = useMutation({ mutationFn: () => geraPareamento(id) })
  const { mutate: gera } = pareamento
  const pediu = useRef(false)

  const crianca = casaQuery.data?.moradores.find(
    (morador) => morador.id === id && morador.papel === 'crianca',
  )

  useEffect(() => {
    if (!crianca || pediu.current) return
    pediu.current = true
    gera()
  }, [crianca, gera])

  if (casaQuery.isPending) {
    return (
      <View style={estilos.centro}>
        <ActivityIndicator color={cores.principal} />
      </View>
    )
  }

  if (!crianca) {
    return (
      <Tela
        titulo="Criança não encontrada"
        legenda="Ela pode ter sido removida da casa."
        rodape={<Botao titulo="Voltar" aoTocar={() => router.back()} />}
      >
        {casaQuery.isError ? <Aviso mensagem={mensagemDoErro(casaQuery.error)} /> : null}
      </Tela>
    )
  }

  const codigo = pareamento.data?.codigo
  const validade = pareamento.data ? horaDoPareamento(pareamento.data.expiraEm) : ''

  return (
    <Tela
      titulo={`Ligar o aparelho de ${crianca.apelido}`}
      legenda="Faça isso com o celular dela do seu lado."
      rodape={
        <>
          <Botao titulo="Pronto" aoTocar={() => router.back()} />
          <Botao
            titulo="Gerar outro código"
            variante="texto"
            aoTocar={() => gera()}
            ocupado={pareamento.isPending && Boolean(codigo)}
            desabilitado={pareamento.isPending}
          />
        </>
      }
    >
      <View style={estilos.painel}>
        <Avatar apelido={crianca.apelido} cor={crianca.cor} tamanho={56} />
        {codigo ? (
          <>
            <Text style={estilos.codigo} accessibilityLabel={`Código ${codigo.split('').join(' ')}`}>
              {codigo}
            </Text>
            <Text style={estilos.validade}>
              Vale até {validade}, uma vez só.
            </Text>
          </>
        ) : pareamento.isError ? null : (
          <View style={estilos.esperando}>
            <ActivityIndicator color={cores.principal} />
          </View>
        )}
      </View>

      {pareamento.isError ? <Aviso mensagem={mensagemDoErro(pareamento.error)} /> : null}

      <View style={estilos.passos}>
        <Passo numero={1} texto={`No celular de ${crianca.apelido}, abra o Nosso Canto.`} />
        <Passo numero={2} texto="Toque em Sou criança da casa." />
        <Passo numero={3} texto="Digite o código acima." />
      </View>
    </Tela>
  )
}

function Passo({ numero, texto }: { numero: number; texto: string }) {
  const estilos = useEstilos()
  return (
    <View style={estilos.passo}>
      <View style={estilos.numero}>
        <Text style={estilos.numeroTexto}>{numero}</Text>
      </View>
      <Text style={estilos.passoTexto}>{texto}</Text>
    </View>
  )
}

const useEstilos = criaEstilos((cores) => ({
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.papel },
  painel: {
    alignItems: 'center',
    gap: espacos.sm,
    paddingVertical: espacos.lg,
    paddingHorizontal: espacos.md,
    borderRadius: raios.lg,
    backgroundColor: cores.principalClaro,
  },
  codigo: { ...textos.titulo, fontSize: 40, lineHeight: 48, color: cores.principal, letterSpacing: 8 },
  validade: { ...textos.legenda, color: cores.cinza },
  esperando: { height: 72, justifyContent: 'center' },
  passos: { gap: espacos.sm },
  passo: { flexDirection: 'row', alignItems: 'center', gap: espacos.md },
  numero: {
    width: 28,
    height: 28,
    borderRadius: raios.pilula,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.superficie,
    borderWidth: 1,
    borderColor: cores.linha,
  },
  numeroTexto: { ...textos.legenda, color: cores.principal },
  passoTexto: { ...textos.corpo, color: cores.tinta, flex: 1 },
}))
