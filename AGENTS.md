# Trabalhar na Elite Ecosystem

A Elite Ecosystem é a app de secretária da Elite Agency (Electron + React + TypeScript + SQLite), em `app/`.
Este ficheiro tem só as regras de trabalho. Como a app está feita, e porquê, está em `docs/`, e muda no
mesmo commit que o código.

## Ler primeiro

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): processos, pastas, como uma funcionalidade passa do main ao ecrã.
- [docs/ENGINEERING.md](docs/ENGINEERING.md): comandos, verificação, segurança, segredos.
- [docs/UI.md](docs/UI.md): menu, design, textos, funções planeadas.
- [docs/SURFACES.md](docs/SURFACES.md): o que já se usa fora da app (Claude, CLI, MCP) e o que falta.
- [docs/ROADMAP.md](docs/ROADMAP.md): feito, a seguir, pendente do Gui.

## Estrutura

- O comportamento vive em `app/src/main` (e o que é puro em `app/src/shared`). O ecrã (`app/src/renderer`)
  só mostra e chama `window.api`. Assim a mesma função pode servir a app, um script ou um servidor MCP.
- Cada funcionalidade nova: lógica num módulo do main, `ipcMain.handle` registado em `index.ts`, ponte em
  `app/src/preload/index.ts`, tipo em `app/src/shared/tipos.ts`, ecrã no renderer, teste em `app/tests/`.
- Ficheiros novos com menos de 500 linhas. Dividir por responsabilidade. Os 15 ficheiros que já passam
  disso dividem-se quando se mexe neles a sério, não de propósito numa só vez.
- `cerebro/` é conhecimento que a app lê (regras PT-PT, papéis, esquemas). Não meter código lá.

## Código

- TypeScript estrito. Sem `any` novo. Erros com mensagem em PT-PT que diga o que fazer.
- Todo o input é não confiável: o que vem do ecrã, de ficheiros, da rede e das IA. Validar no main.
  Tudo o que cresce tem limite (tamanho de texto, número de itens, tempo).
- Nada lento no processo principal sem `await`/timeout; nada pesado no renderer.
- Comentários explicam o porquê, não o quê.

## Verificar

Antes de cada commit, tudo isto passa, e as falhas são contadas como são:

```
cd app
npm run check     # typecheck + testes + build
```

- Cada comportamento tem um teste que consegue falhar, incluindo o caminho de erro.
- Nunca enfraquecer um teste nem mudar o valor esperado só para passar.
- Nunca dizer "funciona" sem ter corrido. Se só correram os testes e não a app, dizê-lo.
- Não controlar o ecrã (cliques, screenshots) sem autorização do Gui.

## Segredos e dados

- Chaves e tokens só no cofre da app (`safeStorage`) ou em `.env` fora do repositório. Nunca no código,
  nos testes, nos logs nem no chat.
- O repositório `Eliteagy/elite-ecosystem` é PÚBLICO. Antes de cada push, nada de chaves, dados de
  clientes, telefones ou emails reais.
- Nunca fazer push para `origin` (`alfarjoao/adscaleai`, o repo original do João). O remoto certo é `elite`.

## Git

- Commits pequenos e convencionais: `feat(area): ...`, `fix`, `refactor`, `docs`, `chore`, `test`.
- Trabalho direto no ramo `elite-ecosystem`; push para `elite` depois de `npm run check` passar.
- Docs mudam no mesmo commit que o comportamento que descrevem.
- Nunca commitar `node_modules/`, `out/`, `release/`, bases de dados ou ficheiros locais.

## Agentes em paralelo

`.claude/workflows/ecosystem-feature-pass.js`: por funcionalidade, constrói num worktree, testa com um
modelo barato e corrige uma vez. Só corre quando o Gui pede um workflow.
