import { describe, expect, it } from 'vitest'
import {
  BONUS_DA_TAREFA_DETESTADA,
  BONUS_MAXIMO,
  BONUS_MINIMO,
  bonusDaCasaSchema,
  criarTarefaSchema,
  editarTarefaSchema,
  pesoDeTarefaSchema,
  pontosDaTarefa,
  tarefaSchema,
  temBonus,
} from './tarefa'

const RESPONSAVEL = '6f1d2a3c-1111-4aaa-8bbb-000000000001'

describe('criar tarefa', () => {
  it('só o título já é uma tarefa — os defaults são os do template', () => {
    expect(criarTarefaSchema.parse({ titulo: 'Louça' })).toEqual({
      titulo: 'Louça',
      peso: 2,
      modo: 'aberta',
      responsavelId: null,
      bonusDetestada: false,
      recorrencia: 'recorrente',
      prazo: null,
      obrigatoria: false,
      diasDaSemana: null,
      inicio: null,
      fim: null,
    })
  })

  it('prazo só em tarefa única, e com data, hora e fuso (ADR-0026)', () => {
    const prazo = '2026-12-19T19:00:00.000Z'
    expect(criarTarefaSchema.safeParse({ titulo: 'Celular', recorrencia: 'unica', prazo }).success).toBe(true)
    expect(criarTarefaSchema.safeParse({ titulo: 'Celular', recorrencia: 'unica', prazo: '2026-12-19T16:00:00-03:00' }).success).toBe(true)
    expect(criarTarefaSchema.safeParse({ titulo: 'Celular', recorrencia: 'unica' }).success).toBe(true)
    expect(criarTarefaSchema.safeParse({ titulo: 'Louça', prazo }).success).toBe(false)
    expect(criarTarefaSchema.safeParse({ titulo: 'Celular', recorrencia: 'unica', prazo: '2026-12-19' }).success).toBe(false)
  })

  it('apara o título e reprova vazio e comprido', () => {
    expect(criarTarefaSchema.parse({ titulo: '  Louça  ' }).titulo).toBe('Louça')
    expect(criarTarefaSchema.safeParse({ titulo: '   ' }).success).toBe(false)
    expect(criarTarefaSchema.safeParse({ titulo: 'x'.repeat(65) }).success).toBe(false)
  })

  it('aberta não tem responsável — a CHECK do banco, no campo certo do formulário', () => {
    const resultado = criarTarefaSchema.safeParse({
      titulo: 'Louça',
      modo: 'aberta',
      responsavelId: RESPONSAVEL,
    })
    expect(resultado.success).toBe(false)
    expect(resultado.error?.issues.map((issue) => issue.path)).toEqual([['responsavelId']])
  })

  it('fixo e rodízio aceitam responsável, e aceitam ficar sem — a FK é set null', () => {
    for (const modo of ['fixo', 'rodizio'] as const) {
      expect(criarTarefaSchema.safeParse({ titulo: 'Louça', modo, responsavelId: RESPONSAVEL }).success).toBe(true)
      expect(criarTarefaSchema.safeParse({ titulo: 'Louça', modo }).success).toBe(true)
    }
  })

  it('bônus da tarefa detestada só em rodízio — nem aumento do dono, nem corrida', () => {
    for (const modo of ['fixo', 'aberta'] as const) {
      const resultado = criarTarefaSchema.safeParse({ titulo: 'Banheiro', modo, bonusDetestada: true })
      expect(resultado.success).toBe(false)
      expect(resultado.error?.issues.map((issue) => issue.path)).toEqual([['bonusDetestada']])
    }
    expect(criarTarefaSchema.safeParse({ titulo: 'Banheiro', modo: 'rodizio', bonusDetestada: true }).success).toBe(true)
  })

  it('editar é o mesmo formulário inteiro, não um diff', () => {
    expect(editarTarefaSchema).toBe(criarTarefaSchema)
  })
})

