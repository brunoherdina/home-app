/**
 * O que o domínio do Casa responde FORA de `/api/` (story 13b, B4): a página
 * do link do convite e os dois arquivos que ligam o domínio ao app.
 *
 * Tudo aqui é função pura — recebe o que precisa e devolve texto —, para o
 * teste rodar sem banco e sem `.env`. Quem lê o config é a rota.
 */

import { POLITICA_DE_PRIVACIDADE, TERMOS_DE_USO } from './textosLegais.js'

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
  .formulario { display: flex; flex-direction: column; gap: 1rem; text-align: left; margin-top: 1.5rem; }
  .formulario label { display: flex; flex-direction: column; gap: .35rem; font-weight: 600; }
  .formulario input[type=email], .formulario input[type=password] { padding: .75rem; border: 1px solid #D8D4CA;
           border-radius: 12px; font-size: 1rem; background: #FFFFFF; color: #1C1B18; }
  .formulario .caixa { flex-direction: row; align-items: center; font-weight: 400; }
  .formulario button { border: 0; font-size: 1rem; cursor: pointer; }
  .perigo { background: #B3412F; }
  main.texto { max-width: 42rem; text-align: left; }
  main.texto h2 { font-size: 1.15rem; margin: 1.75rem 0 .5rem; }
  main.texto ul { line-height: 1.5; padding-left: 1.25rem; }
  main.texto li { margin: .35rem 0; }
  main.texto a { color: #4A5D3A; }
`

function pagina(titulo: string, corpo: string, classe?: 'texto'): string {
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
<main${classe ? ` class="${classe}"` : ''}>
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

/**
 * A página para excluir a conta sem abrir o app (ADR-0040): o Google Play
 * exige um caminho fora do app, além do de dentro. E-mail, senha e a caixa de
 * confirmação; o formulário volta para o mesmo endereço, sem script.
 */
export function paginaDeExcluirConta(): string {
  return pagina(
    'Excluir a conta do Nosso Canto',
    `<h1>Excluir a sua conta</h1>
<p>Também dá para excluir pelo app: <strong>Configurações → Excluir minha conta</strong>.</p>
<p>Se a sua casa tiver outro adulto, sai só a sua conta, e o que você fez continua na casa sem o seu nome. Se você for o último adulto, a casa inteira sai, com as crianças e tudo o que foi registrado nela.</p>
<p class="nota">Não tem volta.</p>
<form method="post" action="/excluir-conta" class="formulario">
  <label>E-mail da conta<input type="email" name="email" autocomplete="email" required></label>
  <label>Senha<input type="password" name="senha" autocomplete="current-password" required></label>
  <label class="caixa"><input type="checkbox" name="confirma" value="sim" required> Entendi que a exclusão não tem volta</label>
  <button type="submit" class="botao perigo">Excluir minha conta</button>
</form>`,
  )
}

/** Excluiu. `saiu` diz se foi só a conta ou a casa inteira. */
export function paginaDaContaExcluida(saiu: 'conta' | 'casa'): string {
  const texto =
    saiu === 'casa'
      ? 'Você era o último adulto, então a casa saiu junto, com as crianças e tudo o que foi registrado nela.'
      : 'A sua casa continua com os outros moradores, e o que você fez lá ficou sem o seu nome.'
  return pagina(
    'Conta excluída',
    `<h1>Sua conta foi excluída</h1>
<p>${escapa(texto)}</p>
<p class="nota">Se ainda estiver com o app aberto em algum celular, ele vai pedir para entrar de novo.</p>`,
  )
}

/**
 * E-mail inexistente, senha errada ou caixa desmarcada: mesma resposta, para a
 * página não dizer quem tem conta.
 */
export function paginaDeExclusaoRecusada(): string {
  return pagina(
    'Não deu para excluir',
    `<h1>Não deu para excluir a conta</h1>
<p>Confira o e-mail e a senha, marque a caixa de confirmação e tente de novo.</p>
<p><a class="botao" href="/excluir-conta">Voltar</a></p>
<p class="nota">Esqueceu a senha? Peça uma nova no app, em <strong>Esqueci a senha</strong>.</p>`,
  )
}

/** `/privacidade`: a política que o Google Play exige numa URL pública. */
export function paginaDaPolitica(): string {
  return pagina('Política de privacidade do Nosso Canto', POLITICA_DE_PRIVACIDADE, 'texto')
}

/** `/termos`: o que a pessoa aceita no cadastro. */
export function paginaDosTermos(): string {
  return pagina('Termos de uso do Nosso Canto', TERMOS_DE_USO, 'texto')
}
