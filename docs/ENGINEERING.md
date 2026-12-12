# Engenharia

## Comandos (em `app/`)

| Comando | Para quê |
|---|---|
| `npm run dev` | App em desenvolvimento |
| `npm run check` | typecheck + testes + build: obrigatório antes de commit |
| `npm test` / `npm run typecheck` / `npm run build` | Cada passo sozinho |
| `npm run rebuild` | Recompila o `better-sqlite3` para a versão do Electron |
| `npm run dist` | Instalador Windows |

A app instalada no PC arranca pelo atalho "Elite Ecosystem" (electron.exe com a pasta `app` como argumento)
e lê `out/`: depois de `npm run build`, reiniciar a app para ver a mudança.

## Testes

- vitest em `app/tests/`. Módulos do main que importam `electron` usam `vi.mock('electron', ...)`.
- Funções com efeitos (rede, disco) recebem a pasta/dependência por parâmetro para o teste usar uma pasta temporária.
- Um teste depende de `cerebro/conhecimento/copy-dono.md` (privado) e é saltado sem ele.

## Segurança

- IPC: validar tipos e tamanhos de tudo o que vem do renderer (`typeof`, `slice`, listas brancas).
- Webviews: só origens loopback conhecidas, com partição própria e `sandbox=yes`.
- Processos externos: `spawn` com array de argumentos, nunca uma string de shell com input do utilizador.
- Variáveis `ANTHROPIC_*` não passam para processos filhos que não precisam delas (ver `crm-servidor.ts`).
- Segredos: nunca imprimir; ler só no main; referir pelo nome da variável.

## Windows

- Bash é Git Bash; caminhos com espaços sempre entre aspas.
- Rust neste PC é GNU: para compilar crates nativas, MinGW em `C:\Users\Goldrajch\tools\mingw64\bin` à frente no PATH.
