import { create } from 'qrcode/lib/core/qrcode'

/** Um pedaço escuro contínuo de uma linha do QR: da coluna `inicio`, `tamanho` módulos. */
export type Trecho = { inicio: number; tamanho: number }

/**
 * A matriz do QR do link do convite, já em trechos por linha.
 *
 * Trechos e não módulo a módulo: um QR deste link tem 29 × 29 módulos, e um
 * `View` por módulo seriam ~840 views para um desenho fixo. Juntando os
 * escuros vizinhos de cada linha, cai para pouco mais de 200.
 *
 * Correção de erro M (15%): aguenta reflexo de tela e um dedo na borda sem
 * deixar o código grande demais para ler de longe.
 */
export function linhasDoQr(texto: string): { tamanho: number; linhas: Trecho[][] } {
  const { modules } = create(texto, { errorCorrectionLevel: 'M' })
  const linhas: Trecho[][] = []
  for (let linha = 0; linha < modules.size; linha++) {
    const trechos: Trecho[] = []
    let inicio = -1
    for (let coluna = 0; coluna <= modules.size; coluna++) {
      const escuro = coluna < modules.size && Boolean(modules.get(linha, coluna))
      if (escuro && inicio < 0) inicio = coluna
      if (!escuro && inicio >= 0) {
        trechos.push({ inicio, tamanho: coluna - inicio })
        inicio = -1
      }
    }
    linhas.push(trechos)
  }
  return { tamanho: modules.size, linhas }
}
