# Cérebro 3D: "Constelação" (mock E), plan of 12/12/2026

The Gui picked **mock E** (`design/pinterest-cerebro/mocks/E-constelacao.png`).
His Pinterest references are 18, 29, 34, 22, 1 and 3 (`design/pinterest-cerebro/escolha-12.jpg`). He wants the same look in the Elite.

## Goal
In 2 seconds it must be obvious that this is the AI's brain and that every point of light is something it knows how to do. You can see what it is thinking about right now.

## Ecosystem (IAs > Cérebro, "Cérebro 3D" view)
- **Left panel, 260 px.**
  - Title "Cérebro".
  - Counter tiles: neurónios, skills, agentes, MCP, regras.
  - The lobes list with real counts and coloured dots.
  - A "Memórias" button that opens the instincts.
  - A WhatsApp card showing the state and "Hoje: X de Y mensagens".
- **Centre stage.** A brain made of particles, built from the real cortex mesh (`cerebro3d/humano.js`):
  - about 40 000 fine points on the surface give the shape;
  - each skill, agent, MCP or rule is a larger glowing point in the colour of its lobe (orange, amber and cream tones);
  - thin synapses and impulses of light;
  - bloom (UnrealBloomPass) for the sparks of refs 18 and 22;
  - a faint starfield of dust in the background.
- **Hover.** Hovering a point shows a tooltip "nome · Tipo · Lobo", with a thin line to the point (ref 1). A click opens the detail card.
- **Thinking.** While the Cérebro is thinking, the impulses speed up and the points of the lobe being used light up.
- **Floating input bar at the bottom**, "Pergunta ao Cérebro…" (refs 29 and 34).
  - The last answer appears as a floating card above the bar.
  - "Abrir conversa" opens the full conversation in a drawer on the right.
- **Kept from today's build:** the search, the 3 forms (Humano, Holograma, Neurónios), dragging and zooming. Constelação becomes the default form.

## Elite (Memória section of the panel, 520 px)
A compact version of the same design. See the mock `design/pinterest-cerebro/mocks/G-elite-constelacao.png`.

## Data
Real data only. That means the Elite inventory (`memoria/cerebro.json`) plus the instincts. Nothing invented. The lobe counts in the mock are illustrative.

## Risks
- 40 000 points plus bloom on the Gui's PC: keep pixel ratio ≤ 1.5 and pause when the screen is hidden.
- Bloom washes out the text: render the canvas only, with the panels in DOM on top.

## Acceptance
- At 1440 px, the build sits side by side with mock E at the same quality: compare.py brightness within 70–90 % per region.
- The background is pure black.
- No console errors.
- `npm run check` passes.
- Commit and push to `elite`.
- The Gui sees the side by side before I say it is done.
