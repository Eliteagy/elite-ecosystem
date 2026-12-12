# Superfícies

Uma funcionalidade fica completa quando se usa na app e, quando faz sentido, fora dela: o Claude (por um
servidor MCP da Ecosystem) e scripts. A lógica no main torna isso possível sem a escrever duas vezes.

Hoje só existe a app. Cada linha é uma dívida, revista antes de cada versão.

| Funcionalidade | App | MCP / Claude | Nota |
|---|---|---|---|
| CRM (leads, pipeline) | sim | não | O CRM tem API própria em `localhost:4311` |
| Inbox (Libredesk) | sim | não | Libredesk tem API REST; falta ligar email e WhatsApp |
| Descarregar vídeos | sim | não | |
| Engenharia reversa / Estudo | sim | não | |
| Tendências, guiões, anúncios | sim | não | |
| Publicar nas redes | sim | não | |

Próximo passo: servidor MCP `elite-ecosystem` (stdio) que chama os mesmos módulos do main, sem Electron.
