# Plano: Elite Ecosystem estilo Apple + Anúncios por campanha (07/12/2026)

Estado: PLANO, à espera de "sim" do Gui.

## Brief
- Objetivo: app mais suave e profissional, estilo macOS; Anúncios organizados.
- Óbvio em 2 s: em que campanha estou e quantos anúncios estão por validar, aprovados e no ar.
- Fixo: todas as funcionalidades e ecrãs; menu opção D (área com nome, menu lateral só da área); exemplos ficam.

## Mocks
- A: `mock-apple-A-campanhas.png` (lista de campanhas).
- B: `mock-apple-B-campanha.png` (dentro de uma campanha).
- Folha: `mocks-apple-AB.jpg`.

## 1. Estilo novo (toda a app)
- Cinzento neutro puro, sem castanho nem dourado no fundo; o dourado só no item ativo e no botão principal.
- Menu lateral translúcido (vidro fosco suave), cantos de 12 px, linhas de 1 px a 8 %.
- Barra de cima unificada: título + pesquisa.
- Letra do sistema (Segoe UI Variable no Windows, SF no Mac), 13 px, peso normal e semibold.
- Botões em cápsula. Transições curtas de 150–200 ms nos hovers e mudanças de ecrã.
- O dourado e o brilho grandes de hoje saem.

## 2. Anúncios por campanha
- Novo primeiro ecrã **Campanhas**: uma linha por campanha (hoje "Nicho A…F" + Tendências), com 3 miniaturas reais empilhadas, nome, cor e contadores por estado. O gasto da semana aparece só se houver dados da Meta.
- Clicar numa campanha abre a grelha só dela, com cartões mais pequenos (4–5 por linha), filtro por estado em cima e pré-visualização à direita com Aprovar e Refazer.
- "Todos os anúncios" continua disponível como filtro.
- No menu, "Anúncios" com as campanhas por baixo passa a **Campanhas**.

## Não muda
- Validar, Criar, Guiões, Templates, Vencedores, Spy, Marca, Custos e todos os outros ecrãs ficam iguais em função; só herdam o estilo.

## Riscos
- Mudar o CSS global afeta todos os ecrãs. Reviso um a um com capturas.
- Os números e os nomes nos mocks são inventados; no build entram só dados reais.

## Aceitação
- Build e mock lado a lado à mesma escala; um estranho diria "app diferente".
- Verificação de cinzento puro (R=G=B) no fundo.
- Typecheck, testes e build verdes; commit.
