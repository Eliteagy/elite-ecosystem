# Servidor MCP da Elite Ecosystem

Deixa o Claude usar o CRM, a Inbox e o downloader da Ecosystem sem abrir a app (stdio).

| Ferramenta | Faz |
|---|---|
| `crm_leads`, `crm_clientes` | Lê leads e clientes (Postgres do CRM), só leitura |
| `inbox_conversas`, `inbox_mensagens` | Lê a Inbox (Libredesk) |
| `inbox_responder` | Envia resposta ou nota interna |
| `descarregar_video`, `downloads_recentes` | yt-dlp, mesmas pastas do ecrã Descarregar |

Arrancar: `npm run mcp` (em `app/`). Registar no Claude Code:

```
claude mcp add -s user elite-ecosystem -- node "<app>/node_modules/tsx/dist/cli.mjs" "<app>/mcp/server.ts"
```

Segredos: lê `DATABASE_URL` do `.env.local` do CRM e a password do System do `.env` da Libredesk. Nunca os
devolve. Caminhos mudam com `ELITE_RAIZ`, `ELITE_CRM_ENV`, `ELITE_INBOX_ENV`, `ELITE_INBOX_URL`, `ELITE_DOWNLOADS`.