describe('tarefa obrigatória (ADR-0030)', () => {
  const obrigatoria = {
    titulo: 'Arrumar a mochila',
    modo: 'fixo',
    responsavelId: RESPONSAVEL,
    obrigatoria: true,
    diasDaSemana: [1, 2, 3, 4, 5],
  } as const
  const passa = (campos: object) => criarTarefaSchema.safeParse({ ...obrigatoria, ...campos }).success

  it('Fixa, que repete, com alguém, e dias da semana: é uma obrigatória', () => {
    expect(passa({})).toBe(true)
    expect(passa({ inicio: '2027-02-01', fim: '2027-06-30' })).toBe(true)
    expect(passa({ inicio: '2027-02-01', fim: '2027-02-01' })).toBe(true)
  })

  it('só em Fixa recorrente, e com responsável', () => {
    expect(passa({ modo: 'aberta', responsavelId: null })).toBe(false)
    expect(passa({ modo: 'rodizio' })).toBe(false)
    expect(passa({ recorrencia: 'unica' })).toBe(false)
    expect(passa({ responsavelId: null })).toBe(false)
  })

  it('pelo menos um dia, de 0 a 6, sem repetir', () => {
    expect(passa({ diasDaSemana: null })).toBe(false)
    expect(passa({ diasDaSemana: [] })).toBe(false)
    expect(passa({ diasDaSemana: [7] })).toBe(false)
    expect(passa({ diasDaSemana: [1, 1] })).toBe(false)
  })

  it('o fim não vem antes do começo, e as datas são só dia', () => {
    expect(passa({ inicio: '2027-02-01', fim: '2027-01-31' })).toBe(false)
    expect(passa({ inicio: '2027-02-01T10:00:00Z' })).toBe(false)
  })

  it('o período só existe na obrigatória', () => {
    expect(passa({ obrigatoria: false, inicio: '2027-02-01' })).toBe(false)
    expect(passa({ obrigatoria: false, diasDaSemana: null, fim: '2027-02-01' })).toBe(false)
    expect(passa({ obrigatoria: false, diasDaSemana: null })).toBe(true)
  })

  it('tarefa lida de servidor antigo, sem os campos, é comum e vale hoje', () => {
    const lida = tarefaSchema.parse({
      id: RESPONSAVEL,
      titulo: 'Louça',
      peso: 2,
      modo: 'aberta',
      responsavelId: null,
      bonusDetestada: false,
      recorrencia: 'recorrente',
      prazo: null,
    })
    expect(lida).toMatchObject({ obrigatoria: false, diasDaSemana: null, inicio: null, fim: null, valeHoje: true })
    expect(lida.valorDoBonus).toBe(BONUS_DA_TAREFA_DETESTADA)
  })
})

describe('frequência da tarefa (ADR-0041)', () => {
  const passa = (campos: object) => criarTarefaSchema.safeParse({ titulo: 'Trocar a roupa de cama', ...campos }).success

  it('qualquer tarefa que repete pode ter dias, em qualquer modo', () => {
    expect(passa({ diasDaSemana: [6] })).toBe(true)
    expect(passa({ modo: 'rodizio', responsavelId: RESPONSAVEL, diasDaSemana: [1, 3, 5] })).toBe(true)
    expect(passa({ modo: 'fixo', responsavelId: RESPONSAVEL, diasDaSemana: [0, 1, 2, 3, 4, 5, 6] })).toBe(true)
  })

  it('sem dias é todo dia; lista vazia não é nada', () => {
    expect(criarTarefaSchema.parse({ titulo: 'Louça' }).diasDaSemana).toBeNull()
    expect(passa({ diasDaSemana: [] })).toBe(false)
    expect(passa({ diasDaSemana: [7] })).toBe(false)
    expect(passa({ diasDaSemana: [6, 6] })).toBe(false)
  })

  it('a de uma vez só não tem dias: ela já tem prazo', () => {
    const resultado = criarTarefaSchema.safeParse({ titulo: 'Conserto', recorrencia: 'unica', diasDaSemana: [6] })
    expect(resultado.success).toBe(false)
    expect(resultado.error?.issues.map((issue) => issue.path)).toEqual([['diasDaSemana']])
  })
})

