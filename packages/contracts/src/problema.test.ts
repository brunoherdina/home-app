import { expect, test } from 'vitest'
import { MAXIMO_DO_RELATO, relatoDeProblemaSchema } from './problema'

test('relato de problema: tira os espaços das pontas e exige um texto que diga algo', () => {
  expect(relatoDeProblemaSchema.safeParse({ texto: '   curto   ' }).success).toBe(false)
  const ok = relatoDeProblemaSchema.safeParse({ texto: '  Apareceu uma tarefa com palavrão.  ' })
  expect(ok.success).toBe(true)
  expect(ok.data?.texto).toBe('Apareceu uma tarefa com palavrão.')
})

test('relato de problema: tem teto, para o e-mail não virar depósito', () => {
  expect(relatoDeProblemaSchema.safeParse({ texto: 'a'.repeat(MAXIMO_DO_RELATO) }).success).toBe(true)
  expect(relatoDeProblemaSchema.safeParse({ texto: 'a'.repeat(MAXIMO_DO_RELATO + 1) }).success).toBe(false)
})
