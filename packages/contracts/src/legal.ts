/**
 * Onde moram a política de privacidade e os termos de uso (conformidade com o
 * Google Play, 2026-12-22).
 *
 * O Play exige a política numa URL pública e um link para ela dentro do app;
 * os termos são o que a pessoa aceita antes de criar tarefas e listas que a
 * casa toda vê (política de conteúdo gerado pelo usuário). Os dois links ficam
 * aqui, num lugar só, para o app e as páginas da API usarem o mesmo endereço,
 * e para a troca de domínio (ADR-0039) mexer numa linha.
 */
export const ENDERECO_DO_SITE = 'https://casa.prumoz.com.br'

export const LINK_DA_POLITICA_DE_PRIVACIDADE = `${ENDERECO_DO_SITE}/privacidade`

export const LINK_DOS_TERMOS_DE_USO = `${ENDERECO_DO_SITE}/termos`

/**
 * A página para pedir a exclusão da conta sem abrir o app (ADR-0040). O Google
 * Play exige este endereço no Console, além do caminho dentro do app.
 */
export const LINK_DE_EXCLUIR_CONTA = `${ENDERECO_DO_SITE}/excluir-conta`
