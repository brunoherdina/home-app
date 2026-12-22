/**
 * O que o domínio do Casa responde FORA de `/api/` (story 13b, B4): a página
 * do link do convite e os dois arquivos que ligam o domínio ao app.
 *
 * Tudo aqui é função pura — recebe o que precisa e devolve texto —, para o
 * teste rodar sem banco e sem `.env`. Quem lê o config é a rota.
 */

/** O pacote Android e o bundle iOS (ADR-0039; antes, ADR-0017). */
export const ID_DO_APP = 'br.com.nossocantoapp'

/**
 * `/.well-known/assetlinks.json`: diz ao Android que `casa.prumoz.com.br`
 * confia no app assinado com estes certificados, e o link do convite abre o
 * app direto em vez do navegador (App Link verificado).
 */
export function assetLinks(fingerprints: readonly string[]) {
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: ID_DO_APP,
        sha256_cert_fingerprints: [...fingerprints],
      },
    },
  ]
}

/**
 * `/.well-known/apple-app-site-association`: o mesmo papel no iPhone. Só o
 * caminho do convite abre o app; o resto do domínio (a API) continua sendo
 * do navegador.
 */
export function associacaoApple(teamId: string) {
  return {
    applinks: {
      details: [
        {
          appIDs: [`${teamId}.${ID_DO_APP}`],
          components: [{ '/': '/convite/*', comment: 'convite para entrar numa casa' }],
        },
      ],
    },
  }
}

function escapa(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

/**
 * CSS curto e inline: a página não carrega nada de fora (a CSP abaixo proíbe),
 * e as cores repetem as do app à mão porque o design system mora no app.
 */
const ESTILO = `
  body { margin: 0; font-family: system-ui, sans-serif; background: #FAF8F3; color: #1C1B18; }
  main { max-width: 26rem; margin: 0 auto; padding: 2.5rem 1.5rem; text-align: center; }
  h1 { font-size: 1.5rem; margin: 0 0 .5rem; }
  p { line-height: 1.5; margin: .75rem 0; }
  .codigo { font-size: 2.25rem; font-weight: 700; letter-spacing: .4em; margin: 1.5rem 0; }
  .botao { display: inline-block; padding: .9rem 1.5rem; border-radius: 999px; background: #4A5D3A;
           color: #FFFFFF; text-decoration: none; font-weight: 600; }
  .nota { font-size: .9rem; color: #6F6C64; }
`

function pagina(titulo: string, corpo: string): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapa(titulo)}</title>
<style>${ESTILO}</style>
</head>
<body>
<main>
${corpo}
</main>
</body>
</html>
`
}

/**
 * A página de quem abriu o link SEM o app abrir junto: o Android ainda não
 * verificou o domínio, o app não está instalado ou o link foi aberto no
 * computador. Mostra o código, que é o caminho que sempre funciona, e um botão
 * pelo esquema `casa://`, que o Chrome abre quando a pessoa toca.
 *
 * A página não consulta o banco e não diz se o código vale: responder
 * diferente para código vivo e morto transformaria esta URL num jeito de
 * testar códigos sem passar pelo rate limit do aceite. Quem decide é o app,
 * na hora de entrar.
 */
export function paginaDoConvite(codigo: string): string {
  const c = escapa(codigo)
  return pagina(
    'Convite para uma casa no Nosso Canto',
    `<h1>Você foi convidado para uma casa</h1>
<p>Este é o código do convite:</p>
<p class="codigo">${c}</p>
<p><a class="botao" href="casa://convite/${c}">Abrir no app Nosso Canto</a></p>
<p>Se o botão não abrir, entre no Nosso Canto, toque em <strong>Entrar numa casa</strong> e digite o código.</p>
<p class="nota">Ainda não tem o app? Peça para quem te convidou. O código vale para uma pessoa só e tem validade.</p>`,
  )
}

/** Link com código fora do formato: mesma página para todo erro, sem eco do que veio. */
export function paginaDeLinkInvalido(): string {
  return pagina(
    'Link de convite inválido',
    `<h1>Este link de convite não está certo</h1>
<p>Peça um código novo para quem te convidou.</p>`,
  )
}
