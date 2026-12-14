# Superfícies

Uma funcionalidade fica completa quando se usa na app e, quando faz sentido, fora dela: o Claude (por um
servidor MCP da Ecosystem) e scripts. A lógica no main torna isso possível sem a escrever duas vezes.

O servidor MCP está em `app/mcp/` (`npm run mcp`, registado no Claude Code como `elite-ecosystem`).
Cada "não" é uma dívida, revista antes de cada versão.

| Funcionalidade | App | MCP / Claude | Nota |
|---|---|---|---|
| CRM (leads, pipeline) | sim | só leitura | `crm_leads`, `crm_clientes`; a tabela `lead` em produção ainda não tem `estado`/`notas` |
| Inbox (Libredesk) | sim | sim | `inbox_conversas`, `inbox_mensagens`, `inbox_responder`; falta ligar email e WhatsApp |
| Descarregar vídeos | sim | sim | `descarregar_video`, `downloads_recentes` |
| Engenharia reversa / Estudo | sim | não | |
| Tendências, guiões, anúncios | sim | não | |
| Chamadas (notas do Gemini) | sim | não | Agência → Chamadas; lê Drive/Calendar e o CRM; escreve no CRM só por clique |
| Publicar nas redes | sim | não | por cliente; link remoto do cliente servido pelo agendador (Worker) |
