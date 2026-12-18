import { desafio, limparErro, type AppCred, type Fetcher, type Pkce } from '../publicar/oauth'

/**
 * Google para Agência → Chamadas: só leitura. Drive para exportar as "Notas do Gemini" como texto e Calendar
 * para saber com quem foi cada Meet. Usa a mesma app Google do Publicar (YouTube), noutro login e noutro token.
 */

export const ESCOPOS_CHAMADAS = 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/calendar.readonly openid email'
const DRIVE = 'https://www.googleapis.com/drive/v3'
const CAL = 'https://www.googleapis.com/calendar/v3'
/** Limites: nada cresce sem fim. */
export const MAX_NOTAS = 300
export const MAX_TEXTO = 120_000

export function urlLoginChamadas(app: AppCred, p: Pkce, redirect: string): string {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  u.searchParams.set('client_id', app.clientId)
  u.searchParams.set('redirect_uri', redirect)
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('scope', ESCOPOS_CHAMADAS)
  u.searchParams.set('access_type', 'offline')
  u.searchParams.set('prompt', 'consent select_account')
  u.searchParams.set('state', p.state)
  u.searchParams.set('code_challenge', desafio('youtube', p.verifier))
  u.searchParams.set('code_challenge_method', 'S256')
  return u.toString()
}

export interface NotaDrive {
  docId: string
  nome: string
  criado: string
  pasta: string | null
}

const s = (v: unknown): string => (typeof v === 'string' ? v : '')

async function pedir(f: Fetcher, token: string, url: string): Promise<Record<string, unknown>> {
  const r = await f(url, { headers: { Authorization: `Bearer ${token}` } })
  const d = (await r.json().catch(() => ({}))) as Record<string, unknown>
  if (!r.ok) {
    const e = (d['error'] ?? {}) as Record<string, unknown>
    const m = s(e['message']) || `HTTP ${r.status}`
    if (r.status === 401) throw new Error('A ligação Google das Chamadas expirou: carrega em "Ligar Google" outra vez.')
    if (r.status === 403 && /has not been used|disabled/i.test(m)) throw new Error(`Ativa a API no Google Cloud (mesmo projeto da app do YouTube): ${limparErro(m, token)}`)
    throw new Error(`Google: ${limparErro(m, token)}`)
  }
  return d
}

/** Lista as Notas do Gemini (PT e EN), mais recentes primeiro, com o nome da pasta do Meet. */
export async function listarNotas(f: Fetcher, token: string, max = MAX_NOTAS): Promise<NotaDrive[]> {
  const q = "mimeType='application/vnd.google-apps.document' and trashed=false and (name contains 'Notas do Gemini' or name contains 'Notes by Gemini')"
  const out: NotaDrive[] = []
  const pastas = new Map<string, string | null>()
  let pagina = ''
  for (let i = 0; i < 10 && out.length < max; i++) {
    const u = new URL(`${DRIVE}/files`)
    u.search = new URLSearchParams({ q, orderBy: 'createdTime desc', pageSize: '100', fields: 'nextPageToken,files(id,name,createdTime,parents)', ...(pagina ? { pageToken: pagina } : {}) }).toString()
    const d = await pedir(f, token, u.toString())
    for (const x of (d['files'] as Array<Record<string, unknown>> | undefined) ?? []) {
      const pai = ((x['parents'] as string[] | undefined) ?? [])[0]
      if (pai && !pastas.has(pai)) {
        try {
          const p = await pedir(f, token, `${DRIVE}/files/${encodeURIComponent(pai)}?fields=name`)
          pastas.set(pai, s(p['name']) || null)
        } catch {
          pastas.set(pai, null)
        }
      }
      out.push({ docId: s(x['id']), nome: s(x['name']), criado: s(x['createdTime']), pasta: pai ? (pastas.get(pai) ?? null) : null })
      if (out.length >= max) break
    }
    pagina = s(d['nextPageToken'])
    if (!pagina) break
  }
  return out.filter((n) => /^[A-Za-z0-9_-]{10,200}$/.test(n.docId))
}

export async function exportarTexto(f: Fetcher, token: string, docId: string): Promise<string> {
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(docId)) throw new Error('Documento inválido.')
  const r = await f(`${DRIVE}/files/${docId}/export?mimeType=text/plain`, { headers: { Authorization: `Bearer ${token}` } })
  if (!r.ok) throw new Error(`Google: não consegui ler as notas (HTTP ${r.status}).`)
  return (await r.text()).replace(/^﻿/, '').slice(0, MAX_TEXTO)
}

