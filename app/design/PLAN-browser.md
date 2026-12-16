# Plan: Browser screen (Obscura) in the Elite Ecosystem

Date: 16/12/2026. Status: plan. Waiting for the Gui's "sim". No code yet.

## Goal
Give Obscura its own screen so the Gui can see and use it. Today it only runs hidden inside Pesquisa, Cérebro and Copiloto.

## What Obscura can and cannot do (tested 16/12)
- It runs JavaScript and returns the page as text, markdown, HTML or links (`obscura fetch --dump markdown|text|html|links`).
- It has no paint engine, so it cannot take screenshots. The page is shown as a reader view, not pixel for pixel.
- It blocks private IPs by default (SSRF protection). This stays on.

## Where it goes
- New screen "Browser" in the IAs area, next to Cérebro.
- Icon: Globe.

## The screen
1. Address bar with back, forward and reload. Enter opens the page.
2. Three views of the same page:
   - **Leitura** (default): clean markdown with title, headings, images and links.
   - **Links**: the list of links. Clicking one opens it in the Browser.
   - **Código**: the rendered HTML (read only, monospace).
3. A history of the last 20 pages, stored locally.
4. "Perguntar à IA": a question about the open page goes to Claude with the page markdown as context (same path as Pesquisa).
5. Buttons: "Guardar no vault" (markdown into Obecidian, like Pesquisa) and "Abrir no Brave".
6. Status chip: "Obscura v0.2.9 ligado" or "Obscura em falta".

## Technical
- Main process: `src/main/browser/servico.ts` runs `obscura fetch <url> --dump markdown|links|html --stealth` with `envMinimo()`, a 45 s timeout and a 5 MB output cap.
- Only http and https URLs are allowed. Arguments are passed as an array (no shell).
- IPC: `browser:abrir(url, modo)` and `browser:pronto()`.
- Renderer: `Browser.tsx` + `browser.css`. The markdown is rendered with the existing renderer and no raw HTML. The Código view is text only, so no injected HTML or JS ever runs inside the app.
- Tests: URL validation, the timeout, the output cap and the parsing of `Page loaded:`.

## Design process
Pinterest references (browser and reader views), a numbered sheet, then a mock in the Ecosystem's look. The Gui picks one before any code.

## Acceptance
- "Browser" is in the menu, opens example.com and a page with heavy JavaScript (for example an Instagram profile) in Leitura.
- Links open inside the Browser. Back and forward work.
- "Perguntar à IA" answers about the open page.
- The tests pass (`npx vitest run`). The build runs and the app restarts with the new screen.

## Risks
- Sites with strong anti-bot protection can return little text. `--stealth` helps but is no guarantee.
- No visual screenshot (Obscura limit). If the Gui wants the real look of the page, that is a separate piece: an embedded Chromium window.
