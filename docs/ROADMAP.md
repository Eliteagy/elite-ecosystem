# Roadmap

## Feito (dezembro 2026)

- Agência > Inbox com Libredesk, login automático, "Verificar emails" dentro da Inbox.
- Repositório próprio `Eliteagy/elite-ecosystem` (público desde 12/12/2026).
- IAs > Cérebro: Claude (plano Max) com skills, MCP e memória de instintos; responde na conversa "Mensagem para mim" do WhatsApp (módulo WhatsApp da própria app desde 15/12). Cérebro 3D igual ao da Elite (vista própria): lê memoria/cerebro.json da Elite (skills, agentes, MCP, regras) mais os instintos; forma Constelação por defeito (mock E de 12/12: pontos de luz na malha do córtex com bloom, painel com contadores, lobos, Memórias e WhatsApp, barra de pergunta a flutuar, etiqueta ao passar o rato) mais Humano, Holograma e Neurónios; procura, cartão; acelera quando pensa. As cores do cérebro seguem a cor de destaque da página (Definições → Aparência) e mudam ao vivo (paleta.ts). A configuração (modelo, teto, WhatsApp) fica na vista Conversa.
- WhatsApp do Agent Floor passou para a Ecosystem (15/12, `app/src/main/whatsapp`, só o motor e IPC `whatsapp:*`, sem ecrã ainda): respostas a leads do CRM, ronda diária, agenda Google, notas de voz, conversa do Cérebro. O Agent Floor fica só para ver as skills. Falta: ecrã, ler o QR outra vez, ligar o Google Calendar outra vez, desligar o WhatsApp do Agent Floor.
- Servidor MCP da Ecosystem (`app/mcp/`): CRM (leitura), Inbox, downloads.
- Chamadas (14/12): Agência → Chamadas (mock `design/mock-chamadas.png`, plano `design/PLAN-chamadas.md`). Login Google só de leitura (Drive + Calendar, mesma app do YouTube, token `cham_google` no cofre); importa as "Notas do Gemini" de 10 em 10 min, encontra o convidado do Meet no Calendar e o contacto no CRM (cliente ou lead, por email e depois por nome), analisa com o Gemini (resumo, objeções, sinais, nota 0-10, próximo passo, mensagem; sem "marketing"). Tabela `chamada` (migração 25). "Guardar no CRM" só por clique: cliente → linha nas notas; lead → `chamada_lead`.
- Publicar para clientes (14/12): ecrã com seletor de cliente em pills (Conteúdo → Publicar) e grelha "Redes dos clientes" em Conta → Ligações (mock `design/mock-publicar-clientes.png`, A). Backend: lista própria de clientes (`pub_cliente`, migração 24); contas por cliente no cofre (`pub_conta_<rede>_c<id>`; "Eu" = id 0 mantém as chaves antigas). Meta: o login é o do Gui e escolhe-se a Página que o cliente partilhou. YouTube: o cliente adiciona o Gui como gestor do canal. TikTok, LinkedIn e Pinterest: link remoto no agendador (`agendador/src/convites.ts`): o cliente faz login no telemóvel, o Worker troca o código e guarda as contas cifradas com a chave pública RSA da app; a app vai buscá-las a cada minuto e apaga-as da nuvem.
- Automações Instagram, tipo ManyChat (15/12, só o motor; plano em `app/design/PLAN-automacoes-instagram.md`): o Worker `agendador` recebe o webhook da Meta em `/ig/webhook` (assinatura `X-Hub-Signature-256` com `IG_APP_SECRET`). Fluxo: comentário com a palavra-chave → resposta pública + 1.ª DM (Private Reply) com botão → seguir a conta (opcional) → email (opcional) → passos (texto, link, botão). 1 disparo por pessoa por regra e por post, limite por hora, fila no cron, expira aos 7 dias / 24 h. Regras validadas em `src/shared/ig-automacoes.ts`; tabelas `ig_conta`, `ig_regra`, `ig_disparo` no D1; rotas da app `/ig/contas|regras|disparos|leads`. Falta: ecrã (mock primeiro), ligar contas a partir da app, leads no CRM.
- Ecrã Conteúdo → Automações IG (15/12, mock `app/design/mock-automacoes-B.png`, quadro B): conta, regras em separadores, cartões arrastáveis com fios, zoom/pan, paleta de passos, editor do cartão e pré-visualização da DM. Regras validadas no main e guardadas no PC (`config_app` `ig_regras`); "Ligar conta" (15/12) reaproveita o Publicar: envia o App Secret da Meta (`PUT /ig/app`, cifrado no D1), a conta Instagram com o token da Página (`PUT /ig/contas`, o Worker descobre a Página por `/me` e subscreve-a) e as regras; cada Guardar sobe a regra e os números vêm de `GET /ig/regras`. Se o agendador falhar, a regra fica no PC com aviso.
- Conta → Cofre (15/12): passwords e números do Gui e dos clientes. Ficheiro `userData/cofre/cofre.json` cifrado com AES-256-GCM e chave scrypt (N=2^17) da password mestra; escrita atómica com `.bak`. A chave só vive no main enquanto aberto; fecha após 10 min sem uso, ao bloquear o Windows e ao sair. O ecrã nunca recebe a lista de passwords (só revelar/copiar uma a uma); a cópia limpa-se aos 20 s. Espera crescente depois de 3 tentativas erradas. Sem recuperação se a mestra for esquecida.
- Separador Telemóvel (NectarLink) feito e retirado a 12/12: o Gui usa iPhone e a app iOS precisa de Mac.

## A seguir

1. MCP: engenharia reversa, tendências e guiões (ver `SURFACES.md`).
2. Coluna "Cost" nos custos: mostrar como estimativa incluída no plano Max, sem alarme vermelho.
3. Limpar `ANTHROPIC_*` do ambiente sempre que a app chama o `claude` CLI.
4. Dividir os ficheiros com mais de 500 linhas quando se mexer neles.

## Pendente do Gui

- Publicar para clientes: deploy do agendador (`wrangler login`, `d1 create`, `schema.sql`, secrets `SEGREDO` e `CHAVE_TOKENS`); registar `https://elite-agendador.goldrajchbusiness.workers.dev/cb` como redirect nas apps TikTok (plataforma Web), LinkedIn e Pinterest.

- Automações Instagram: na app Meta, adicionar `instagram_manage_comments`, `instagram_manage_messages`, `pages_manage_metadata` e `pages_messaging` à config "Publicar" e Ligar outra vez; produto Webhooks → objeto Instagram, URL `https://elite-agendador.goldrajchbusiness.workers.dev/ig/webhook`, campos `comments` e `messages`/`messaging_postbacks`; secrets `IG_APP_SECRET` e `IG_VERIFY_TOKEN` no Worker. Para responder a pessoas sem papel na app: App Review com Advanced Access.
- Inbox: palavra-passe de app do Gmail (email) e número + token da WhatsApp Cloud API.
- 21st.dev: chave `API_KEY_21ST` para a skill `site-pro`.
