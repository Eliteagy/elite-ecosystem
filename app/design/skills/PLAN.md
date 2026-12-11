# Plano: "Skills": biblioteca para descobrir skills (Elite Ecosystem)

Data: 11/12/2026. Pedido do Gui: "uma página para descobrir skills e encontrar skills com palavras-chave. Meto marketing e aparecem skills de marketing, como uma biblioteca, sem estar baixada no computador, como um Google."

## Objetivo
Pesquisar o catálogo público de skills (skills.sh, o mesmo que o `npx skills find` do repositório vercel-labs/skills usa) dentro da Ecosystem. Nada é instalado ao pesquisar.

## Fonte de dados (testada hoje)
- `GET https://skills.sh/api/search?q=<palavras>&limit=50`: sem chave, responde em cerca de 2 s.
  - Cada resultado traz `source` (dono/repo), `skillId`, `name` e `installs`.
- A API devolve forks repetidos (ex.: `ai-video-generation` aparece em 5 repos falsos). Correção:
  - juntar por `skillId` e ficar com o mais instalado;
  - marcar a origem como oficial (vercel-labs, anthropics, microsoft, heygen-com…) ou desconhecida.
- Descrição: a API não a traz. Ao abrir uma skill, ler o `SKILL.md` do GitHub (raw) e mostrar a `description` e o início do texto. Se não houver, mostrar o link para skills.sh.
- As chamadas são feitas no processo main (IPC `skills:procurar` e `skills:detalhe`) e ficam 10 min em cache.

## Onde fica
Menu INTELIGÊNCIA ARTIFICIAL > IAs, novo ecrã "Skills" (`tela: 'iaSkills'`, ícone `Library`). Ficheiros:
- `src/renderer/src/IASkills.tsx` + estilos em `ia.css`
- `src/main/elite/skills.ts` (IPC, cache, validação da pesquisa com no máximo 80 caracteres)
- `App.tsx`, `preload`, `i18n-dic.ts` (entradas novas)

## Ecrã
1. Barra de pesquisa grande ao centro, "Procurar skills… (ex.: marketing, seo, vídeo)", com Enter e debounce de 400 ms.
2. Chips de categorias rápidas: Marketing, Vendas, Vídeo, Design, SEO, Anúncios, Código, Testes, Automação.
3. Resultados em grelha de cartões. Cada cartão mostra:
   - nome e repo;
   - instalações (ex.: "285 mil");
   - selo "Oficial", ou "Pouco usada" se tiver menos de 100 instalações;
   - selo "Já tens", se a skill existir em `~/.claude/skills`.
4. Ao clicar num cartão abre um painel lateral com:
   - a descrição do `SKILL.md`;
   - botões "Ver no skills.sh", "Ver no GitHub" e "Copiar comando" (`npx skills add dono/repo@skill`).
5. Sem pesquisa, o ecrã mostra "Mais usadas" (pesquisas populares feitas no arranque).
6. Estados: a carregar (esqueleto), sem resultados (sugere outras palavras), sem internet.

Design: segue o da Ecosystem (`.cartao`, `.campo`, `.segmento`, título dourado). Não traz estilo novo.

## Fora deste plano (pergunta à parte)
- Botão "Instalar" a sério. Pela regra das skills, instala na pasta do pacote e em ~/.claude, depois de uma varredura de segurança. Fica para uma fase 2, se o Gui quiser.

## Riscos
- skills.sh pode mudar a API ou limitar pedidos. Neste caso aparece uma mensagem e o link para o site.
- O conteúdo das skills é de terceiros. É mostrado como texto, nunca executado (Markdown seguro).

## Aceitação
- "marketing" devolve copywriting, seo-audit, marketing-psychology… sem repetidos e em menos de 3 s.
- Abrir um cartão mostra a descrição real.
- "Já tens" aparece nas skills instaladas.
- Nada é escrito no disco além da cache em memória.
- Testes: typecheck + build sem erros, e captura do ecrã para o Gui.
