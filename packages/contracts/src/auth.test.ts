import { expect, test } from 'vitest'
import {
  codigoDeRecuperacaoSchema,
  confirmacaoDeEmailSchema,
  estadoDoEmailSchema,
  loginSchema,
  redefinicaoComConfirmacaoSchema,
  redefinicaoDeSenhaSchema,
  registroComConfirmacaoSchema,
  registroSchema,
} from './auth'

/**
 * Testes de INTENÇÃO (casa-qa): cada caso aqui trava uma regra de negócio que
 * antes só existia como comentário no schema. O typecheck não vê nenhuma
 * delas — trocar o `pipe` por checks encadeados, ou alinhar a senha do login
 * com a do registro "por consistência", compila liso e só quebra em produção.
 */

const registroValido = {
  apelido: 'Bruno',
  cor: 'verde-menta',
  email: 'bruno@example.com',
  senha: 'a'.repeat(8),
}

test('e-mail é normalizado ANTES de validado: "  Foo@Bar.COM  " vira "foo@bar.com"', () => {
  // Se o trim/toLowerCase rodar DEPOIS do formato (checks encadeados em vez de
  // pipe), o espaço das pontas reprova e este teste falha.
  const { email } = registroSchema.parse({ ...registroValido, email: '  Foo@Bar.COM  ' })
  expect(email).toBe('foo@bar.com')
})

test('e-mail com espaço INTERNO reprova — trim só limpa as pontas', () => {
  expect(registroSchema.safeParse({ ...registroValido, email: 'foo @bar.com' }).success).toBe(false)
})

test('registro: senha de 7 caracteres reprova, 8 passa (NIST SP 800-63B; era 12 até 2026-12-16)', () => {
  expect(registroSchema.safeParse({ ...registroValido, senha: 'a'.repeat(7) }).success).toBe(false)
  expect(registroSchema.safeParse({ ...registroValido, senha: 'a'.repeat(8) }).success).toBe(true)
})

test('login aceita qualquer senha NÃO VAZIA — a assimetria com o registro é deliberada', () => {
  // A política de comprimento vale no REGISTRO. No login, senha curta deve
  // chegar ao argon2 e falhar como 401, não como 400 — senão a primeira
  // mudança de política desloga pra sempre quem criou a conta antes dela.
  // Este teste existe para DOCUMENTAR a assimetria: quem "consertar" o login
  // para `senhaSchema` reprova aqui e lê o porquê.
  expect(loginSchema.safeParse({ email: 'a@b.com', senha: 'x' }).success).toBe(true)
  expect(loginSchema.safeParse({ email: 'a@b.com', senha: '' }).success).toBe(false)
})

test('registro exige cor — apelido e cor são escolhidos na mesma tela da Fase 0', () => {
  // `moradores.cor` é NOT NULL: sem a cor no payload, a rota de registro
  // (story 4) não teria de onde tirar o valor.
  const { cor: _cor, ...semCor } = registroValido
  expect(registroSchema.safeParse(semCor).success).toBe(false)
})

test('criar conta: confirmação diferente reprova NO CAMPO da confirmação', () => {
  const r = registroComConfirmacaoSchema.safeParse({
    ...registroValido,
    confirmacao: 'b'.repeat(8),
    aceitaTermos: true,
  })
  expect(r.success).toBe(false)
  expect(r.error?.issues.map((i) => i.path.join('.'))).toEqual(['confirmacao'])
  expect(
    registroComConfirmacaoSchema.safeParse({
      ...registroValido,
      confirmacao: registroValido.senha,
      aceitaTermos: true,
    }).success,
  ).toBe(true)
})

test('criar conta: sem o aceite dos termos não passa, e o erro sai no campo do aceite', () => {
  for (const aceitaTermos of [false, undefined]) {
    const r = registroComConfirmacaoSchema.safeParse({
      ...registroValido,
      confirmacao: registroValido.senha,
      aceitaTermos,
    })
    expect(r.success).toBe(false)
    expect(r.error?.issues.map((i) => i.path.join('.'))).toEqual(['aceitaTermos'])
  }
})

test('o aceite dos termos não viaja: o payload do registro descarta o campo', () => {
  const { success, data } = registroSchema.safeParse({ ...registroValido, aceitaTermos: true })
  expect(success).toBe(true)
  expect(data).not.toHaveProperty('aceitaTermos')
})

test('a confirmação não viaja: o payload do registro descarta o campo', () => {
  // O servidor valida com `registroSchema`, que não conhece `confirmacao`. Se
  // alguém trocar o objeto por `strict()`, o formulário enviando o campo daria
  // 400 — o app tira a confirmação antes de mandar, e este teste trava o lado
  // de cá: o schema do payload continua aceitando o objeto sem ela.
  const { success, data } = registroSchema.safeParse({ ...registroValido, confirmacao: 'x' })
  expect(success).toBe(true)
  expect(data).not.toHaveProperty('confirmacao')
})

test('código de recuperação: 6 números, com espaço e traço do e-mail tolerados', () => {
  expect(codigoDeRecuperacaoSchema.parse(' 123 456 ')).toBe('123456')
  expect(codigoDeRecuperacaoSchema.parse('123-456')).toBe('123456')
  expect(codigoDeRecuperacaoSchema.safeParse('12345').success).toBe(false)
  expect(codigoDeRecuperacaoSchema.safeParse('12345a').success).toBe(false)
})

test('redefinir senha: a senha nova segue a MESMA política do registro', () => {
  const base = { email: 'a@b.com', codigo: '123456' }
  expect(redefinicaoDeSenhaSchema.safeParse({ ...base, novaSenha: 'a'.repeat(7) }).success).toBe(false)
  expect(redefinicaoDeSenhaSchema.safeParse({ ...base, novaSenha: 'a'.repeat(8) }).success).toBe(true)
  const r = redefinicaoComConfirmacaoSchema.safeParse({
    ...base,
    novaSenha: 'a'.repeat(8),
    confirmacao: 'a'.repeat(9),
  })
  expect(r.error?.issues.map((i) => i.path.join('.'))).toEqual(['confirmacao'])
})

test('confirmação de e-mail aceita o código copiado com espaço ou traço, e só 6 números', () => {
  expect(confirmacaoDeEmailSchema.parse({ codigo: '012 345' }).codigo).toBe('012345')
  expect(confirmacaoDeEmailSchema.parse({ codigo: '012-345' }).codigo).toBe('012345')
  expect(confirmacaoDeEmailSchema.safeParse({ codigo: '12345' }).success).toBe(false)
  expect(confirmacaoDeEmailSchema.safeParse({ codigo: 'abcdef' }).success).toBe(false)
})

test('estado do e-mail: conta sem e-mail (criança) é e-mail nulo, nunca string vazia', () => {
  expect(estadoDoEmailSchema.parse({ email: null, verificado: false })).toEqual({
    email: null,
    verificado: false,
  })
  expect(estadoDoEmailSchema.safeParse({ verificado: true }).success).toBe(false)
})
