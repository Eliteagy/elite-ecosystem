# AdscaleAI

App de secretária local (Electron + React + TypeScript) para gerar, validar e analisar anúncios da Meta.

Regras de trabalho para pessoas e agentes: [AGENTS.md](AGENTS.md). Como a app está feita: [docs/](docs/).

## O que está aqui

| pasta | o que é |
|---|---|
| `app/` | o código da app (Electron + React + SQLite) e os testes |
| `cerebro/` | a base de conhecimento que a app lê: regras de português PT-PT, papéis e esquemas dos motores, marcas de exemplo |
| `imgs/` | fotos dos criativos (vazia: cada utilizador põe as suas) |

## Instalar e correr

```
cd app
npm install
npm run dev        # arranca a app em modo desenvolvimento
npm run check      # typecheck + testes + build (obrigatório antes de commit)
npm test           # testes (vitest)
npm run typecheck  # verificação de tipos
npm run dist       # gera o instalador Windows (NSIS) em release/
```

Requisitos: Node 20+ e as ferramentas de compilação nativas do teu sistema (o módulo `better-sqlite3` é nativo; se for preciso, `npm run rebuild`).

## Ligações (Meta, Claude, Codex)

Este repositório **não traz chaves, contas nem dados**. Cada utilizador configura tudo dentro da app, no ecrã Ligações:

- **Meta**: regista a tua própria app Meta (Facebook Login for Business) e define as variáveis de ambiente `ADS_META_APP_ID` e `ADS_META_CONFIG_ID` antes de arrancar; depois liga a tua conta pelo botão "Ligar com Facebook". A leitura é só de leitura e os tokens ficam cifrados na base de dados local da tua máquina.
- **Claude / Codex**: usam o CLI que tiveres instalado e autenticado na tua máquina.

## Dados

A app arranca só com espaços, marcas e criativos de exemplo ("Espaço Exemplo", "Negócio Exemplo"), sem contas Meta pré-preenchidas. Tudo o que crias fica numa base SQLite local, fora do repositório.

Um teste (`create`, frases de copy) depende de um ficheiro de copy privado (`cerebro/conhecimento/copy-dono.md`) e é saltado quando ele não existe. Os outros correm todos.
