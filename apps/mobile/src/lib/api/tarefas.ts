import {
  compartilhamentoSchema,
  conclusaoSchema,
  listaDeTarefasSchema,
  marcasDaCasaSchema,
  minhaPreferenciaSchema,
  minhasPreferenciasSchema,
  pedidoSchema,
  pontosDaCasaSchema,
  tarefaSchema,
  type Compartilhamento,
  type Conclusao,
  type CriarTarefa,
  type EditarTarefa,
  type MarcasDaCasa,
  type MinhaPreferencia,
  type MinhasPreferencias,
  type Pedido,
  type PontosDaCasa,
  type Tarefa,
} from '@casa/contracts'
import { requisita } from './cliente'

export {
  chaveDaPreferencia,
  chaveDoCompartilhamento,
  chaveDasMinhasPreferencias,
  chaveDasTarefas,
  chaveDosPedidos,
  chaveDosPontos,
  depoisDeMudarTarefas,
} from './chaves'

/**
 * Todas as tarefas da casa. Os filtros Todas / Minhas / Livres são recortes
 * desta lista no app — ver `listaDeTarefasSchema`.
 */
export function buscaTarefas(): Promise<Tarefa[]> {
  return requisita('/api/tarefas', { valida: (dado) => listaDeTarefasSchema.parse(dado) })
}

/** O corpo é a SAÍDA do resolver — o mesmo schema que a API roda de novo (ADR-0009). */
export function criaTarefa(dados: CriarTarefa): Promise<Tarefa> {
  return requisita('/api/tarefas', {
    method: 'POST',
    body: JSON.stringify(dados),
    valida: (dado) => tarefaSchema.parse(dado),
  })
}

/** O formulário inteiro, não um diff — ver `editarTarefaSchema`. */
export function editaTarefa(id: string, dados: EditarTarefa): Promise<Tarefa> {
  return requisita(`/api/tarefas/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(dados),
    valida: (dado) => tarefaSchema.parse(dado),
  })
}

/** 204 sem corpo: `requisita` entrega `null`, e não há contrato a checar. */
export async function apagaTarefa(id: string): Promise<void> {
  await requisita(`/api/tarefas/${id}`, { method: 'DELETE', valida: () => undefined })
}

/**
 * Concluir manda `{}` e nada além: quem é está na sessão, qual tarefa está na
 * URL, e os pontos são do servidor. O que volta é a conclusão com os pontos
 * que ela valeu — para a tela dizer "+3" na hora, não para somar no app.
 */
/**
 * O que volta de "concluir" depende de quem toca: o adulto grava a conclusão
 * (201) e a criança abre um pedido que espera um adulto confirmar (202,
 * ADR-0019). Quem decide é o servidor, pelo papel de quem pediu; o app só lê a
 * resposta e diz o que aconteceu.
 */
export type ResultadoDeConcluir =
  | { tipo: 'conclusao'; conclusao: Conclusao }
  | { tipo: 'pedido'; pedido: Pedido }

export function concluiTarefa(id: string): Promise<ResultadoDeConcluir> {
  return requisita(`/api/tarefas/${id}/conclusoes`, {
    method: 'POST',
    body: '{}',
    valida: (dado): ResultadoDeConcluir =>
      typeof dado === 'object' && dado !== null && 'estado' in dado
        ? { tipo: 'pedido', pedido: pedidoSchema.parse(dado) }
        : { tipo: 'conclusao', conclusao: conclusaoSchema.parse(dado) },
  })
}

/**
 * O "Fiz" da criança feito por um adulto, da tela "Ver como" (ADR-0033). Volta
 * sempre um pedido pendente (202): os pontos só entram quando um adulto
 * confirmar em "Para confirmar", como no aparelho dela.
 */
export function pedeConclusaoPelaCrianca(criancaId: string, tarefaId: string): Promise<Pedido> {
  return requisita(`/api/casa/criancas/${criancaId}/tarefas/${tarefaId}/conclusoes`, {
    method: 'POST',
    body: '{}',
    valida: (dado) => pedidoSchema.parse(dado),
  })
}

export function buscaPontos(): Promise<PontosDaCasa> {
  return requisita('/api/casa/pontos', { valida: (dado) => pontosDaCasaSchema.parse(dado) })
}

/**
 * A MINHA marca numa tarefa: "curto", "detesto" ou `null` (tanto faz) —
 * ADR-0035. Só quem marcou lê; o servidor não tem rota para a marca de outra
 * pessoa.
 */
export function buscaMinhaPreferencia(tarefaId: string): Promise<MinhaPreferencia> {
  return requisita(`/api/tarefas/${tarefaId}/preferencia`, {
    valida: (dado) => minhaPreferenciaSchema.parse(dado),
  })
}

/** `null` volta para "tanto faz" (o servidor apaga a marca). */
export function gravaMinhaPreferencia(tarefaId: string, dados: MinhaPreferencia): Promise<MinhaPreferencia> {
  return requisita(`/api/tarefas/${tarefaId}/preferencia`, {
    method: 'PUT',
    body: JSON.stringify(dados),
    valida: (dado) => minhaPreferenciaSchema.parse(dado),
  })
}

/**
 * Todas as MINHAS marcas (ADR-0035, fatia 3), para as Livres que eu curto
 * subirem na aba Tarefas. Nunca as de outra pessoa.
 */
export function buscaMinhasPreferencias(): Promise<MinhasPreferencias> {
  return requisita('/api/eu/preferencias', { valida: (dado) => minhasPreferenciasSchema.parse(dado) })
}

/**
 * As marcas de OUTRAS pessoas nesta tarefa que eu posso ver (ADR-0037): de
 * adulto que mostra as dele e de criança cuja chave um adulto ligou. Só adulto.
 */
export function buscaMarcasDaCasa(tarefaId: string): Promise<MarcasDaCasa> {
  return requisita(`/api/tarefas/${tarefaId}/marcas`, { valida: (dado) => marcasDaCasaSchema.parse(dado) })
}

/** Se outros veem as MINHAS marcas (adulto: a minha chave; criança: a que um adulto ligou). */
export function buscaMeuCompartilhamento(): Promise<Compartilhamento> {
  return requisita('/api/eu/compartilhamento', { valida: (dado) => compartilhamentoSchema.parse(dado) })
}

/** O adulto liga ou desliga a própria chave. */
export function gravaMeuCompartilhamento(dados: Compartilhamento): Promise<Compartilhamento> {
  return requisita('/api/eu/compartilhamento', {
    method: 'PUT',
    body: JSON.stringify(dados),
    valida: (dado) => compartilhamentoSchema.parse(dado),
  })
}

/** A chave de UMA criança: os adultos veem o que ela marca. */
export function buscaCompartilhamentoDaCrianca(criancaId: string): Promise<Compartilhamento> {
  return requisita(`/api/casa/criancas/${criancaId}/compartilhamento`, {
    valida: (dado) => compartilhamentoSchema.parse(dado),
  })
}

export function gravaCompartilhamentoDaCrianca(criancaId: string, dados: Compartilhamento): Promise<Compartilhamento> {
  return requisita(`/api/casa/criancas/${criancaId}/compartilhamento`, {
    method: 'PUT',
    body: JSON.stringify(dados),
    valida: (dado) => compartilhamentoSchema.parse(dado),
  })
}
