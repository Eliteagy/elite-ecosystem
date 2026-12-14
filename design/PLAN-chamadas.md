# Plan: Agência → Chamadas (Gemini notes + AI analysis)

Status: waiting for the Gui's "sim". Decisions from 14/12: notes plus AI analysis; the lead is found automatically through the Calendar; a new "Chamadas" tab.

## Goal
Every recorded Meet call shows up in Elite Ecosystem → Agência → Chamadas. Each call shows:
- the Gemini notes;
- an AI analysis (objections, buying signals, score, next step);
- the CRM lead it belongs to.
The call is also saved to that lead's history in the CRM.

## What exists today (checked 14/12)
- **Drive:** `O meu disco\Google Meet\<meet code> - <date>\…Notas do Gemini.gdoc`, 63 notes, no video. The `.gdoc` files are only links, so the text has to come from the Google API.
- **Ecosystem:** Google login for YouTube (`publicar/oauth.ts`, loopback 53690) and a Gemini helper (`elite/gemini.ts`).
- **CRM:** a calls table plus `POST /api/chamadas` with the Bearer token `CALL_SERVICE_TOKEN` (copiloto), and a "Chamadas" history in the lead.

## Steps
1. **Google login for "Chamadas".** Separate from YouTube and stored in the vault. Read-only scopes: `drive.readonly` (to export Docs as text) and `calendar.readonly`. The Google app is in testing, so a restricted scope works with no review.
2. **Import** (`src/main/chamadas/`):
   - list Docs named "Notas do Gemini" in the `Google Meet` folder;
   - export each Doc as text, with limits on size and number of Docs;
   - pull out the Meet code and the date from the folder name;
   - check for new ones every 10 minutes and from the "Atualizar" button.
3. **Lead from the Calendar.** Find the event with that Meet code (`hangoutLink`/`conferenceData`) and take the guest's email and name from it. Search the CRM by email first, then by name. If nothing is found, the call shows as "sem lead", with a field to pick one.
4. **AI analysis** (Gemini flash, JSON with a schema):
   - summary;
   - objections;
   - buying signals;
   - score from 0 to 10;
   - agreed next step and date;
   - suggested message.
   Rules: never "marketing", no invented scarcity (same rules as the copiloto). It runs once per call, and the result is cached.
5. **Local DB.** Migration v25 `chamada` table: meet code, date, notes, analysis JSON, lead id, sent-to-CRM flag. Back up the DB first.
6. **To the CRM.** POST `/api/chamadas` with the token, sent once per call. This is a write to the CRM DB, so the Gui says yes the first time.
7. **Screen.**
   - Agência → Chamadas: list on the left (date, lead, score, status), the open call on the right (analysis on top, Gemini notes below, an "Abrir no CRM" button).
   - Filters: by lead and "sem lead".
   - Mock first (processo-design), the Gui's yes, then build.
8. **Tests and docs.** Tests for: code and date parsing, the Calendar match, the analysis with a fake Gemini, import limits, and no duplicate sends to the CRM. ROADMAP/SURFACES are updated in the same commit.

## Risks
- `drive.readonly` gives access to the whole Drive. The code only reads Docs named "Notas do Gemini" / "Notes by Gemini" (and their folder names).
- Calls made outside Calendly or Calendar have no lead: the Gui picks one by hand.
- Old notes (Jun–Sep 2026) are in `Meet Recordings`. The first import covers all 63 plus those 5.
- Gemini costs: about 68 calls × 1 request on flash, which is cheap.
- Client names live only in the local DB and the CRM, never in the repo (the repo is public).

## Acceptance criteria
- After the Google login, the 63 notes appear in Chamadas, sorted by date.
- At least the Calendly calls (e.g. a Calendly call from 09/12) are linked to the right lead.
- Each call has its analysis, and a new call shows up within 10 minutes with no clicks.
- `npm run check` passes. Commit and push to `elite`.
