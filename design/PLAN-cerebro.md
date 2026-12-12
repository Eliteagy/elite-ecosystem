# Plano: Cérebro (IAs) + nova Elite

Pedido do Gui, 12/12/2026. Ainda não aprovado: nada de código antes do "sim".

## Objetivo

1. Novo ecrã **IAs > Cérebro** na Elite Ecosystem: uma IA com todas as skills instaladas, com memória que
   aprende, ligada ao WhatsApp, sempre ligada enquanto o PC estiver ligado.
2. A **Elite** (assistente) passa a ter o aspeto da referência: barra lateral flutuante de vidro, ícones em
   coluna que abre com nomes, e painel de conversa ao lado ("Ask Elite anything…").

## Referências

- Visual: reel @code.xr "AI SideBar" (https://www.instagram.com/p/Dgm6jfftN6S/), folha em
  `design/ref-elite-sidebar-codexr.jpg`. Barra em pílula de vidro bordô, 3 estados: só ícones → ícones com
  nomes por secções (Main, Business, Team, Workspace) → painel de chat com avatar, "Thinking…" e campo em baixo.
- Memória: ECC (affaan-m/ECC, MIT, já instalado como plugin `everything-claude-code`): hooks de memória de
  sessão (session-start/session-end), instintos com confiança (continuous-learning-v2), `/learn`, `/evolve`.
- Já existe: Elite (Apollo Super IA, cérebro Gemini + gemma4, voz "Elite"); fluxo WhatsApp do Agent Floor
  (whatsapp-web.js, respostas a leads do CRM); MCP `elite-ecosystem` (CRM, Inbox, downloads); Rotinas 24h.

## Arquitetura proposta

- **Motor do Cérebro** = `claude` CLI em modo headless (subscrição Max, sem chave de API). Carrega sozinho todas
  as skills, agentes e MCP (incluindo `elite-ecosystem`). Um processo do main da Ecosystem
  (`src/main/cerebro/`) recebe mensagens, chama `claude -p --resume <sessão>` e devolve a resposta.
- **Memória** = pasta `cerebro/memoria/` com os hooks do ECC (resumo de cada sessão, instintos aprendidos) +
  o índice de memórias que já uso. O ecrã mostra o que ele aprendeu e deixa apagar.
- **WhatsApp** = reusar a ligação do Agent Floor (whatsapp-web.js) ou a Inbox (Cloud API). Ver pergunta 1.
- **Sempre ligado** = arranca com a Ecosystem (que já arranca com o Windows, escondida na bandeja).
- **Ecrã Cérebro**: estado (ligado, WhatsApp ligado, última mensagem), conversa, skills ativas, memória
  (instintos e resumos), registo do que fez.

## Decisões do Gui (12/12)

- O Cérebro fala só com o Gui. No WhatsApp: conversa "Mensagem para mim" do número principal (ligado por QR,
  como dispositivo associado). Ignora todas as outras conversas: não lê nem responde a clientes.
- Motor: Claude (plano Max) com todas as skills e o MCP `elite-ecosystem`.
- Visual: a assistente Elite (pílula do canto) passa a barra lateral do mock `design/mock-elite-sidebar.png`:
  1) só ícones; 2) ícones + nomes (Agência / IA / Conta, "Ask Elite anything… Ctrl J"); 3) painel de chat ao lado.
  Cores da Elite (laranja #ff7a1a sobre vidro preto-bordô). Fundo à volta preto (lição 37).

## Fases

1. Cérebro no main da Ecosystem: fila de mensagens, `claude -p` com sessão retomada, teto diário, registo.
2. Memória ECC: resumo por sessão + instintos em `cerebro/memoria/`, ecrã para ver e apagar.
3. WhatsApp: só a conversa consigo próprio; comandos perigosos pedem "confirmo".
4. Ecrã IAs > Cérebro (estado, conversa, skills, memória, registo).
5. Elite: nova barra lateral (pílula do canto passa a ser o estado 1), comparada lado a lado com o mock.

## Riscos

- WhatsApp Web automatizado pode levar a bloqueio do número (já aconteceu a 11/12). Respostas só a quem o Gui
  autorizar, com limites.
- Cada mensagem gasta limite do plano Max (5 h). Pôr teto diário.
- Ações perigosas (enviar a clientes, apagar, pagar) pedem confirmação ao Gui no próprio WhatsApp.

## Critérios de aceitação

- Mandar mensagem ao Cérebro pelo WhatsApp e ele responder usando skills e o MCP (ex.: "que leads entraram hoje?").
- Ele lembra-se de algo dito ontem (memória entre sessões).
- Ecrã Cérebro mostra estado, conversa e memória.
- Elite com a barra lateral nova, aprovada por mock antes de código.
