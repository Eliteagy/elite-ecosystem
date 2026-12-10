# Storyboard (Engenharia reversa) — PLAN

Status: draft, waiting for the Gui's "sim". No source code changed yet.

## Brief (3 lines)
- Goal: turn any reference video (link) or a set of my own shots into a storyboard on a free canvas, like Figma/FigJam.
- Obvious in 2 seconds: a row of shot cards (real frame + time + what is said + how it was shot), grouped in Hook / Desenvolvimento / CTA.
- Fixed: lives inside Engenharia reversa (added, nothing removed); black app look, gold accent. Open: card density, side panel content.

## Decisions already taken (10/12)
- View: free canvas (pan, zoom, drag cards, arrows, groups).
- "Adaptar para…" button with a choice (Gui, Elite Agency, a client) → generates a second storyboard next to the reference.
- Export: PNG/PDF, send to Guiões, send to Figma (Figma MCP, needs the Gui's Figma account).

## Where
Engenharia reversa → new tab "Storyboard" next to the current report view. Also a "Abrir storyboard" button on every finished video analysis. The current screen, Biblioteca and the report stay as they are (lesson 38).

## Input
1. Link (IG / TikTok / YouTube / ad): reuse the existing video analysis (rea-video): download, shot cuts (`breakdown.json` → shots with start/end), 3 frames per shot (`shots/shot_NNN_first|mid|last.jpg`), transcript with times (`transcricao.json`).
2. My own shots: drag videos or images. Each file = one shot; long videos are cut with the same scene detection. Ordered by file name, then by drag.

## Per shot (card)
- Frame (middle); hover scrubs first / middle / last.
- Nº, start time, duration.
- Spoken line inside that time range (from the transcript).
- On-screen text, shot type (close-up, medium, wide), camera movement, light — Gemini vision on the 3 frames, PT-PT, one short line each.
- Sound: music / SFX / voice.
- Free note (editable).

## Canvas
- Infinite canvas, pan (space/drag), zoom (ctrl+wheel, 25–200%), minimap bottom-right.
- Cards in a row, auto-grouped into frames: Hook (0–3 s) / Desenvolvimento / CTA. Arrows between consecutive shots.
- Drag to reorder, multi-select, delete, merge two shots, add empty shot, sticky notes.
- Left panel: shot list (click = fly to card). Right panel: selected shot details (edit).
- Top bar: source title, total time, nº shots, "Adaptar para…", Exportar ▾ (PNG, PDF, Guiões, Figma).
- Saved per analysis in the app DB (positions, edits, notes). Original reference never overwritten; adaptation is a separate board.

## Adaptar para…
Pick who (Gui / Elite Agency / client from CRM). Gemini writes a new board with the same structure and rhythm: new line per shot, what to film (place, framing, movement), on-screen text, sound. Empty frames show a placeholder sketch box (no AI people in production, lesson 6).

## Tech
- Renderer: React; canvas with plain DOM + CSS transforms (no heavy lib) or `@xyflow/react` if pan/zoom/minimap cost too much by hand. Decide in build; prefer xyflow (MIT, mature).
- Main: new IPC `storyboard:*` (build from analysis, import shots, describe shots with Gemini, save, export).
- Export PNG/PDF: offscreen BrowserWindow + CDP screenshot / printToPDF (same pattern as criativos/exportar.ts).
- Figma: export JSON of the board; Claude pushes it into a FigJam/Figma file via the Figma MCP on request (the app itself has no Figma token).

## Risks
- Gemini free quota: describe shots in one batched call per video; cache results.
- Very long videos (YouTube 20 min = 300+ shots): cap at 120 cards, offer "agrupar planos curtos".
- Figma export depends on the Figma MCP session, not the app.

## Acceptance
- Paste a reel link → board appears with all shots, frames, lines and times, grouped Hook/Meio/CTA.
- Drop 6 clips → board with 6 cards in that order.
- Pan/zoom smooth at 60 fps with 80 cards.
- "Adaptar para Elite Agency" → second board beside the first.
- PNG and PDF export open correctly; "Para Guiões" opens Guiões with the text filled.
- Background pure black (lesson 37); nothing removed from Engenharia reversa (lesson 38).
