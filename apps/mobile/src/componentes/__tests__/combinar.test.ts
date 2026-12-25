import type { MoradorPublico, Tarefa } from '@casa/contracts'
import { editarTarefaSchema } from '@casa/contracts'
import { describe, expect, it } from 'vitest'
import {
  edicaoParaEscolha,
  escolhaAtual,
  escolhaDaPessoa,
  jaCombinou,
  opcoesDeEscolha,
  sugestaoPara,
  tarefasParaCombinar,
} from '../tarefa/combinar'

const EU = '00000000-0000-4000-8000-000000000001'
const PARCEIRA = '00000000-0000-4000-8000-000000000002'
const CRIANCA = '00000000-0000-4000-8000-000000000003'

const casal: MoradorPublico[] = [
  { id: EU, apelido: 'Bruno', cor: 'moss', papel: 'adulto' },
  { id: PARCEIRA, apelido: 'Ana', cor: 'amber', papel: 'adulto' },
  { id: CRIANCA, apelido: 'Lia', cor: 'lime', papel: 'crianca' },
]
const sozinho: MoradorPublico[] = [{ id: EU, apelido: 'Bruno', cor: 'moss', papel: 'adulto' }]

function tarefa(titulo: string, mudancas: Partial<Tarefa> = {}): Tarefa {
  return {
    id: titulo,
    titulo,
    peso: 3,
    modo: 'aberta',
    responsavelId: null,
    bonusDetestada: false,
    bonusAutomatico: false,
    valorDoBonus: 2,
    recorrencia: 'recorrente',
    prazo: null,
    hoje: 'livre',
    obrigatoria: false,
    diasDaSemana: null,
    inicio: null,
    fim: null,
    valeHoje: true,
    ...mudancas,
  }
}

describe('tarefasParaCombinar', () => {
  it('deixa de fora a obrigatória e a Fixa de criança', () => {
    const lista = [
      tarefa('Banheiro'),
      tarefa('Cama da Lia', { modo: 'fixo', responsavelId: CRIANCA }),
      tarefa('Escovar os dentes', { modo: 'fixo', responsavelId: CRIANCA, obrigatoria: true, diasDaSemana: [1] }),
      tarefa('Lixo', { modo: 'fixo', responsavelId: PARCEIRA }),
    ]
    expect(tarefasParaCombinar(lista, casal).map((t) => t.titulo)).toEqual(['Banheiro', 'Lixo'])
  })
})

describe('escolhaAtual', () => {
  it('lê o modo como a tela mostra', () => {
    expect(escolhaAtual(tarefa('a'))).toBe('livre')
    expect(escolhaAtual(tarefa('b', { modo: 'rodizio', responsavelId: EU }))).toBe('rodizio')
    expect(escolhaAtual(tarefa('c', { modo: 'fixo', responsavelId: PARCEIRA }))).toBe(escolhaDaPessoa(PARCEIRA))
  })
})

describe('opcoesDeEscolha', () => {
  it('põe rodízio, você primeiro, os outros adultos e Livre, sem criança', () => {
    expect(opcoesDeEscolha(casal, PARCEIRA).map((o) => o.rotulo)).toEqual([
      'Rodízio',
      'Ana (você)',
      'Bruno',
      'Livre',
    ])
  })

  it('sem outro adulto, não oferece rodízio', () => {
    expect(opcoesDeEscolha(sozinho, EU).map((o) => o.valor)).toEqual([escolhaDaPessoa(EU), 'livre'])
  })
})

describe('edicaoParaEscolha', () => {
  it('rodízio começa com quem combina quando a tarefa estava Livre', () => {
    const edicao = edicaoParaEscolha(tarefa('Banheiro'), 'rodizio', casal, EU)
    expect(edicao).toMatchObject({ modo: 'rodizio', responsavelId: EU, titulo: 'Banheiro', peso: 3 })
    expect(editarTarefaSchema.safeParse(edicao).success).toBe(true)
  })

  it('rodízio mantém a vez de quem já estava com a tarefa', () => {
    const edicao = edicaoParaEscolha(tarefa('Lixo', { modo: 'fixo', responsavelId: PARCEIRA }), 'rodizio', casal, EU)
    expect(edicao.responsavelId).toBe(PARCEIRA)
  })

  it('tirar do rodízio tira o bônus de detestada, que só existe lá', () => {
    const daVez = tarefa('Banheiro', { modo: 'rodizio', responsavelId: EU, bonusDetestada: true })
    const comAna = edicaoParaEscolha(daVez, escolhaDaPessoa(PARCEIRA), casal, EU)
    expect(comAna).toMatchObject({ modo: 'fixo', responsavelId: PARCEIRA, bonusDetestada: false })
    const livre = edicaoParaEscolha(daVez, 'livre', casal, EU)
    expect(livre).toMatchObject({ modo: 'aberta', responsavelId: null, bonusDetestada: false })
    expect(editarTarefaSchema.safeParse(comAna).success).toBe(true)
    expect(editarTarefaSchema.safeParse(livre).success).toBe(true)
  })

  it('mantém os dias da semana: combinar quem faz não muda quando se faz (ADR-0041)', () => {
    const cama = tarefa('Trocar a roupa de cama', { diasDaSemana: [0], valeHoje: false })
    for (const escolha of ['rodizio', 'livre', escolhaDaPessoa(PARCEIRA)] as const) {
      const edicao = edicaoParaEscolha(cama, escolha, casal, EU)
      expect(edicao.diasDaSemana).toEqual([0])
      expect(editarTarefaSchema.safeParse(edicao).success).toBe(true)
    }
  })

  it('mantém a tarefa única com o prazo', () => {
    const unica = tarefa('Consertar a pia', { recorrencia: 'unica', prazo: '2026-12-30T15:00:00.000Z' })
    const edicao = edicaoParaEscolha(unica, escolhaDaPessoa(EU), casal, EU)
    expect(edicao).toMatchObject({ recorrencia: 'unica', prazo: '2026-12-30T15:00:00.000Z' })
    expect(editarTarefaSchema.safeParse(edicao).success).toBe(true)
  })
})

describe('sugestaoPara', () => {
  it('sugere rodízio para banheiro e lixo que ainda estão Livres', () => {
    expect(sugestaoPara(tarefa('Banheiro'), casal)).toBe('rodizio')
    expect(sugestaoPara(tarefa('Lixo e reciclagem'), casal)).toBe('rodizio')
    expect(sugestaoPara(tarefa('Compras da semana'), casal)).toBeNull()
  })

  it('não sugere nada já combinado nem para quem mora sozinho', () => {
    expect(sugestaoPara(tarefa('Banheiro', { modo: 'fixo', responsavelId: EU }), casal)).toBeNull()
    expect(sugestaoPara(tarefa('Banheiro'), sozinho)).toBeNull()
  })
})

describe('jaCombinou', () => {
  it('a casa toda em Livre ainda não combinou', () => {
    expect(jaCombinou([tarefa('Banheiro'), tarefa('Lixo')], casal)).toBe(false)
  })

  it('uma tarefa de adulto em rodízio ou com alguém já conta', () => {
    expect(jaCombinou([tarefa('Banheiro', { modo: 'rodizio', responsavelId: EU }), tarefa('Lixo')], casal)).toBe(true)
  })

  it('a Fixa de criança não conta como combinado entre adultos', () => {
    expect(jaCombinou([tarefa('Cama', { modo: 'fixo', responsavelId: CRIANCA }), tarefa('Lixo')], casal)).toBe(false)
  })
})
