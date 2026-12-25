import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { EscolhaDeTema } from '../componentes/EscolhaDeTema'
import { LinksLegais } from '../componentes/LinksLegais'
import { LembretesDesteAparelho } from '../componentes/lembretes/LembretesDesteAparelho'
import { BonusDaCasa } from '../componentes/tarefa/BonusDaCasa'
import { ChaveDeCompartilhamento } from '../componentes/tarefa/ChaveDeCompartilhamento'
import { Aviso } from '../design-system/componentes/Aviso'
import { Botao } from '../design-system/componentes/Botao'
import { Tela } from '../design-system/componentes/Tela'
import { cores, espacos, textos } from '../design-system/tokens'
import { useCores } from '../design-system/tema'
import { buscaCasa, chaveDaCasa } from '../lib/api/casa'
import {
  buscaMeuCompartilhamento,
  chaveDoCompartilhamento,
  gravaMeuCompartilhamento,
} from '../lib/api/tarefas'
import { mensagemDoErro } from '../lib/erros'

/**
 * Configurações (ADR-0038): o que o Casa deixa ajustar, num lugar só. O Bruno
 * pediu uma tela para isso, juntando o que já existia espalhado.
 *
 * - **Bônus da tarefa detestada** (adulto): valor e liga/desliga, que só mudam
 *   com o sim de todos os adultos, com o registro de quando mudou.
 * - **Suas marcas** (adulto): se os outros adultos veem o curto e detesto dele
 *   (ADR-0037). Morava na tela de marcar.
 * - **Crianças** (adulto): os ajustes de cada uma (ADR-0031, ADR-0037) seguem
 *   na tela dela, porque são muitos; daqui é um toque até lá.
 * - **Lembretes neste celular** (todo mundo): a hora do lembrete do dia e, para
 *   o adulto de casa com criança, o aviso de pedido (ADR-0043).
 * - **Cor do app** (todo mundo): é do aparelho, não da casa. Morava na aba Casa.
 * - **Privacidade e termos** (todo mundo): os links que o Google Play exige
 *   dentro do app.
 * - **Ajuda** (todo mundo): "Reportar um problema", o canal de denúncia que o
 *   Google Play pede para conteúdo que a casa toda vê.
 * - **Sua conta** (adulto): "Excluir minha conta" (ADR-0040). A criança não
 *   tem conta própria para excluir: um adulto a remove da casa.
 *
 * A criança vê só o que é do aparelho dela: o resto é decisão de adulto.
 */
export default function Configuracoes() {
  const paleta = useCores()
  const casaQuery = useQuery({ queryKey: chaveDaCasa, queryFn: buscaCasa })

  if (casaQuery.isError) {
    return (
      <Tela titulo="Configurações">
        <Aviso mensagem={mensagemDoErro(casaQuery.error)} />
      </Tela>
    )
  }
  if (!casaQuery.data) {
    return (
      <View style={estilos.centro}>
        <ActivityIndicator color={paleta.principal} />
      </View>
    )
  }

  const { moradores, euId } = casaQuery.data
  const souAdulto = moradores.find((morador) => morador.id === euId)?.papel !== 'crianca'
  const criancas = moradores.filter((morador) => morador.papel === 'crianca')

  return (
    <Tela
      titulo="Configurações"
      legenda={souAdulto ? 'O que vale para a casa toda e o que é só seu.' : 'O que vale neste aparelho.'}
    >
      {souAdulto ? (
        <>
          <View style={estilos.secao}>
            <Text style={estilos.rotulo}>Bônus da tarefa detestada</Text>
            <BonusDaCasa moradores={moradores} euId={euId} />
          </View>

          <View style={estilos.secao}>
            <Text style={estilos.rotulo}>Suas marcas de curto e detesto</Text>
            <ChaveDeCompartilhamento
              rotulo="Mostrar o que eu marco aos outros adultos"
              explicacao={(ligada) =>
                ligada
                  ? 'Os outros adultos da casa veem o que você marcou, na tela de cada tarefa. Seu detesto também conta para o bônus automático.'
                  : 'Só você vê o que marcou. Ninguém da casa fica sabendo, e o bônus automático não liga.'
              }
              chave={[...chaveDoCompartilhamento, 'eu']}
              busca={buscaMeuCompartilhamento}
              grava={gravaMeuCompartilhamento}
            />
          </View>

          {criancas.length > 0 ? (
            <View style={estilos.secao}>
              <Text style={estilos.rotulo}>Crianças</Text>
              <Text style={estilos.nota}>
                Limite de pontos por dia, quando o saldo zera e se os adultos veem o que ela marca.
              </Text>
              {criancas.map((crianca) => (
                <Botao
                  key={crianca.id}
                  titulo={`Ajustes de ${crianca.apelido}`}
                  variante="suave"
                  compacto
                  icone="options-outline"
                  aoTocar={() => router.push(`/casa/ajustes/${crianca.id}`)}
                />
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      <LembretesDesteAparelho euId={euId} confirmaPedidos={souAdulto && criancas.length > 0} />

      <View style={estilos.secao}>
        <Text style={estilos.rotulo}>Cor do app</Text>
        <EscolhaDeTema />
      </View>

      <View style={estilos.secao}>
        <Text style={estilos.rotulo}>Privacidade e termos</Text>
        <LinksLegais />
      </View>

      <View style={estilos.secao}>
        <Text style={estilos.rotulo}>Ajuda</Text>
        <Botao
          titulo="Reportar um problema"
          variante="suave"
          compacto
          icone="flag-outline"
          aoTocar={() => router.push('/reportar-problema')}
        />
      </View>

      {souAdulto ? (
        <View style={estilos.secao}>
          <Text style={estilos.rotulo}>Sua conta</Text>
          <Botao
            titulo="Excluir minha conta"
            variante="texto"
            compacto
            icone="trash-outline"
            aoTocar={() => router.push('/excluir-conta')}
          />
        </View>
      ) : null}
    </Tela>
  )
}

const estilos = StyleSheet.create({
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  secao: { gap: espacos.sm },
  rotulo: { ...textos.rotulo, color: cores.cinza },
  nota: { ...textos.legenda, color: cores.cinza },
})
