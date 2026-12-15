# Automações Instagram (tipo ManyChat): plano

Data: 15/12/2026. Estado: plano. Falta o "sim" do Gui. Ainda não há código.

## Decisões do Gui (15/12)
- Contas: @goldrajch_ e também clientes. O código é multi-conta desde o início. As contas dos clientes só funcionam depois da App Review da Meta.
- Fluxo: completo.
- Servidor: o Worker Cloudflare `elite-agendador` (D1 + cron), ligado 24 h por dia.

## O que a pessoa vê
1. A pessoa comenta a palavra-chave ("arroz") num post ou reel.
2. Recebe uma resposta pública ao comentário. O texto varia entre 3 a 5 versões para não parecer spam.
3. Recebe uma DM com texto e botão ("Ok, seguir em frente").
4. Se a regra exige seguir a conta e a pessoa ainda não segue, recebe "Segue-me e carrega outra vez" e o botão aparece de novo.
5. Se a regra pede o email, a pessoa escreve o email na DM. O Worker valida o email e guarda-o.
6. Recebe os passos seguintes encadeados: link, lead magnet, texto ou outro botão.
7. A pessoa entra no CRM como lead, com @, email, regra e post.

## Regras de um disparo
- Uma regra liga a conta a um ou mais posts (ou a todos) e a uma lista de palavras-chave.
- Cada palavra-chave casa por palavra inteira ou por "contém". Maiúsculas, acentos e emojis à volta não contam.
- Uma pessoa recebe a DM só uma vez por regra e por post.
- Há um limite de DMs por hora para cada conta. O que passa o limite espera na fila e o cron envia-o depois.
- Os comentários da própria conta são ignorados.

## Limites da Meta (a cumprir)
- Private Reply: 1 mensagem por comentário, no máximo 7 dias depois do comentário. O endpoint é `POST /{ig-user-id}/messages` com `recipient: { comment_id }`.
- Depois de a pessoa responder ou carregar no botão, abre-se uma janela de 24 h para mais mensagens.
- Botões: quick replies e generic template com postback, que chegam pelo webhook `messages` / `messaging_postbacks`.
- Saber se a pessoa segue a conta: `is_user_follow_business` na User Profile API.
- Permissões: `instagram_manage_comments`, `instagram_manage_messages`, `pages_manage_metadata` e `pages_messaging` (adicionar à config Meta "Publicar"; depois Ligar outra vez).
- Clientes: é preciso a App Review com Advanced Access destas permissões. Pede um screencast, a política de privacidade em eliteagency.digital e Business Verification do portfolio "Star Eyes".

## Arquitetura

### Worker (`agendador/`)
- `GET /ig/webhook`: verificação (`hub.challenge`) com `IG_VERIFY_TOKEN`.
- `POST /ig/webhook`: valida `X-Hub-Signature-256` com o App Secret e responde 200 logo a seguir. O resto corre em `ctx.waitUntil`.
  - Evento `comments`: procura a regra que casa e cria um disparo. Envia a resposta pública e a Private Reply.
  - Evento `messages` / `postback` / quick reply: avança o fluxo da pessoa (follow gate, email, passo seguinte).
- O cron (que já existe, a cada minuto) envia a fila parada pelo limite por hora e repete o que falhou, com backoff.
- `GET/PUT /ig/regras` (com `SEGREDO`): a app sincroniza as regras e lê os disparos e os leads.
- Os tokens das Páginas ficam cifrados com `CHAVE_TOKENS`, que já existe.

### D1 (`schema.sql`)
- `ig_contas`: ig_user_id, page_id, token cifrado, nome e cliente.
- `ig_regras`: conta, posts (JSON ou "todos"), palavras, resposta pública (JSON com variantes), passos (JSON), seguir obrigatório, pedir email, ativa e limite por hora.
- `ig_conversas`: conta, igsid da pessoa, regra, passo atual, email, estado e data da última mensagem.
- `ig_disparos`: comentário, regra, pessoa, estado (fila / enviado / falhou / ignorado), erro e datas. Tem uma chave única (regra, post, pessoa).

### App Electron
- `src/main/automacoes/`: cliente do Worker, sincronização de regras, importação de leads para o CRM e ligação das contas (usa o token Meta do Publicar).
- Ecrã "Automações" (Marketing → Automações):
  - Lista de regras com os números de cada uma: comentários, DMs, cliques e emails.
  - Editor da regra: escolher o post (grelha de miniaturas do IG), palavras-chave, variantes da resposta pública, construtor de passos (mensagem, botão, seguir, pedir email, link) e pré-visualização ao estilo DM do Instagram.
  - Histórico com estado e erro por disparo.
  - Contas: @goldrajch_ e clientes, cada uma com o estado da App Review.

## Fases
1. Meta: adicionar as permissões, Ligar outra vez a conta e assinar o webhook com o URL do Worker. Teste com a ferramenta "Test" do painel Meta.
2. Worker + D1: webhook, matching, Private Reply e resposta pública, com testes unitários do matching e da assinatura.
3. Fluxo completo: botões, follow gate, email, passos e cron com limite por hora.
4. UI no Ecosystem: Pinterest e mock primeiro (processo-design), depois o "sim" do Gui, depois o código.
5. CRM: os leads entram com a origem "Instagram: <regra>".
6. Teste real: outra conta comenta "arroz" num reel de teste e recebe a DM em menos de 10 s. Depois carrega no botão, segue a conta, envia o email e recebe o link.
7. App Review para os clientes: screencast, política de privacidade e Business Verification.

## Riscos
- Bloqueio por spam: o limite por hora, as variantes e a mensagem única por pessoa e por post reduzem o risco.
- Token da Página expira ou é revogado: o Worker marca a conta como "precisa de ligar" e a app mostra um aviso.
- App Review recusada: os clientes ficam para depois. O @goldrajch_ continua a funcionar em modo de desenvolvimento.
- A Private Reply só funciona até 7 dias depois do comentário: o que fica na fila mais tempo passa a "expirado".

## Critérios de aceitação
- Comentário com a palavra-chave → resposta pública e DM em menos de 10 s.
- Cada pessoa recebe a DM no máximo uma vez por regra e por post.
- O follow gate e a recolha do email funcionam. O lead aparece no CRM.
- Assinatura inválida → 403. Nenhum token aparece em logs.
- Funciona com o PC desligado.
