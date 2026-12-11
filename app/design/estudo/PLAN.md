# Estudo: plan

## Goal
Add a new screen, "Estudo", to Elite Ecosystem under **Engenharia reversa**. It studies all 120 videos already in the reverse library, finds patterns across them, and turns them into three things:
- lessons the Gui can learn from;
- rules the app's AI uses on its own;
- one study sheet per video.

## Gui's decisions (11/12)
- **Sources:** the 120 videos of Engenharia reversa. Only 6 have a report today. The other 114 go into a background queue.
- **Outputs:** all four.
  1. Patterns by category.
  2. Lessons to learn.
  3. Rules for the AI.
  4. A sheet per video.
- **Engine:** Gemini watches each video. Claude cross-checks the results and writes the patterns.

## Screen (menu: Engenharia reversa > Estudo)
Header: the title "Estudo", the subtitle "O que os vídeos que guardaste têm em comum", and a progress bar showing "Estudados 6/120", ETA and a Pausar button.

There are four tabs.

1. **Padrões** (default tab).
   - Category chips: Ganchos, Estrutura, Ritmo e cortes, Legendas, Som e música, Visual e cor, CTA.
   - Each card has a pattern name, one line of "como fazer", a frequency (for example "em 34 de 120"), and 3 to 4 real thumbnails. Clicking a thumbnail opens that video's sheet at the exact second.
   - Filters: niche or account, and format (reel or long).
2. **Lições**.
   - Short cards with what to do, why, and the video that proves it.
   - A "Testar-me" mode with quick questions (quiz) and a progress count of lessons learned.
3. **Regras para a IA**.
   - A list of active rules, one switch per rule.
   - Rules marked as active go into the prompts of Guiões, Storyboard and Criativos (hooks).
   - Each rule shows how many videos support it.
4. **Vídeos**.
   - A grid of the 120 videos with their state: estudado, na fila, erro.
   - Opening one shows its sheet:
     - hook (0 to 3 s), structure by blocks, cuts per minute, caption style, music and SFX, CTA, and why it works;
     - the timestamped frames;
     - the button "Ver relatório completo", which opens the existing reverse report.

## Engine
1. **Queue (main process):** the `estudo/servico.ts` module, with one video at a time and a pause option. It reuses each analysis's `pasta_video`, which contains `video.mp4`, `shots/` and `stems/`.
2. **Per video (Gemini):**
   - Input: 24 frames, the audio transcription and the metadata.
   - Output: a fixed JSON schema with hook, blocks, cuts/min, captions, sound, CTA, category tags and lessons. It uses the existing `gerarGemini`, with the model chain `gemini-3-flash-preview` then 2.5-flash.
   - The result is saved in the new table `estudo_video`.
3. **Synthesis (Claude CLI):**
   - It runs after every 10 new studies, or when the Gui presses "Atualizar padrões".
   - It reads all the per-video JSON and writes the patterns, lessons and rules into the new tables `estudo_padrao`, `estudo_licao` and `estudo_regra`, with links to the source videos.
4. **Rules into the AI:** the Guiões, Storyboard and Criativos prompts get a "Padrões aprendidos" block made of the active rules, at most about 1,500 characters.
5. **New videos:** a new analysis in Engenharia reversa joins the queue automatically.

## Data (migration 23)
- `estudo_video`: id, analise_id, estado, json, erro, criado_em.
- `estudo_padrao`: id, categoria, titulo, como, frequencia, videos (JSON of analise_id + second).
- `estudo_licao`: id, titulo, porque, analise_id, segundo, aprendida.
- `estudo_regra`: id, texto, alvo (guioes, storyboard or criativos), ativa, suporte.

## Risks
- **Gemini quota (429) on 114 videos.** The queue waits and retries, and falls back to the next model. Estimated cost is low on the flash model, about 1 to 2 cents per video.
- **Videos without `video.mp4`** (deleted folder) are marked as an error with the reason and skipped.
- **Claude cost of the synthesis:** a single call per batch, never one per video.
- **Real data only:** no frequencies or examples are invented. Everything points to real videos.

## Acceptance
- The screen exists under Engenharia reversa. Every old screen in that area still works (lesson 38).
- The queue studies the 114 in the background. The progress bar updates, and closing the app resumes later.
- Padrões, Lições, Regras and Vídeos show real data with clickable sources.
- An active rule appears in the Guiões prompt. This is verified with a test.
- The background is black, `#000` (lesson 37). Tests pass and there is a commit.