/** "abc-defg-hij - 2026 12 09 12 49 WET" → "abc-defg-hij". */
export function codigoMeet(...textos: Array<string | null>): string | null {
  for (const t of textos) {
    const m = t?.match(/\b([a-z]{3}-[a-z]{4}-[a-z]{3})\b/)
    if (m) return m[1]!
  }
  return null
}

const FUSOS: Record<string, number> = { WET: 0, GMT: 0, UTC: 0, WEST: 1, BST: 1, CET: 1, CEST: 2, WAT: 1, BRT: -3 }

/** Data de início pelo nome ("… 2026 12 09 12 49 WET …"); se não der, a data de criação do Doc. */
export function inicioDe(nome: string, pasta: string | null, criado: string): string {
  for (const t of [nome, pasta ?? '']) {
    const m = t.match(/(\d{4})[ /.-](\d{2})[ /.-](\d{2})[ ,]+(\d{1,2})[ :h](\d{2})(?:\s+([A-Z]{2,5}))?/)
    if (m) {
      const off = FUSOS[m[6] ?? 'WET'] ?? 0
      const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]! - off, +m[5]!))
      if (!Number.isNaN(d.getTime())) return d.toISOString()
    }
  }
  const c = new Date(criado)
  return Number.isNaN(c.getTime()) ? new Date(0).toISOString() : c.toISOString()
}

/** Título legível: tira o sufixo "– Notas do Gemini" e o "Reunião iniciada a …" genérico. */
export function tituloDe(nome: string): string {
  const t = nome.replace(/\s*[–-]\s*(Notas do Gemini|Notes by Gemini)\s*$/i, '').trim()
  return /^Reunião iniciada a|^Meeting started/i.test(t) ? 'Reunião' : t.slice(0, 200) || 'Reunião'
}

/** Duração, se o Gemini a escrever ("Duração: 41 min", "1 h 05 min"). */
export function duracaoDe(texto: string): number | null {
  const m = texto.slice(0, 3000).match(/(?:Duração|Duration)[^\d]{0,10}(?:(\d{1,2})\s*h(?:oras?)?\s*)?(\d{1,3})\s*min/i)
  if (!m) return null
  const v = (m[1] ? +m[1] * 60 : 0) + +m[2]!
  return v > 0 && v < 600 ? v : null
}

export interface Convidado {
  nome: string | null
  email: string | null
  titulo: string | null
}

/** Evento do Calendar com esse Meet (±4 h do início): o primeiro convidado que não és tu. */
export async function convidadoDoMeet(f: Fetcher, token: string, meet: string, inicio: string): Promise<Convidado | null> {
  const t = new Date(inicio).getTime()
  if (!Number.isFinite(t)) return null
  const u = new URL(`${CAL}/calendars/primary/events`)
  u.search = new URLSearchParams({
    timeMin: new Date(t - 4 * 3600_000).toISOString(),
    timeMax: new Date(t + 4 * 3600_000).toISOString(),
    singleEvents: 'true',
    maxResults: '50',
    fields: 'items(summary,hangoutLink,conferenceData(entryPoints(uri)),attendees(email,displayName,self,resource))',
  }).toString()
  const d = await pedir(f, token, u.toString())
  for (const ev of (d['items'] as Array<Record<string, unknown>> | undefined) ?? []) {
    const links = [s(ev['hangoutLink']), ...(((ev['conferenceData'] as Record<string, unknown> | undefined)?.['entryPoints'] as Array<Record<string, unknown>> | undefined) ?? []).map((e) => s(e['uri']))]
    if (!links.some((l) => l.includes(meet))) continue
    const a = ((ev['attendees'] as Array<Record<string, unknown>> | undefined) ?? []).find((x) => !x['self'] && !x['resource'])
    return { nome: s(a?.['displayName']) || null, email: s(a?.['email']).toLowerCase() || null, titulo: s(ev['summary']) || null }
  }
  return null
}

/** Nome provável num título de evento do Calendly ("Consultoria 30min entre Gui e Ana Silva"). */
export function nomeDoTitulo(titulo: string | null): string | null {
  const m = titulo?.match(/(?:entre|between)\s+.+?\s+(?:e|and)\s+(.+)$/i)
  return m ? m[1]!.trim().slice(0, 120) : null
}

export async function emailDaConta(f: Fetcher, token: string): Promise<string | null> {
  try {
    const d = await pedir(f, token, 'https://openidconnect.googleapis.com/v1/userinfo')
    return s(d['email']) || null
  } catch {
    return null
  }
}
