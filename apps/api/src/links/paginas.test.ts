import { describe, expect, it } from 'vitest'
import {
  ID_DO_APP,
  assetLinks,
  associacaoApple,
  paginaDaPolitica,
  paginaDeLinkInvalido,
  paginaDoConvite,
  paginaDosTermos,
} from './paginas.js'

const SHA = Array.from({ length: 32 }, () => 'AB').join(':')

describe('página do link do convite', () => {
  it('mostra o código e o botão que abre o app pelo esquema casa://', () => {
    const html = paginaDoConvite('A1B2C3')
    expect(html).toContain('<p class="codigo">A1B2C3</p>')
    expect(html).toContain('href="casa://convite/A1B2C3"')
  })

  it('não carrega script nem nada de fora', () => {
    const html = paginaDoConvite('A1B2C3')
    expect(html).not.toMatch(/<script|src=|https?:\/\//i)
  })

  it('escapa o que entra, mesmo que o schema já barre', () => {
    expect(paginaDoConvite('<b>')).not.toContain('<b>')
  })

  it('o link inválido não repete o que veio na URL', () => {
    expect(paginaDeLinkInvalido()).not.toMatch(/convite\//)
  })
})

describe('arquivos do .well-known', () => {
  it('assetlinks liga o domínio ao pacote do Casa com as impressões digitais dadas', () => {
    const [entrada] = assetLinks([SHA])
    expect(entrada?.relation).toEqual(['delegate_permission/common.handle_all_urls'])
    expect(entrada?.target).toEqual({
      namespace: 'android_app',
      package_name: ID_DO_APP,
      sha256_cert_fingerprints: [SHA],
    })
  })

  it('a associação da Apple abre o app só no caminho do convite', () => {
    const [detalhe] = associacaoApple('ABCDE12345').applinks.details
    expect(detalhe?.appIDs).toEqual(['ABCDE12345.br.com.nossocantoapp'])
    expect(detalhe?.components.map((c) => c['/'])).toEqual(['/convite/*'])
  })
})

describe('política de privacidade e termos de uso', () => {
  it('a política nomeia a empresa, as crianças, a exclusão e os prestadores', () => {
    const html = paginaDaPolitica()
    expect(html).toContain('Herdina e Da Silva Tecnologia LTDA')
    expect(html).toContain('60.434.395/0001-62')
    expect(html).toContain('mailto:bruno.herdina@prumoz.com.br')
    expect(html).not.toContain('PREENCHER')
    expect(html).toContain('<h2>Crianças</h2>')
    expect(html).toContain('href="/excluir-conta"')
    for (const prestador of ['Hostinger', 'Resend', 'Expo']) expect(html).toContain(prestador)
  })

  it('os termos proíbem conteúdo ofensivo e apontam o Reportar um problema', () => {
    const html = paginaDosTermos()
    expect(html).toContain('Reportar um problema')
    expect(html).toContain('href="/privacidade"')
  })

  it('texto fixo: sem script e com a largura de leitura', () => {
    for (const html of [paginaDaPolitica(), paginaDosTermos()]) {
      expect(html).not.toMatch(/<script/i)
      expect(html).toContain('<main class="texto">')
    }
  })
})
