import { codigoDeConviteSchema } from '@casa/contracts'
import { router, useLocalSearchParams } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { useEffect } from 'react'
import { Botao } from '../../design-system/componentes/Botao'
import { Tela } from '../../design-system/componentes/Tela'
import { conviteRecebido } from '../../lib/conviteRecebido'

/**
 * Onde o link do convite cai dentro do app (story 13b): o App Link
 * `https://casa.prumoz.com.br/convite/<código>`, o esquema `casa://convite/<código>`
 * do botão da página e o QR, que é o mesmo link.
 *
 * Esta tela não decide nada: guarda o código e devolve ao boot, que já sabe se
 * a pessoa tem sessão e casa. É o boot que leva para entrar, criar conta ou a
 * tela de entrar na casa com o código preenchido.
 *
 * O app pode ter sido aberto PELO link, sem passar pelo `index`: o splash
 * continua preso pelo layout raiz, e só o código inválido o esconde aqui
 * (o resto segue para o boot, que esconde).
 */
export default function ConviteRecebido() {
  const { codigo } = useLocalSearchParams<{ codigo: string }>()
  const lido = codigoDeConviteSchema.safeParse(codigo ?? '')
  const valido = lido.success ? lido.data : null

  useEffect(() => {
    if (valido) {
      conviteRecebido.guarda(valido)
      router.replace('/')
    } else {
      void SplashScreen.hideAsync()
    }
  }, [valido])

  if (valido) return null

  return (
    <Tela
      titulo="Link de convite inválido"
      legenda="Peça um código novo para quem te convidou."
      rodape={<Botao titulo="Continuar" aoTocar={() => router.replace('/')} />}
    >
      {null}
    </Tela>
  )
}
