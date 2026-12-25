/**
 * Os textos da política de privacidade e dos termos de uso, servidos em
 * `/privacidade` e `/termos` (conformidade com o Google Play, ADR-0040 e
 * `@casa/contracts/legal`).
 *
 * Escritos a partir do que o app guarda de verdade (schema, migrations e
 * ADRs). Mudou o que o app coleta ou com quem fala, muda aqui junto, e a data
 * de atualização também: o Play exige que a política bata com o formulário de
 * Data safety.
 *
 * HTML fixo, escrito aqui: nada de entrada de usuário passa por estes textos.
 */

/** Quem responde pelo app. Aparece nos dois textos. */
const EMPRESA = 'Herdina e Da Silva Tecnologia LTDA'
/** CNPJ da empresa. */
const CNPJ = '60.434.395/0001-62'
/** E-mail público para privacidade e dúvidas. */
const EMAIL_DE_CONTATO = 'bruno.herdina@prumoz.com.br'

export const ATUALIZADO_EM = '25 de dezembro de 2026'

export const POLITICA_DE_PRIVACIDADE = `<h1>Política de privacidade do Nosso Canto</h1>
<p class="nota">Última atualização: ${ATUALIZADO_EM}</p>

<p>O Nosso Canto é um app gratuito para organizar as tarefas da casa, combinar quem faz o quê e, nas famílias, deixar as crianças ganharem pontos pelas tarefas e trocá-los por tempo de atividades. Esta política explica quais dados o app trata, para quê, com quem e por quanto tempo, e como você exerce os seus direitos pela Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018).</p>

<h2>Quem é o controlador</h2>
<p>${EMPRESA}, CNPJ ${CNPJ}, responsável pelo app Nosso Canto. Contato para privacidade e para exercer os seus direitos: <a href="mailto:${EMAIL_DE_CONTATO}">${EMAIL_DE_CONTATO}</a>.</p>

<h2>Quais dados o app trata</h2>
<p><strong>Da conta de um adulto:</strong></p>
<ul>
  <li>apelido e cor, que os outros moradores da casa veem;</li>
  <li>e-mail, usado para entrar, confirmar a conta e recuperar a senha;</li>
  <li>senha, guardada só como resumo criptográfico (hash), que ninguém consegue ler;</li>
  <li>códigos temporários de confirmação de e-mail e de recuperação de senha, também guardados só como resumo.</li>
</ul>
<p><strong>Da casa e do uso do app:</strong></p>
<ul>
  <li>o nome e o tipo da casa (casal, república ou família) e quem mora nela;</li>
  <li>as tarefas, quem fez cada uma, os pontos, as listas de compras e os seus itens;</li>
  <li>as recompensas, os pedidos e as trocas das crianças, e o tempo usado em cada troca;</li>
  <li>as marcas de "curto" e "detesto" em cada tarefa, que por padrão só a própria pessoa vê;</li>
  <li>os ajustes da casa e o registro de quem propôs e aprovou cada mudança.</li>
</ul>
<p><strong>Da criança</strong> (veja a seção própria abaixo): apelido, cor, tarefas, pontos, pedidos e trocas. A criança não tem e-mail nem senha.</p>
<p><strong>Técnicos:</strong></p>
<ul>
  <li>as sessões de cada aparelho conectado à conta, para manter você conectado;</li>
  <li>registros de acesso ao servidor, com endereço IP, data e hora;</li>
  <li>se você ligar os lembretes, o endereço de entrega de notificações daquele aparelho e o que você escolheu receber;</li>
  <li>um identificador aleatório de instalação e informações de falha que o serviço de atualização do app (Expo) recebe ao buscar novas versões.</li>
</ul>
<p><strong>Quando você escreve para nós:</strong> o texto do "Reportar um problema" chega por e-mail ao nosso contato, com o identificador interno da sua conta, para podermos investigar. Esse texto não fica guardado no app.</p>
<p>O app não pede localização, contatos, fotos, câmera nem microfone, não mostra anúncios e não usa ferramentas de rastreamento ou de publicidade.</p>

<h2>Para que usamos os dados</h2>
<ul>
  <li>Fazer o app funcionar: criar e manter a sua conta e a sua casa, mostrar as tarefas, somar os pontos e ligar o aparelho da criança. Base legal: execução do serviço que você pediu (art. 7º, V, da LGPD).</li>
  <li>Mandar os e-mails de confirmação e de recuperação de senha. Base legal: execução do serviço.</li>
  <li>Mandar ao aparelho os lembretes que você ligou. Base legal: execução do serviço.</li>
  <li>Manter o app seguro, evitar abuso (por exemplo, limitar tentativas de senha) e corrigir falhas. Base legal: legítimo interesse (art. 7º, IX) e cumprimento de obrigação legal.</li>
  <li>Guardar os registros de acesso pelo prazo que o Marco Civil da Internet exige. Base legal: obrigação legal (art. 7º, II).</li>
  <li>Tratar os dados da criança com o consentimento do responsável (art. 14). Veja abaixo.</li>
</ul>
<p>Não vendemos dados pessoais e não os usamos para publicidade.</p>

<h2>Crianças</h2>
<p>Só um adulto da casa pode cadastrar uma criança. No cadastro, ele declara que é pai, mãe ou responsável legal e autoriza o tratamento dos dados dela, e o app registra quando essa autorização foi dada. Da criança, o app guarda só o apelido, a cor, as tarefas, os pontos, os pedidos e as trocas, e o endereço de entrega de notificações do aparelho dela, se os lembretes forem ligados nele. Ela entra no próprio aparelho com um código de uso único que um adulto gera, sem e-mail e sem senha. Os pedidos dela esperam a confirmação de um adulto.</p>
<p>Qualquer adulto da casa pode remover a criança a qualquer momento, em Configurações. Com a remoção, saem a conta dela, as sessões, os códigos, os pedidos e as trocas. Os pontos das tarefas que ela fez continuam no total da casa, sem nada que os ligue a ela.</p>

<h2>Com quem compartilhamos</h2>
<p>Só com prestadores de serviço que operam os dados em nosso nome, para fazer o app funcionar:</p>
<ul>
  <li><strong>Hostinger:</strong> o servidor onde ficam o app e o banco de dados;</li>
  <li><strong>Resend:</strong> o envio dos e-mails de código e dos relatos de problema;</li>
  <li><strong>Expo:</strong> a entrega das atualizações do app e dos lembretes;</li>
  <li><strong>Google (Firebase Cloud Messaging):</strong> a entrega dos lembretes nos aparelhos Android. O aviso diz só quantas tarefas ou pedidos há, sem nomes.</li>
</ul>
<p>Alguns desses prestadores podem processar dados fora do Brasil. Nesses casos, a transferência segue o que a LGPD permite para a execução do serviço. Também podemos fornecer dados a autoridades quando a lei ou uma ordem judicial obrigar.</p>
<p>Dentro da casa, os moradores veem o que o app mostra a todos: apelidos, tarefas, listas, pontos da casa e recompensas. As suas marcas de "curto" e "detesto" só aparecem para os outros adultos se você ligar essa opção.</p>

<h2>Por quanto tempo guardamos</h2>
<ul>
  <li>Os dados da conta e da casa ficam enquanto a conta existir.</li>
  <li>O endereço de entrega dos lembretes é apagado quando você os desliga, sai da conta ou quando o Google avisa que o app não está mais no aparelho.</li>
  <li>Os códigos de confirmação e de recuperação valem por pouco tempo e não servem depois de usados ou vencidos.</li>
  <li>As cópias de segurança do banco são feitas todo dia e guardadas por 14 dias. Um dado excluído pode continuar nessas cópias até elas serem descartadas.</li>
  <li>Os registros de acesso são guardados pelo prazo que o Marco Civil da Internet exige.</li>
</ul>

<h2>Como excluir a sua conta</h2>
<p>No app, em <strong>Configurações → Excluir minha conta</strong>, ou sem abrir o app, na página <a href="/excluir-conta">excluir conta</a>. O app pede a sua senha de novo para confirmar.</p>
<ul>
  <li>Se a casa tiver outro adulto, sai a sua conta e os dados que são só seus. O que você fez na casa, como tarefas concluídas, continua lá sem o seu nome.</li>
  <li>Se você for o último adulto da casa, a casa inteira sai junto, com as crianças e tudo o que foi registrado nela.</li>
</ul>
<p>A exclusão não tem volta. Os dados saem das cópias de segurança em até 14 dias.</p>

<h2>Os seus direitos</h2>
<p>Pela LGPD, você pode pedir a confirmação de que tratamos os seus dados, o acesso a eles, a correção, a anonimização ou eliminação do que for desnecessário, a portabilidade, informações sobre com quem compartilhamos e a revogação do consentimento. Para qualquer um desses pedidos, escreva para <a href="mailto:${EMAIL_DE_CONTATO}">${EMAIL_DE_CONTATO}</a>. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</p>

<h2>Segurança</h2>
<p>Toda a comunicação com o servidor usa HTTPS. As senhas e os códigos ficam só como resumos criptográficos. No banco de dados, cada pessoa só alcança os dados da própria casa, e a conta de criança não cria nem apaga tarefas. Nenhum sistema é perfeito: se acontecer um incidente que possa trazer risco a você, vamos avisar você e a ANPD como a lei manda.</p>

<h2>Mudanças nesta política</h2>
<p>Quando esta política mudar, atualizamos a data no topo. Se a mudança for importante, avisamos pelo app ou por e-mail.</p>
`

