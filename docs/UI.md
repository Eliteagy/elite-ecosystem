# Interface

- Referência de design: Apple HIG. Antes de mexer no aspeto: referências do Pinterest, plano, mock, "sim" do Gui
  (skills `processo-design` e `site-pro`).
- Textos em PT-PT, curtos, a dizer o que fazer. Cada ecrã novo ganha `nav.<id>` em `i18n-dic.ts` (pt e en).
- Ícones: `lucide-react`. Sem emoji como ícone.
- Classes partilhadas: `btn`/`btn pri`, `card`, `empty`, `seg` (botões segmentados), `mut`, `err`, `ok`, `pad`, `spin`.
- Estados obrigatórios em cada ecrã: a carregar, vazio, erro (com o que fazer) e pronto.
- Funções planeadas mas por fazer aparecem esbatidas, com a nota "Em breve", e são trocadas pela real
  quando existirem. Nunca botões que não fazem nada sem o dizer.
- Remover uma secção ou ecrã só com "sim" explícito do Gui.