describe('pontos', () => {
  it('uma estrela, um ponto, de 1 a 5 — e só degraus inteiros (ADR-0027)', () => {
    for (const peso of [1, 2, 3, 4, 5]) {
      expect(pesoDeTarefaSchema.parse(peso)).toBe(peso)
      expect(pontosDaTarefa({ peso, modo: 'fixo', bonusDetestada: false })).toBe(peso)
    }
    for (const fora of [0, 6, 2.5, 'medio']) expect(pesoDeTarefaSchema.safeParse(fora).success).toBe(false)
  })

  it('o bônus entra só em rodízio, mesmo com a marcação ligada', () => {
    const detestada = { peso: 3, bonusDetestada: true } as const
    expect(pontosDaTarefa({ ...detestada, modo: 'rodizio' })).toBe(3 + BONUS_DA_TAREFA_DETESTADA)
    expect(pontosDaTarefa({ ...detestada, modo: 'fixo' })).toBe(3)
    expect(pontosDaTarefa({ ...detestada, modo: 'aberta' })).toBe(3)
    expect(pontosDaTarefa({ peso: 1, modo: 'rodizio', bonusDetestada: false })).toBe(1)
  })

  it('o bônus automático (todos detestam) é o mesmo +2, sem somar com o manual (ADR-0036)', () => {
    expect(pontosDaTarefa({ peso: 2, modo: 'rodizio', bonusDetestada: false, bonusAutomatico: true })).toBe(
      2 + BONUS_DA_TAREFA_DETESTADA,
    )
    expect(pontosDaTarefa({ peso: 2, modo: 'rodizio', bonusDetestada: true, bonusAutomatico: true })).toBe(
      2 + BONUS_DA_TAREFA_DETESTADA,
    )
    expect(pontosDaTarefa({ peso: 2, modo: 'fixo', bonusDetestada: false, bonusAutomatico: true })).toBe(2)
  })

  it('o bônus vale o que a casa ajustou, e some com a casa desligada (ADR-0038)', () => {
    const detestada = { peso: 2, modo: 'rodizio', bonusDetestada: true } as const
    expect(pontosDaTarefa({ ...detestada, valorDoBonus: 4 })).toBe(6)
    expect(pontosDaTarefa({ ...detestada, bonusAutomatico: true, valorDoBonus: 1 })).toBe(3)
    expect(pontosDaTarefa({ ...detestada, valorDoBonus: 0 })).toBe(2)
    expect(temBonus({ ...detestada, valorDoBonus: 0 })).toBe(false)
    expect(temBonus({ ...detestada, valorDoBonus: 3 })).toBe(true)
    expect(pontosDaTarefa({ peso: 2, modo: 'fixo', bonusDetestada: false, valorDoBonus: 5 })).toBe(2)
  })
})

describe('bônus da casa', () => {
  it('liga ou desliga, e vale de 1 a 5 pontos', () => {
    for (const pontos of [BONUS_MINIMO, 2, BONUS_MAXIMO]) {
      expect(bonusDaCasaSchema.safeParse({ ativo: true, pontos }).success).toBe(true)
    }
    for (const pontos of [0, 6, 2.5, '2']) {
      expect(bonusDaCasaSchema.safeParse({ ativo: true, pontos }).success).toBe(false)
    }
    expect(bonusDaCasaSchema.safeParse({ ativo: false, pontos: 2 }).success).toBe(true)
    expect(bonusDaCasaSchema.safeParse({ ativo: true }).success).toBe(false)
    expect(bonusDaCasaSchema.safeParse({ ativo: true, pontos: 2, casaId: 'x' }).success).toBe(false)
  })
})

describe('tarefa lida', () => {
  it('não carrega contador, histórico nem pontos — isso seria breakdown por pessoa (ADR-0010)', () => {
    const chaves = Object.keys(tarefaSchema.shape)
    // `hoje` diz se a tarefa já foi feita hoje, nunca por quem (ADR-0028).
    // `obrigatoria` e os dias dizem o combinado da tarefa, não o que alguém fez (ADR-0030).
    expect(chaves).toEqual([
      'id',
      'titulo',
      'peso',
      'modo',
      'responsavelId',
      'bonusDetestada',
      'bonusAutomatico',
      'valorDoBonus',
      'recorrencia',
      'prazo',
      'hoje',
      'obrigatoria',
      'diasDaSemana',
      'inicio',
      'fim',
      'valeHoje',
    ])
    expect(chaves.filter((chave) => /pont|conclu|contador|vezes|ultim/i.test(chave))).toEqual([])
  })
})
