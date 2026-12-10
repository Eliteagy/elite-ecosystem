# Plan: "IA" area in the Elite Ecosystem (10/12/2026)

## Goal
One app. The Agent Floor's AI tools move into the Elite Ecosystem as a new main-menu area, "IA".
The Agent Floor server keeps running in the background (Claude Code hooks, WhatsApp auto-replies,
10h round, n8n launcher); its 3D building becomes an optional screen.

Obvious in 2 seconds: "IA" sits in the main menu next to Conteúdo, Agência and Anúncios. Clicking it
shows the AI tools in the side menu, and the first one (Comando) opens with no extra steps.

## Area and screens (side menu of "IA")
| Screen | Source today | Phase 1 (works at once) | Phase 2 (native React) |
|---|---|---|---|
| Comando | Agent Floor `src/ui/command.ts` | Agent Floor page in panel-only mode `?so=comando` | React screen calling the same `/api` of 4317 |
| 4 IAs | `command.openThree()` | `?so=tres` | React, 4 columns |
| Guia | `src/ui/guide.ts` | `?so=guia` | React list |
| Fluxo IA | `src/ui/flow.ts` (node view) | `?so=fluxo` | stays embedded (canvas) |
| WhatsApp Pro | WA-AKG dashboard, own window | inside the Ecosystem (own session `persist:waakg`) | same |
| Automações | n8n editor 127.0.0.1:5678, own window | inside the Ecosystem | same |
| Prédio 3D | Agent Floor page | the full Agent Floor page (current "Agentes" screen) | same |

## Steps
1. Agent Floor: a `?so=<tool>` mode that skips the 3D world (no WebGL, no menu) and shows one panel full-size. Small change in `src/main.ts`; the tools already work as panels.
2. Agent Floor desktop: when the Ecosystem is open, the Agent Floor window no longer pops up on each Claude session; the server keeps running from the tray. Hook auto-launch only starts the server.
3. Ecosystem: new area `ia` in `AREAS` (App.tsx), 7 screens, icons, i18n keys. One `PainelIA` component: checks 4317 is up (reuses `useServico`), shows the page, offline card with "Ligar" when the server is off.
4. WhatsApp Pro and Automações open inside the Ecosystem window (status from `/waakg/status` and `/n8n/status`), sandboxed, only their loopback URLs allowed.
5. Phase 2 (later, one screen per commit): rewrite Comando, 4 IAs and Guia in React with the Ecosystem design.

## Decisions to confirm
- "Agentes" in Agência: keep it there as well (lesson 38: never remove a screen people use) or move it to IA as "Prédio 3D".
- The Agent Floor window: stops opening by itself (recommended) or keeps opening.

## Design
Same as the rest of the Ecosystem: pure black background (#000), cards #111, existing side menu and
header. No new visual language. Panel-only Agent Floor pages get the black theme to match.

## Risks
- WhatsApp auto-replies and the 10h round must not stop: the server is untouched, only windows change.
- n8n and WA-AKG may refuse to load in a frame (X-Frame-Options): then use an Electron WebContentsView placed over the panel (the Agent Floor already does this for the Ecosystem screens).
- WebGL cost: the 3D world only loads on the "Prédio 3D" screen.

## Acceptance
- "IA" in the main menu with the 7 screens; each one opens and works (send an order in Comando, the 4 answers in 4 IAs, WA-AKG logged in, n8n editor loads).
- WhatsApp auto-reply still answers a CRM lead during and after the change.
- No WebGL on IA screens other than Prédio 3D (check with the GPU process).
- Background pixel (0,0,0). No console errors. Commits in both repos.
