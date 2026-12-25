/**
 * O que os avisos dizem (ADR-0043). Só quantos, nunca quais nem de quem: a
 * frase aparece na tela bloqueada, para quem estiver por perto. Curta e sem
 * pressa, porque a criança recebe a mesma.
 */
export type Aviso = { titulo: string; corpo: string; canal: 'lembretes' | 'pedidos' }

export function lembreteDoDia(quantas: number): Aviso {
  return {
    titulo: 'Nosso Canto',
    corpo: quantas === 1 ? 'Hoje tem 1 tarefa com você.' : `Hoje tem ${quantas} tarefas com você.`,
    canal: 'lembretes',
  }
}

export function avisoDePedido(quantos: number): Aviso {
  return {
    titulo: 'Nosso Canto',
    corpo: quantos === 1 ? 'Tem 1 pedido para você confirmar.' : `Tem ${quantos} pedidos para você confirmar.`,
    canal: 'pedidos',
  }
}
