# Engenharia reversa v2 (01/12/2026)

The Gui approved: saved posts imported from the export (no account connection), plus items 2, 3, 4 and 5. He will paste the links of his own videos by hand.

## 1. Saved posts from an export
- A "Importar guardados" button takes an Instagram export (.zip or `saved_posts.json`) or a TikTok export (`user_data.json`).
- Each link goes into the Biblioteca as a **quick card**. yt-dlp `--dump-json` fills it in the background: title, description, author, duration and thumbnail. Nothing is downloaded and Claude is not used.
- The "Analisar agora" button on a card runs the full pipeline (download, rea-video, Claude report).

## 2. A brand's ads (type `anuncios`)
- Input is a brand name, a Facebook page URL or a Meta Ad Library URL.
- Claude with Obscura goes through the Ad Library and reports on:
  - the active ads: hook, offer, format, CTA, start date and number of variants;
  - the landing pages;
  - the patterns across the ads;
  - what we should copy.

## 3. Funnel (type `funil`)
- Input is the URL of an ad or a landing page.
- Claude with Obscura follows the path step by step (landing → CTA → form → thank-you, WhatsApp or Calendly). It never fills in or sends anything.
- The report covers: the steps, the friction at each step, the tracking, the offer and what to copy.

## 4. Watch sites
- New `vigia` table with: url, interval (7 days by default), snapshot and hash.
- Once an hour the app checks the sites that are due: `obscura fetch --dump markdown` reads the page with no Claude, then the text is compared with the last snapshot.
- When the text changed:
  - a short summary of the changes is written (Claude, no tools);
  - a "Mudanças em X" item goes into the Biblioteca;
  - a Windows notification is shown.
- In Analisar, a "Vigiar sites" section has add, check now and remove.

## 5. Compare
- In the Biblioteca, a "Comparar" mode lets him pick 2 items.
- Claude, with no tools, compares the two reports, or their spec sheets if there is no report yet.
- The result is saved as an item of type `comparacao`.

## Data
- Migration 17 rebuilds `reverse_analise`, because SQLite cannot change a CHECK constraint in place:
  - new types allowed: `anuncios`, `funil`, `comparacao`;
  - new columns: `miniatura`, `duracao_seg`, `descricao`;
  - new origins: `guardado` and `vigia`.
- The same migration creates the `vigia` table.

## UI
- Same Cristal design.
- Type choice: Vídeo · Site · App · Anúncios · Funil.
- "Importar guardados" and "Vigiar sites" sit in Analisar.
- The Comparar mode sits in the Biblioteca.
