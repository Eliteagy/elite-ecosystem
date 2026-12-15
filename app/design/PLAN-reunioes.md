# Plano — Agência → Reuniões

## Goal
A full archive of every call held on Google Meet, inside Elite Ecosystem, so nobody has to open the Drive. Each meeting shows:
- the recording;
- the full transcript;
- a summary;
- the CRM contact.

## Decisions (Gui, 15/12)
- Files come from Google Drive: the "Meet Recordings" folder, which holds the recording mp4, the "Transcrição" / "Transcript" doc and the "Notas do Gemini".
- The video plays straight from Drive. Nothing is downloaded.
- New "Reuniões" tab in the Agência area. The existing Chamadas screen stays as it is.

## Data
- Reuse the Google login from Chamadas (same token `cham_google`, scope `drive.readonly`). No new login.
- New SQLite table `reuniao`. Each meeting is grouped by **Meet code + start time**. Columns:
  - `meet`, `inicio`, `titulo`, `duracao_min`
  - `video_id` (Drive id of the mp4, may be null), `video_mime`
  - `transcricao_id`, `transcricao` (text, max 400 KB)
  - `notas_id` (link to `chamada.doc_id`, which reuses the analysis and contact already there)
  - `resumo` (from the Gemini notes or the analysis; if neither exists, Gemini generates it from the transcript)
- Import every 10 min, like Chamadas. It only adds files it has not seen. Limit: 500 meetings.

## Video without downloading
- Main registers an internal protocol `reuniao-video://<id>`. It forwards to `files/<id>?alt=media` with the Bearer token and the `Range` header, so seeking works.
- The token never reaches the renderer.
- The id is validated with the regex. Only ids that exist in the `reuniao` table are accepted, never an arbitrary file.
- CSP: `media-src` allows only `reuniao-video:`.

## Transcript
- Parse the Meet format: a timestamp line `00:12:31`, then `Nome: texto`, giving blocks of time + speaker + text.
- Click a line and the video jumps to that moment. While the video plays, the current line is highlighted.
- Search inside the meeting (highlights words) and **global search** across all meetings (simple `LIKE`, limit 50).

## Screen (mock: design/mock-reunioes.html)
- Top: title "Agência → Reuniões", pill showing the Google account, "Atualizar", global search.
- Left column (320 px): list of meetings grouped by day. Each row shows contact, title, duration, and icons for what it has (video / transcript / notes).
- Centre: player 16:9 with title, date, contact and "Abrir no Drive", then summary cards below it (summary, next step, score). The data comes from the Chamadas analysis when it exists.
- Right column (420 px): full transcript with speakers in colours, search, "Copiar tudo".

## Risks
- Meet only saves a recording or transcript if someone pressed "Gravar" or "Transcrever" during the call. Meetings with notes only show "sem gravação".
- Recordings belonging to someone else (the host was the other person) are not in the Gui's Drive.
- Drive API activation is still pending in Google Cloud (same blocker as Chamadas). The screen shows the error with the link.
- The `drive.readonly` scope is already granted, so the Gui does not need to log in again.

## Acceptance criteria
- `npm run check` green, with new tests:
  - grouping files by meet and time;
  - transcript parser;
  - protocol refusing unknown ids;
  - Range forwarding.
- No token in the renderer and none in logs.
- Chamadas untouched.
- Black background, gold #D3A874.
