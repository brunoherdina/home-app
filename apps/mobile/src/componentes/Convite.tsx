import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { linkDoConvite, type Convite as ConviteDaApi } from '@casa/contracts'
import { Alert, Share, Text, View } from 'react-native'
import { Aviso } from '../design-system/componentes/Aviso'
import { Botao } from '../design-system/componentes/Botao'
import { espacos, raios, textos } from '../design-system/tokens'
import { cancelaConvite, geraConvite } from '../lib/api/convite'
import { mensagemDoErro } from '../lib/erros'
import { CodigoQr } from './CodigoQr'
import { validadeDoConvite } from './validadeDoConvite'
import { criaEstilos } from '../design-system/tema'

/**
 * Gerar e mandar um código de convite — na aba Casa e no primeiro passo da
 * Fase 1, o mesmo componente nos dois lugares.
 *
 * O convite não é gerado no `mount` por padrão: abrir a tela não deve emitir
 * código. Cada toque em "Convidar" gera um — ver `lib/api/convite.ts`. A tela
 * "Convidar adulto" (`app/casa/convidar.tsx`) é a exceção, com `geraAoAbrir`:
 * lá, abrir a tela JÁ é o toque em convidar.
 */
export function Convite({ geraAoAbrir = false }: { geraAoAbrir?: boolean }) {
  const estilos = useEstilos()
  const convite = useMutation({ mutationFn: geraConvite })
  const { mutate: geraUm } = convite
  const pediu = useRef(false)
  useEffect(() => {
    if (!geraAoAbrir || pediu.current) return
    pediu.current = true
    geraUm()
  }, [geraAoAbrir, geraUm])
  const [cancelado, setCancelado] = useState(false)
  const cancelamento = useMutation({
    mutationFn: cancelaConvite,
    onSuccess: () => {
      convite.reset()
      setCancelado(true)
    },
  })

  function gera() {
    setCancelado(false)
    cancelamento.reset()
    convite.mutate()
  }

  return (
    <View style={estilos.grupo}>
      {convite.data ? (
        <ConviteGerado
          convite={convite.data}
          aoCancelar={() => cancelamento.mutate(convite.data.codigo)}
          cancelando={cancelamento.isPending}
        />
      ) : (
        <Text style={estilos.nota}>
          {cancelado
            ? 'Código cancelado. Quem tiver esse código não entra mais por ele.'
            : 'Mande um código para quem mora com você. Cada código serve para uma pessoa.'}
        </Text>
      )}
      {convite.isError ? <Aviso mensagem={mensagemDoErro(convite.error)} /> : null}
      {cancelamento.isError ? <Aviso mensagem={mensagemDoErro(cancelamento.error)} /> : null}
      {convite.data ? (
        <Botao
          titulo="Gerar outro código"
          variante="texto"
          aoTocar={gera}
          ocupado={convite.isPending}
        />
      ) : (
        <Botao
          titulo={cancelado ? 'Gerar um código novo' : 'Convidar alguém'}
          variante={geraAoAbrir ? 'primario' : 'texto'}
          icone="person-add-outline"
          aoTocar={gera}
          ocupado={convite.isPending}
        />
      )}
    </View>
  )
}

/**
 * O código, grande e espaçado, com o caminho mais curto para o WhatsApp.
 *
 * `letterSpacing` não é enfeite: o código é DITADO tanto quanto colado, e
 * caracteres grudados são onde se lê `0` por `O` — a confusão que o alfabeto do
 * contrato já evita na geração e que a tipografia não deve reintroduzir.
 *
 * `Share` nativo e não um botão de copiar: copiar exige a pessoa abrir o
 * WhatsApp, achar a conversa e colar; a folha nativa faz os três. O texto vai
 * junto com uma frase porque um código solto na conversa não se explica.
 *
 * Cancelar pede confirmação: o código talvez já esteja numa conversa, e quem o
 * recebeu vai dar com "código inválido" sem saber por quê.
 *
 * Story 13b: a mensagem leva também o LINK, que abre o app direto no Android
 * (App Link) e cai numa página com o código quando o app não abre. O QR é o
 * mesmo link, para quem está do lado: aponta a câmera e pronto. O código
 * continua na mensagem porque é o caminho que sempre funciona.
 */
function ConviteGerado({
  convite,
  aoCancelar,
  cancelando,
}: {
  convite: ConviteDaApi
  aoCancelar: () => void
  cancelando: boolean
}) {
  const estilos = useEstilos()
  const { codigo, expiraEm } = convite
  const validade = validadeDoConvite(expiraEm)
  const link = linkDoConvite(codigo)

  function confirmaCancelamento() {
    Alert.alert(
      `Cancelar o código ${codigo}?`,
      'Se você já mandou para alguém, a pessoa não vai conseguir entrar com ele.',
      [
        { text: 'Manter', style: 'cancel' },
        { text: 'Cancelar código', style: 'destructive', onPress: aoCancelar },
      ],
    )
  }

  return (
    <View style={estilos.convite}>
      <Text style={estilos.codigo} accessibilityLabel={`Código ${codigo.split('').join(' ')}`}>
        {codigo}
      </Text>
      <Text style={estilos.nota}>Vale até {validade}, para uma pessoa.</Text>
      <View
        style={estilos.qr}
        accessible
        accessibilityLabel="QR do convite. Quem estiver do seu lado aponta a câmera do celular."
      >
        <CodigoQr texto={link} />
      </View>
      <Text style={estilos.nota}>Quem está do seu lado pode apontar a câmera para o QR.</Text>
      <View style={estilos.espaco} />
      <Botao
        titulo="Compartilhar"
        icone="share-outline"
        aoTocar={() => {
          void Share.share({
            message: `Vem dividir a casa com a gente no Nosso Canto: ${link}\nSe o link não abrir, usa o código ${codigo}. Vale até ${validade}.`,
          })
        }}
      />
      <Botao
        titulo="Cancelar este código"
        variante="texto"
        aoTocar={confirmaCancelamento}
        ocupado={cancelando}
      />
    </View>
  )
}

const useEstilos = criaEstilos((cores) => ({
  grupo: { gap: espacos.sm },
  convite: {
    alignItems: 'stretch',
    gap: espacos.xs,
    padding: espacos.md,
    borderRadius: raios.lg,
    backgroundColor: cores.principalClaro,
  },
  espaco: { height: espacos.xs },
  codigo: { ...textos.titulo, color: cores.principal, letterSpacing: 6, textAlign: 'center' },
  qr: { marginVertical: espacos.sm, alignSelf: 'center' },
  nota: { ...textos.legenda, color: cores.cinza, textAlign: 'center' },
}))
