# Plan: real Browser inside the Elite Ecosystem

Date: 16/12/2026. Status: plan approved by the Gui ("SIM", 16/12). Next: Pinterest references and a mock, then code.

## Goal
A real browser inside the Ecosystem: pages look exactly as they do in Brave (videos, Instagram, Meta Ad Library), with an AI panel beside the page.

## Why not Obscura for this
Obscura has no paint engine and cannot draw a page (tested 16/12: it returns text, HTML and links only). The visible browser is Electron's own Chromium. Obscura keeps its job: the AI uses it in the background when it searches on its own.

## Where it goes
A new screen "Browser" in the IAs area, next to Cérebro. Icon: Globe.

## The screen
1. Tabs, address bar, back, forward, reload, and a home page with recent sites.
2. The page shows in a `<webview>` with its own persistent partition (`persist:browser`). Logins (Instagram, Meta) stay there and never reach the rest of the app.
3. A side panel "Perguntar sobre esta página": the page's text (read from the webview) goes to Claude with the question. Answers in PT-PT, with links.
4. Buttons: "Guardar no vault" (the page as markdown into Obecidian) and "Abrir no Brave".
5. Pages that Pesquisa and Cérebro read with Obscura get an "Abrir no Browser" link.

## Security
- The webview has no preload, `nodeIntegration` off, `contextIsolation` on, `sandbox` on, and no `window.api`.
- Only http and https. `will-attach-webview` in main forces these settings for the `persist:browser` partition, whatever the renderer asks.
- Pop-ups open as a new tab in the Browser, never as a new Electron window.
- Permissions (camera, microphone, notifications, geolocation) are denied by default. Downloads go to Downloads.
- The page text sent to the AI is capped (about 60 000 characters) and treated as untrusted data in the prompt.

## Technical
- Main: `src/main/browser/` (partition and permission rules, history in SQLite with a limit of 200, IPC `browser:*`).
- Renderer: `Browser.tsx`, `BrowserAbas.tsx`, `browser.css`.
- Docs: ARCHITECTURE (webviews table), UI (menu), ROADMAP.
- Tests: URL validation, the webview rules (http and https only, no preload), the history limit and the text cap.

## Acceptance
- "Browser" is in the menu. Instagram, YouTube (video plays) and the Meta Ad Library open and look like they do in Brave.
- A login made in the Browser is still there after a restart. The rest of the app does not see it.
- "Perguntar sobre esta página" answers about the open page.
- `npm run check` passes. The app is rebuilt and restarted.

## Risks
- Google sign-in sometimes blocks embedded browsers. If so, "Abrir no Brave" covers it.
- Heavy pages use memory. Hidden tabs get a limit and are suspended.
