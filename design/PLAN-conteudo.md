# Plano — Conteúdo (Elite Ecosystem), 24/11/2026

Pedido do Gui: desenvolver a área Conteúdo. Escolhas: 2 sim, 3 só para nós, 4 sim, 5 sim; 1 (calendário) não.
Ordem aprovada: 3 → 4 → 2 → 5.

## Objetivo
Os guiões saem logo certos para as nossas contas, com hooks que já provaram resultado, a partir de tendências OU de vídeos de referência, e no fim vemos o que funcionou.

## 3. Perfis das nossas contas (memória)
- Novo ecrã **Conteúdo → Perfis**, com 3 perfis: **@goldrajch_**, **Elite Agency**, **Elite Academy**.
- Cada perfil guarda: público, oferta, tom, pilares (com %), regras/proibições, exemplos de falas reais, plataforma e duração habituais.
- Conteúdo inicial (só factos já decididos, o resto fica [PREENCHER]):
  - @goldrajch_: 60-70 % análise de marcas (estilo Thay Dantas, mais leve, à câmara), 30 % aulas, ~10 % lifestyle; marketing digital, sem nicho; factos de marcas marcados [VERIFICAR]; nunca números inventados.
  - Elite Agency: voz "nós", calma, padrão alto, exclusividade 6 parceiros/trimestre; nunca "marketing" (dizer "presença digital"/"angariação"); sem preços nem promessas; Gui = vídeo/produção, Gonçalo = negócio.
  - Elite Academy: plataforma de aprendizagem BR + PT, comunidade Discord "The Elite"; PT-BR quando o público é Brasil.
- Em **Guiões virais**, um seletor "Para quem?" no topo. Escolher um perfil preenche público/oferta/tom/nicho e junta as regras do perfil ao prompt do Gemini. Os campos continuam editáveis.
- Guardado na base local da app (como as chaves e os espaços). Nada sai do PC.

## 4. Banco de hooks
- Novo ecrã **Conteúdo → Hooks**: lista de hooks e estruturas (semente: a biblioteca de hooks que o gerador já usa + frameworks do vault).
- Cada hook tem: texto, tipo/ângulo, perfil(is), e marca **⭐ funcionou** (com nota: views, link do post).
- Botão "guardar hook" em cada variante gerada.
- O gerador recebe primeiro os hooks marcados ⭐ desse perfil como exemplos preferidos.

## 2. Referência → guião
- Em **Guiões virais**, um separador **"A partir de um vídeo"**: colas o link (reel, TikTok, Short) e escolhes o perfil.
- A app usa o sistema `referencias-video` que já existe (download + transcrição + análise plano a plano, na biblioteca Analises). Mostra o progresso (1-3 min).
- Quando a análise acaba: ficha da referência (hook, estrutura, ritmo) ao lado e 3 variantes adaptadas ao perfil, na mesma matriz de guiões de hoje.
- Máximo 3 análises ao mesmo tempo (limite de RAM conhecido).

## 5. Resultados dos posts
- Novo ecrã **Conteúdo → Resultados**: por conta, os últimos posts com views, alcance, guardados, partilhas, seguidores ganhos.
- Ligação: Meta Graph API (Instagram profissional ligado a uma página de Facebook). O Gui não sabe se as contas já estão assim: primeiro passo deste ponto é verificar contigo e, se for preciso, mostrar como mudar (5 min no telemóvel).
- Um post com bons números → botão "marcar o hook como ⭐" (liga ao 4).
- Token guardado cifrado, como as outras chaves.

## Menu Conteúdo (opção D)
Tendências · Guiões virais · Hooks · Perfis · Resultados

## Riscos
- 2: a análise de vídeo é pesada (GPU/RAM); se a app pedir análise com outra a correr, fica em fila.
- 5: depende do acesso Meta; sem ele, o ecrã mostra só o passo de ligar.
- Perfis: os dados das contas ainda têm buracos; não invento — fica [PREENCHER] para o Gui.

## Aceitação
- Escolher "Elite Agency" em Guiões e gerar: nenhuma variante diz "marketing", nenhuma tem preços.
- Hook marcado ⭐ aparece nos exemplos enviados ao Gemini (teste).
- Link de um reel → 3 variantes para @goldrajch_ em < 4 min.
- Resultados mostra os últimos 10 posts de uma conta ligada.
- Typecheck + build sem erros; menu D intacto.

## Próximo passo
Mock (Codex) dos ecrãs Perfis, Hooks e "A partir de um vídeo" → sim do Gui → construir 3, depois 4, 2, 5.
