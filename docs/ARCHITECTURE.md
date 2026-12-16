# Arquitetura

## Processos

| Processo | Pasta | Faz |
|---|---|---|
| main (Node) | `app/src/main` | Toda a lógica: base de dados, IA, rede, ficheiros, serviços locais. Regista o IPC em `index.ts`. |
| preload | `app/src/preload/index.ts` | Expõe `window.api` ao ecrã, só com `ipcRenderer.invoke`. |
| renderer (React) | `app/src/renderer/src` | Os ecrãs. `App.tsx` tem o menu (`AREAS`) e escolhe o ecrã (`tela`). |
| Cérebro | `app/src/main/cerebro` | `claude -p` só leitura (skills, sem hooks, MCP elite-ecosystem), sessão por dia com `--resume`, instintos em `userData/cerebro/estado.json`, WhatsApp pela ponte `cerebro/whatsapp.ts` para o módulo WhatsApp da própria app (conversa "Mensagem para mim"). |
| WhatsApp | `app/src/main/whatsapp` | Veio do Agent Floor (15/12). `whatsapp-web.js` 1.34.8 (com `patches/whatsapp-web.js+1.34.8.patch`, aplicado no `postinstall`) no Brave sem janela; sessão e `state.json` em `userData/whatsapp`. Respostas só a leads do CRM (espera 45 s, horário, fila fora de horas, pausa de 48 h quando o Gui escreve, opt-out, passagens ao Gui), ronda diária (seguimentos 3/7/14, novas do CRM, listas e Google Maps, pára com 3 erros seguidos), notas de voz (faster-whisper local), Google Calendar (tokens cifrados com `safeStorage`). Por defeito tudo desligado e em Ensaio. Na 1.ª vez importa o estado de `~/.agent-floor/whatsapp/state.json` (só lê). IPC `whatsapp:*`; ainda sem ecrã. |
| MCP (Node, sem Electron) | `app/mcp` | Servidor stdio para o Claude: CRM, Inbox, downloads. Reusa módulos do main que não dependem do Electron. |
| shared | `app/src/shared` | Tipos (`tipos.ts`) e funções puras usadas pelos dois lados. |

O renderer corre com isolamento de contexto e sem Node. Em produção há CSP no `index.ts` do main.

## Dados

- SQLite em `%APPDATA%\Elite Ecosystem\adscaleai.db` (repositório em `app/src/main/db`).
- Segredos cifrados com `safeStorage` na mesma base (ecrã Ligações). As chaves entram, nunca voltam ao ecrã.
- Ficheiros grandes (vídeos, análises) em pastas do utilizador; ex.: downloads em
  `Documents\apps e wb sites ai\Elite Agency\Obecidian\Vídeos Baixados - Redes Sociais` (`ELITE_DOWNLOADS`).

## IA

- `app/src/main/motor`: corre o `claude` CLI (subscrição Max, sem chave de API) e o `codex` CLI.
  `total_cost_usd` que o CLI devolve é uma estimativa; com a subscrição não é cobrado.
- `app/src/main/elite/gemini.ts`: Gemini (chave no cofre) para vídeo e tendências.

## Serviços locais dentro da app (webviews)

Cada um tem origem e partição próprias em `app/src/main/elite/ia.ts` (`ORIGENS_IA`, `PARTICOES_IA`),
e `webviewIAPermitido` só deixa abrir essas combinações.

| Ecrã | Serviço | Arranque |
|---|---|---|
| Agência > Inbox | Libredesk (Docker) `127.0.0.1:9000` | `docker compose up -d` em `Elite Agency\Apps\libredesk`; login automático como `System` |
| (fora do menu desde 16/12) WhatsApp Pro | WA-AKG | pelo servidor do Agent Floor; ecrã `iaWhatsapp` fica no código para se poder repor |
| Automações > n8n | n8n | pelo servidor do Agent Floor |
| Agência > CRM | CRM Next.js `localhost:4311` | `crm-servidor.ts` |
| IAs > Browser | qualquer site http(s), partição `persist:browser` | `main/browser/servico.ts`: `prepararSessaoBrowser` (permissões, UA, downloads) e `endurecerPaginaBrowser` (pop-ups viram separadores, só http(s)); o `will-attach-webview` só deixa passar esta partição com http(s) ou `about:blank` |
| IAs > Browser, modo Brave Elite | Brave verdadeiro, perfil em `userData/browser/brave-elite`, porta de depuração só em 127.0.0.1 | `main/browser/brave.ts`: abre o Brave com `--remote-debugging-port=0`, lê a porta em `DevToolsActivePort`, lista/ativa/abre separadores por `/json/*` e lê o texto de um separador com um só `Runtime.evaluate` por WebSocket (8 s). Ids só hexadecimais, URLs só http(s). Existe porque a Google bloqueia o login em browsers embutidos |
| Agência > Chamadas > Gravar chamada | Ecrã ou janela escolhida + som do PC (loopback) + microfone, gravados em `userData/gravacoes/<data>/` (`video.webm`, `mic.webm`, `sistema.webm`) | `main/gravador/`: a gravação corre numa janela-barra própria (`?barra=gravador`, `setContentProtection`, fora da captura) que manda pedaços de 2 s por IPC; só essa janela pode mandar pedaços e só ela recebe o ecrã (`setDisplayMediaRequestHandler`). No fim: `ffmpeg -c copy` (duração e índice), faster-whisper por pista (modo `segments` do `transcrever.py`) e `juntarFalas` (Gui = microfone, Cliente = som do PC, eco tirado). Linha na tabela `chamada` (`origem = 'gravador'`, migração 27) e a mesma análise. Vídeo em `elite-grav://video/<id>` por partes |

## Menu

`AREAS` em `App.tsx`: Conteúdo, Engenharia reversa, Agência, Anúncios, IAs, Automações, Conta.
Nomes dos ecrãs em `i18n-dic.ts` (`nav.*`, PT e EN).
