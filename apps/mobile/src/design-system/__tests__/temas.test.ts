import { describe, expect, it } from 'vitest'
import { contraste, idsDeTema, TEMA_PADRAO, temaPorId, temas } from '../temas'
import { cores } from '../tokens'

/** WCAG 2.1 AA para texto de tamanho normal. */
const MINIMO = 4.5

describe('temas de cor', () => {
  it.each(idsDeTema.map((id) => [id, temas[id]] as const))('%s lê bem nos três pares que usa', (_id, tema) => {
    // Rótulo do botão primário.
    expect(contraste(tema.sobrePrincipal, tema.principal)).toBeGreaterThanOrEqual(MINIMO)
    // Link, título e aba ativa em cima do fundo da tela e do cartão.
    expect(contraste(tema.principal, cores.papel)).toBeGreaterThanOrEqual(MINIMO)
    expect(contraste(tema.principal, cores.superficie)).toBeGreaterThanOrEqual(MINIMO)
    // Chip escolhido e botão suave: a principal em cima do próprio claro.
    expect(contraste(tema.principal, tema.principalClaro)).toBeGreaterThanOrEqual(MINIMO)
    // Texto comum dentro de um aviso ou cartão tingido com o claro.
    expect(contraste(cores.tinta, tema.principalClaro)).toBeGreaterThanOrEqual(MINIMO)
  })

  it('o id de cada tema é a chave dele', () => {
    for (const id of idsDeTema) expect(temas[id].id).toBe(id)
  })

  it('o padrão é o musgo de sempre', () => {
    expect(temas[TEMA_PADRAO].principal).toBe(cores.moss)
    expect(temas[TEMA_PADRAO].principalClaro).toBe(cores.mossClaro)
  })

  it('id desconhecido ou vazio cai no padrão', () => {
    expect(temaPorId('uva').id).toBe('uva')
    expect(temaPorId(null).id).toBe(TEMA_PADRAO)
    expect(temaPorId('roxo-antigo').id).toBe(TEMA_PADRAO)
  })

  it('a conta de contraste bate com os extremos conhecidos', () => {
    expect(contraste('#000000', '#FFFFFF')).toBeCloseTo(21, 5)
    expect(contraste('#777777', '#777777')).toBeCloseTo(1, 5)
  })
})
