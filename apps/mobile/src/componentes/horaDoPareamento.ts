/**
 * Até que horas vale o código de ligar o aparelho da criança. Ao contrário do
 * convite (dias), o pareamento vale 15 minutos, então o que importa é a hora.
 * Sempre no relógio de 24 horas e no fuso do aparelho.
 */
export function horaDoPareamento(expiraEm: string): string {
  const data = new Date(expiraEm)
  const horas = String(data.getHours()).padStart(2, '0')
  const minutos = String(data.getMinutes()).padStart(2, '0')
  return `${horas}:${minutos}`
}
