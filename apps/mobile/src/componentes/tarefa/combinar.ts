import type { EditarTarefa, MoradorPublico, Tarefa } from '@casa/contracts'

/**
 * A tela "Quem faz o quê": cada tarefa da casa com um toque para dizer como ela
 * se divide. É o passo "como dividir" da Fase 2 do manifesto, trazido para o
 * começo, porque a casa nasce com o modelo todo em Aberta e, sem combinar, quem
 * repara primeiro acaba fazendo tudo (a carga de prever e lembrar).
 *
 * Só monta o que a edição de tarefa já aceita (`PATCH /api/tarefas/:id` com o
 * formulário inteiro): nada novo no servidor nem no banco.
 */

/** Rodízio entre os adultos, com uma pessoa, ou Aberta (Livre). */
export type Escolha = 'rodizio' | 'livre' | `pessoa:${string}`

export function escolhaDaPessoa(moradorId: string): Escolha {
  return `pessoa:${moradorId}`
}

function pessoaDaEscolha(escolha: Escolha): string | null {
  return escolha.startsWith('pessoa:') ? escolha.slice('pessoa:'.length) : null
}

function adultosDe(moradores: readonly MoradorPublico[]): MoradorPublico[] {
  return moradores.filter((morador) => morador.papel !== 'crianca')
}

/**
 * As tarefas que entram na tela: as de adulto. Ficam fora a obrigatória e a
 * Fixa de uma criança, que se combinam no formulário da tarefa e nos ajustes da
 * criança (ADR-0030): ali há dias, período e o adulto que confirma.
 */
export function tarefasParaCombinar(
  tarefas: readonly Tarefa[],
  moradores: readonly MoradorPublico[],
): Tarefa[] {
  const criancas = new Set(moradores.filter((morador) => morador.papel === 'crianca').map((m) => m.id))
  return tarefas.filter(
    (tarefa) =>
      !tarefa.obrigatoria && !(tarefa.responsavelId !== null && criancas.has(tarefa.responsavelId)),
  )
}

/** Como a tarefa está dividida hoje, na língua da tela. */
export function escolhaAtual(tarefa: Tarefa): Escolha {
  if (tarefa.modo === 'aberta') return 'livre'
  if (tarefa.modo === 'rodizio') return 'rodizio'
  return tarefa.responsavelId ? escolhaDaPessoa(tarefa.responsavelId) : 'livre'
}

/**
 * As opções de uma tarefa: Rodízio só com dois adultos ou mais (sozinho, a vez
 * seria sempre a mesma), uma por adulto, e Livre.
 */
export function opcoesDeEscolha(
  moradores: readonly MoradorPublico[],
  euId: string,
): { valor: Escolha; rotulo: string; cor?: string }[] {
  const adultos = adultosDe(moradores)
  const pessoas = [...adultos].sort((a, b) => (a.id === euId ? -1 : b.id === euId ? 1 : 0))
  return [
    ...(adultos.length >= 2 ? [{ valor: 'rodizio' as const, rotulo: 'Rodízio' }] : []),
    ...pessoas.map((morador) => ({
      valor: escolhaDaPessoa(morador.id),
      rotulo: morador.id === euId ? `${morador.apelido} (você)` : morador.apelido,
      cor: morador.cor,
    })),
    { valor: 'livre' as const, rotulo: 'Livre' },
  ]
}

/**
 * O formulário inteiro da tarefa com a nova divisão (o PATCH recebe tudo, não
 * um diff). Mantém título, estrelas, frequência e prazo como estão.
 *
 * - Rodízio: a vez fica com quem já está com a tarefa, se for adulto; senão, com
 *   quem está combinando. A fila é a de todos os adultos da casa, e quem entra
 *   depois já entra nela (`proximoDaVez` no servidor).
 * - Pessoa e Livre: o bônus de detestada sai, porque só existe em rodízio
 *   (CHECK `bonus_so_em_rodizio`).
 */
export function edicaoParaEscolha(
  tarefa: Tarefa,
  escolha: Escolha,
  moradores: readonly MoradorPublico[],
  euId: string,
): EditarTarefa {
  const adultos = new Set(adultosDe(moradores).map((morador) => morador.id))
  const base = {
    titulo: tarefa.titulo,
    peso: tarefa.peso,
    recorrencia: tarefa.recorrencia,
    prazo: tarefa.prazo,
    obrigatoria: false,
    diasDaSemana: tarefa.diasDaSemana,
    inicio: null,
    fim: null,
  }
  if (escolha === 'rodizio') {
    const daVez = tarefa.responsavelId && adultos.has(tarefa.responsavelId) ? tarefa.responsavelId : euId
    return { ...base, modo: 'rodizio', responsavelId: daVez, bonusDetestada: tarefa.bonusDetestada }
  }
  const pessoa = pessoaDaEscolha(escolha)
  if (pessoa) return { ...base, modo: 'fixo', responsavelId: pessoa, bonusDetestada: false }
  return { ...base, modo: 'aberta', responsavelId: null, bonusDetestada: false }
}

function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** As tarefas que quase toda casa prefere revezar, pelo título. */
const PALAVRAS_DE_RODIZIO = ['banheiro', 'lixo']

/**
 * Uma sugestão para a tarefa que ainda está Livre: rodízio para banheiro e lixo,
 * que costumam ser as menos queridas. Só uma dica na tela; nada é
 * gravado sem o toque de alguém.
 */
export function sugestaoPara(tarefa: Tarefa, moradores: readonly MoradorPublico[]): Escolha | null {
  if (tarefa.modo !== 'aberta' || adultosDe(moradores).length < 2) return null
  const titulo = semAcento(tarefa.titulo)
  return PALAVRAS_DE_RODIZIO.some((palavra) => titulo.includes(palavra)) ? 'rodizio' : null
}

/**
 * O passo dos Primeiros passos está feito quando a casa já combinou alguma
 * coisa: uma tarefa de adulto em rodízio ou com alguém. Livre pode continuar
 * existindo; o que o passo pede é que a casa não fique toda em Livre.
 */
export function jaCombinou(tarefas: readonly Tarefa[], moradores: readonly MoradorPublico[]): boolean {
  return tarefasParaCombinar(tarefas, moradores).some((tarefa) => tarefa.modo !== 'aberta')
}