export const TERMOS_DE_USO = `<h1>Termos de uso do Nosso Canto</h1>
<p class="nota">Última atualização: ${ATUALIZADO_EM}</p>

<p>Estes termos valem entre você e ${EMPRESA}, CNPJ ${CNPJ}, responsável pelo app Nosso Canto. Ao criar uma conta, você aceita estes termos e a <a href="/privacidade">política de privacidade</a>.</p>

<h2>O que é o Nosso Canto</h2>
<p>Um app gratuito para dividir as tarefas da casa, combinar quem faz o quê, manter listas de compras e, nas famílias, deixar as crianças ganharem pontos pelas tarefas e trocá-los por tempo de atividades que um adulto libera.</p>

<h2>Quem pode usar</h2>
<ul>
  <li>A conta com e-mail e senha é só para maiores de 18 anos.</li>
  <li>Uma criança só entra no app cadastrada por um adulto da casa que seja pai, mãe ou responsável legal dela. Esse adulto responde pelo uso que a criança faz do app.</li>
</ul>

<h2>A sua conta</h2>
<ul>
  <li>Use um e-mail que seja seu e mantenha a sua senha em segredo.</li>
  <li>Você responde pelo que é feito com a sua conta e com os aparelhos das crianças que você ligou.</li>
  <li>Se perceber uso que não foi seu, troque a senha e escreva para nós.</li>
</ul>

<h2>O que você escreve no app</h2>
<p>Tarefas, listas, recompensas e outros conteúdos que você cria ficam visíveis para os moradores da sua casa. Você continua dono do que escreve e nos autoriza a guardar e mostrar esse conteúdo só para fazer o app funcionar.</p>
<p>Não é permitido usar o app para:</p>
<ul>
  <li>publicar conteúdo ofensivo, discriminatório, violento, sexual ou que humilhe alguém;</li>
  <li>assediar, ameaçar ou expor outra pessoa, ou publicar dados pessoais dela sem permissão;</li>
  <li>qualquer coisa ilegal ou que coloque uma criança em risco;</li>
  <li>tentar acessar dados de outras casas, burlar limites de segurança ou atrapalhar o funcionamento do app.</li>
</ul>
<p>Viu algo assim? Use <strong>Configurações → Reportar um problema</strong>. Podemos remover conteúdo e suspender ou encerrar contas que descumpram estas regras.</p>

<h2>Crianças e recompensas</h2>
<p>Os pontos e as recompensas existem só dentro do app e não valem dinheiro. Quem decide as recompensas, libera as trocas e acompanha o tempo de tela da criança são os adultos da casa.</p>

<h2>Gratuidade e disponibilidade</h2>
<p>O app é gratuito. Fazemos o possível para mantê-lo no ar e funcionando bem, mas ele pode ter falhas, ficar fora do ar para manutenção ou mudar de funcionalidade. Mantenha à parte o que for crítico para você.</p>

<h2>Responsabilidade</h2>
<p>O Nosso Canto ajuda a organizar a casa, mas as decisões e os combinados são de quem mora nela. Na medida que a lei permite, não respondemos por desentendimentos entre moradores nem por danos indiretos causados pelo uso ou pela falta do app. Nada nestes termos tira os direitos que o Código de Defesa do Consumidor garante a você.</p>

<h2>Encerrar a conta</h2>
<p>Você pode excluir a sua conta quando quiser, no app ou na página <a href="/excluir-conta">excluir conta</a>, como explica a política de privacidade. Podemos encerrar uma conta que descumpra estes termos, avisando antes quando der.</p>

<h2>Mudanças nestes termos</h2>
<p>Quando estes termos mudarem, atualizamos a data no topo. Se a mudança for importante, avisamos pelo app ou por e-mail antes de ela valer.</p>

<h2>Lei e foro</h2>
<p>Estes termos seguem a lei brasileira. Fica eleito o foro do domicílio do usuário.</p>

<h2>Contato</h2>
<p><a href="mailto:${EMAIL_DE_CONTATO}">${EMAIL_DE_CONTATO}</a></p>
`
