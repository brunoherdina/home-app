import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import { cores, raios } from '../design-system/tokens'
import { linhasDoQr } from '../lib/qr'

/** Margem branca em volta do QR, em módulos: o leitor precisa dela para achar os cantos. */
const MARGEM = 4

/**
 * O QR de um texto, desenhado com `View`s (story 13b).
 *
 * Sem `react-native-svg`: seria mais um módulo nativo só para um quadrado
 * fixo. Cada linha do QR vira uma faixa com os trechos escuros por cima, e o
 * tamanho do módulo é arredondado para um número inteiro de pixels, porque
 * meio pixel entre dois módulos vira uma linha clara que confunde o leitor.
 *
 * Tinta sobre branco, e não as cores da marca: leitor de QR quer contraste.
 */
export function CodigoQr({ texto, tamanho = 200 }: { texto: string; tamanho?: number }) {
  const qr = useMemo(() => linhasDoQr(texto), [texto])
  const modulo = Math.max(2, Math.floor(tamanho / (qr.tamanho + MARGEM * 2)))
  const lado = modulo * qr.tamanho

  return (
    <View style={[estilos.fundo, { padding: modulo * MARGEM }]}>
      <View style={{ width: lado, height: lado }}>
        {qr.linhas.map((trechos, linha) =>
          trechos.map(({ inicio, tamanho: largura }) => (
            <View
              key={`${linha}-${inicio}`}
              style={[
                estilos.modulo,
                { top: linha * modulo, left: inicio * modulo, width: largura * modulo, height: modulo },
              ]}
            />
          )),
        )}
      </View>
    </View>
  )
}

const estilos = StyleSheet.create({
  fundo: { backgroundColor: cores.superficie, borderRadius: raios.md, alignSelf: 'center' },
  modulo: { position: 'absolute', backgroundColor: cores.tinta },
})
