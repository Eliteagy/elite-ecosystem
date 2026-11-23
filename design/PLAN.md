# Elite Ecosystem: navegação em dois níveis + densidade compacta

Data: 23/11/2026. Estado: PLANO, à espera de "sim" do Gui.

## Brief (confirmado pelo Gui: "é mais ou menos isso")
- Objetivo: a app parecer mais profissional e caber mais no ecrã.
- O que tem de ficar óbvio em 2 segundos: em que área estou (barra de ícones) e que menus essa área tem (menu ao lado).
- Fixo: mesmas funcionalidades e ecrãs, nada removido; tema escuro, acento dourado/lima atual.
- Em aberto: densidade exata, que se ajusta ao mock.

## Desenho
1. **Rail à esquerda (56 px), só com ícones** e tooltip, um por área:
   - Conteúdo
   - Agência
   - Anúncios
   - Conta

   Em baixo ficam o Copiloto (Ctrl K) e as Definições. No topo, o logótipo golfista.
2. **Menu ao lado (≈200 px)** com o nome da área no topo, o seletor de espaço e os submenus. Em Anúncios fica assim:
   - **Trabalho:** Validar (n), Anúncios (n) + campanhas (Nicho A…), Desempenho, Criar, Guiões
   - **Biblioteca:** Templates, Vencedores, Spy, Marca e aprendizagem, Custos

   Nas outras áreas:
   - Conteúdo: Tendências, Guiões virais
   - Agência: CRM, Agent Floor
   - Conta: Ligações, Definições, Idioma PT/EN
3. **Encolher:** a seta atual passa a esconder o menu ao lado e fica só o rail. A escolha é lembrada, como hoje.
4. **Densidade compacta**, cerca de 10–15 % mais pequena:
   - corpo 13 px (hoje 14);
   - itens de menu 12.5 px com 28 px de altura;
   - botões 12.5 px com padding de 6×11;
   - topo de 44 px;
   - filtros em chips de 26 px;
   - grelha de anúncios com cartões mínimos de ~170 px, ou seja 7–8 por linha a 1440 px (hoje são 6).

## Referências
- O padrão é o mesmo do Meta Business Suite / Ads Manager, do Linear e do Slack: rail de ícones + painel contextual.
- Não tirei capturas a esses sites: estão atrás de login. O mock parte da captura real da app (`design/ref-atual.png`).

## Riscos
- As teclas de atalho e o `ir(tela)` têm de continuar a funcionar. Ao navegar para uma tela, a área do rail muda sozinha.
- As iframes do CRM e do Agent Floor ganham largura, o que é positivo.
- i18n: os nomes das áreas vão para PT e EN (dicionário `i18n-dic.ts`).
- Copiloto: o painel da direita mantém-se.

## Critérios de aceitação
- Lado a lado com o mock aprovado: o layout e as proporções leem-se como o mock (lição 28).
- A 1440 px, a grelha de Anúncios mostra ≥ 7 cartões por linha.
- Todos os ecrãs abrem a partir do novo menu, e o modo encolhido funciona.
- `npm test` e o typecheck verdes, sem erros na consola, com commit no branch `elite-ecosystem`.
