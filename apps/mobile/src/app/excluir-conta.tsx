import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { exclusaoDeContaSchema, type ExclusaoDeConta } from '@casa/contracts'
import { router } from 'expo-router'
import { useForm } from 'react-hook-form'
import { Alert, StyleSheet, Text } from 'react-native'
import { CampoDeTexto } from '../componentes/CampoDeTexto'
import { Aviso } from '../design-system/componentes/Aviso'
import { Botao } from '../design-system/componentes/Botao'
import { Tela } from '../design-system/componentes/Tela'
import { cores, textos } from '../design-system/tokens'
import { buscaCasa, chaveDaCasa } from '../lib/api/casa'
import { ErroDaApi } from '../lib/api/cliente'
import { excluiConta } from '../lib/api/conta'
import { mensagemDoErro } from '../lib/erros'

/**
 * Excluir a própria conta (ADR-0040), aberta pelas Configurações. O Google
 * Play exige este caminho dentro do app; a página `/excluir-conta` é o de fora.
 *
 * A tela diz antes o que vai sair, lendo a casa: com outro adulto, só a conta;
 * sendo o último adulto, a casa inteira com as crianças. Quem decide de fato é
 * `exclui_conta()` no banco, e a resposta confirma qual dos dois aconteceu.
 * A senha é pedida de novo, e a última palavra é um Alert de confirmação.
 */
export default function ExcluirConta() {
  const cache = useQueryClient()
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })

  const { control, handleSubmit, setError } = useForm<ExclusaoDeConta>({
    resolver: zodResolver(exclusaoDeContaSchema),
    defaultValues: { senha: '' },
    mode: 'onSubmit',
  })

  const exclusao = useMutation({
    mutationFn: excluiConta,
    onSuccess: ({ saiu }) => {
      // Mesmo motivo do "Sair da conta": nada de quem saiu fica no cache.
      cache.clear()
      Alert.alert(
        'Conta excluída',
        saiu === 'casa'
          ? 'A sua conta e a casa foram excluídas.'
          : 'A sua conta foi excluída. A casa continua com os outros moradores.',
      )
      router.replace('/entrar')
    },
    onError: (erro) => {
      if (erro instanceof ErroDaApi && erro.codigo === 'SENHA_INCORRETA') {
        setError('senha', { message: erro.message })
      }
    },
  })

  const casa = casaQuery.data
  const outrosAdultos = casa
    ? casa.moradores.filter((m) => m.papel !== 'crianca' && m.id !== casa.euId).length
    : 0
  const levaACasa = casa !== null && casa !== undefined && outrosAdultos === 0

  const oQueSai = !casa
    ? 'Sua conta e os seus dados saem do Nosso Canto.'
    : levaACasa
      ? 'Você é o único adulto da casa, então a casa inteira sai junto: as crianças, as tarefas, as listas e tudo o que foi registrado nela.'
      : 'Sai a sua conta. A casa continua com os outros moradores, e o que você fez lá fica sem o seu nome.'

  const confirma = handleSubmit((dados) => {
    Alert.alert(
      levaACasa ? 'Excluir a conta e a casa?' : 'Excluir a sua conta?',
      'Não tem volta.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Excluir', style: 'destructive', onPress: () => exclusao.mutate(dados) },
      ],
    )
  })

  const erroGeral =
    exclusao.error instanceof ErroDaApi && exclusao.error.codigo === 'SENHA_INCORRETA'
      ? null
      : exclusao.error

  return (
    <Tela
      titulo="Excluir minha conta"
      legenda={oQueSai}
      rodape={
        <Botao
          titulo="Excluir minha conta"
          aoTocar={() => void confirma()}
          ocupado={exclusao.isPending}
          desabilitado={casaQuery.isPending}
        />
      }
    >
      {erroGeral ? <Aviso mensagem={mensagemDoErro(erroGeral)} /> : null}

      <Text style={estilos.nota}>Não tem volta. Para confirmar, digite a sua senha.</Text>

      <CampoDeTexto
        control={control}
        name="senha"
        rotulo="Senha"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={() => void confirma()}
      />
    </Tela>
  )
}

const estilos = StyleSheet.create({
  nota: { ...textos.legenda, color: cores.cinza },
})
