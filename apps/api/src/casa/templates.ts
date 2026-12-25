import type { TipoDeCasa } from '@casa/contracts'

/**
 * O template por tipo de casa — o que faz a Fase 0 terminar numa casa POVOADA
 * em vez de numa lista vazia com um botão "adicionar".
 *
 * Mora em código, e não numa tabela semeada por migration, por duas razões. A
 * primeira é que isto é conteúdo de produto: muda quando a gente aprende algo
 * sobre o onboarding, e uma migration por ajuste de texto é atrito que faz o
 * ajuste não acontecer. A segunda é a armadilha do `infra/README.md` — seed
 * dentro de migration roda como `casa_owner` e é rejeitado pelo `FORCE ROW
 * LEVEL SECURITY`, então teria que vir antes do FORCE, numa ordem que a
 * próxima pessoa a mexer não tem como adivinhar.
 *
 * Tamanho é decisão, não acaso: entre 6 e 8 itens. Menos parece casa vazia;
 * mais transforma a primeira tela numa lista de deveres — e a pessoa acabou de
 * chegar. O template é ponto de partida editável, não contrato.
 *
 * NÃO há atribuição de responsável aqui (manifesto §2): tarefa que já nasce com
 * dono transforma o primeiro minuto do app numa divisão que ninguém combinou.
 * Quem divide é o Épico 2, e são as pessoas.
 *
 * Os DIAS, sim, vêm prontos (ADR-0041): "Trocar a roupa de cama" pendente todo
 * dia faz da lista uma dívida que nunca acaba. Sem `dias` é todo dia. O fim de
 * semana leva o que é demorado, e nenhum dia fica com a casa toda.
 */
export type TarefaDoModelo = {
  titulo: string
  /** 0 = domingo a 6 = sábado; sem o campo, todo dia. */
  dias?: readonly number[]
}

export const TEMPLATES: Record<TipoDeCasa, readonly TarefaDoModelo[]> = {
  casal: [
    { titulo: 'Louça do jantar' },
    { titulo: 'Compras da semana', dias: [6] },
    { titulo: 'Roupa: lavar e estender', dias: [3, 0] },
    { titulo: 'Banheiro', dias: [6] },
    { titulo: 'Lixo e reciclagem', dias: [1, 3, 5] },
    { titulo: 'Trocar a roupa de cama', dias: [0] },
  ],
  republica: [
    { titulo: 'Louça do dia' },
    { titulo: 'Cozinha: bancada e fogão', dias: [2, 5] },
    { titulo: 'Banheiro', dias: [6] },
    { titulo: 'Lixo e reciclagem', dias: [1, 3, 5] },
    { titulo: 'Áreas comuns: sala e corredor', dias: [0] },
    { titulo: 'Compras do que é de todo mundo', dias: [6] },
    // Mensal de verdade ainda não existe; uma vez por semana já não cobra todo dia.
    { titulo: 'Contas do mês', dias: [1] },
  ],
  familia: [
    { titulo: 'Louça do jantar' },
    { titulo: 'Compras da semana', dias: [6] },
    { titulo: 'Roupa: lavar, estender e guardar', dias: [3, 0] },
    { titulo: 'Banheiro', dias: [6] },
    { titulo: 'Lixo e reciclagem', dias: [1, 3, 5] },
    { titulo: 'Arrumar a cozinha depois do jantar' },
    // Véspera de dia de aula: de domingo a quinta.
    { titulo: 'Mochila e uniforme para amanhã', dias: [0, 1, 2, 3, 4] },
  ],
}
