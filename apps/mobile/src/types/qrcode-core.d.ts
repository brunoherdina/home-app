/**
 * Só o núcleo do `qrcode` (lib/core), que monta a matriz em JS puro. O índice
 * do pacote puxa os renderizadores de canvas, PNG e terminal, que não servem
 * no app; o QR é desenhado com `View`s em `componentes/CodigoQr.tsx`.
 */
declare module 'qrcode/lib/core/qrcode' {
  export function create(
    texto: string,
    opcoes?: { errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H' },
  ): { modules: { size: number; get(linha: number, coluna: number): number | boolean } }
}
