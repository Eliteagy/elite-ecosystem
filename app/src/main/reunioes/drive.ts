import type { Fetcher } from '../publicar/oauth'
import { limparErro } from '../publicar/oauth'
import { codigoMeet, inicioDe } from '../chamadas/google'

/**
 * Ficheiros do Meet no Drive (só leitura): gravação (vídeo), transcrição e Notas do Gemini.
 * O Meet dá nomes diferentes a cada um ("… - Recording", "Reunião iniciada a … – Notas do Gemini"), por isso
 * juntam-se pela hora de início (e pelo código do Meet, quando os dois o têm).
 */

const DRIVE = 'https://www.googleapis.com/drive/v3'
export const MAX_FICHEIROS = 1500
export const MAX_REUNIOES = 500
/** Ficheiros com mais de 20 min de diferença no início não são a mesma reunião. */
const JANELA_MS = 20 * 60_000
export const ID_DRIVE = /^[A-Za-z0-9_-]{10,200}$/

export type TipoFicheiro = 'video' | 'transcricao' | 'notas'

export interface FicheiroMeet {
  id: string
  nome: string
  tipo: TipoFicheiro
  mime: string
  criado: string
  duracaoMs: number | null
}

export interface GrupoMeet {
  chave: string
  inicio: string
  meet: string | null
  titulo: string | null
  duracaoMin: number | null
  video: FicheiroMeet | null
  transcricao: FicheiroMeet | null
  notas: FicheiroMeet | null
}

const s = (v: unknown): string => (typeof v === 'string' ? v : '')
const DOC = 'application/vnd.google-apps.document'

export function tipoDe(nome: string, mime: string): TipoFicheiro | null {
  if (mime.startsWith('video/')) return /Recording|Grava[çc][ãa]o/i.test(nome) ? 'video' : null
  if (mime !== DOC) return null
  if (/Notas do Gemini|Notes by Gemini/i.test(nome)) return 'notas'
  if (/Transcri[çc][ãa]o|Transcript/i.test(nome)) return 'transcricao'
  return null
}

/** Título humano: sem o sufixo do Meet, sem a data e sem o código; null quando é o genérico. */
export function tituloDoNome(nome: string): string | null {
  const t = nome
    .replace(/\s*[–-]\s*(Recording|Grava[çc][ãa]o|Transcri[çc][ãa]o|Transcript|Notas do Gemini|Notes by Gemini)\s*$/i, '')
    .replace(/\s*\(\d{4}[-/ .]\d{2}[-/ .]\d{2}[^)]*\)/g, '')
    .replace(/\s*[–-]\s*\d{4}[-/ .]\d{2}[-/ .]\d{2}[ ,]+\d{1,2}[ :h]\d{2}(\s+[A-Z]{2,5}([+-]\d{1,2})?)?\s*$/i, '')
    .replace(/\b[a-z]{3}-[a-z]{4}-[a-z]{3}\b/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  if (!t || /^Reunião iniciada|^Meeting started/i.test(t) || /^[\s–-]*$/.test(t)) return null
  return t.slice(0, 200)
}

async function pedir(f: Fetcher, token: string, url: string): Promise<Record<string, unknown>> {
  const r = await f(url, { headers: { Authorization: `Bearer ${token}` } })
  const d = (await r.json().catch(() => ({}))) as Record<string, unknown>
  if (!r.ok) {
    const m = s(((d['error'] ?? {}) as Record<string, unknown>)['message']) || `HTTP ${r.status}`
    if (r.status === 401) throw new Error('A ligação Google expirou: em Agência → Chamadas carrega em "Ligar Google" outra vez.')
    if (r.status === 403 && /has not been used|disabled/i.test(m)) throw new Error(`Ativa a Drive API no Google Cloud (mesmo projeto da app do YouTube): ${limparErro(m, token)}`)
    throw new Error(`Google: ${limparErro(m, token)}`)
  }
  return d
}

/** Gravações, transcrições e notas do Meet, mais recentes primeiro. */
export async function listarFicheiros(f: Fetcher, token: string, max = MAX_FICHEIROS): Promise<FicheiroMeet[]> {
  const q = "trashed=false and ((mimeType contains 'video/' and (name contains 'Recording' or name contains 'Gravação')) or (mimeType='application/vnd.google-apps.document' and (name contains 'Transcrição' or name contains 'Transcript' or name contains 'Notas do Gemini' or name contains 'Notes by Gemini')))"
  const out: FicheiroMeet[] = []
  let pagina = ''
  for (let i = 0; i < 20 && out.length < max; i++) {
    const u = new URL(`${DRIVE}/files`)
    u.search = new URLSearchParams({ q, orderBy: 'createdTime desc', pageSize: '200', fields: 'nextPageToken,files(id,name,mimeType,createdTime,videoMediaMetadata(durationMillis))', ...(pagina ? { pageToken: pagina } : {}) }).toString()
    const d = await pedir(f, token, u.toString())
    for (const x of (d['files'] as Array<Record<string, unknown>> | undefined) ?? []) {
      const id = s(x['id'])
      const nome = s(x['name']).slice(0, 300)
      const mime = s(x['mimeType'])
      const tipo = tipoDe(nome, mime)
      if (!tipo || !ID_DRIVE.test(id)) continue
      const dur = Number((x['videoMediaMetadata'] as Record<string, unknown> | undefined)?.['durationMillis'])
      out.push({ id, nome, tipo, mime, criado: s(x['createdTime']), duracaoMs: Number.isFinite(dur) && dur > 0 ? dur : null })
      if (out.length >= max) break
    }
    pagina = s(d['nextPageToken'])
    if (!pagina) break
  }
  return out
}

/** Hora de início pelo nome; se não houver data no nome, a criação do ficheiro. */
function inicioDoFicheiro(x: FicheiroMeet): string {
  return inicioDe(x.nome.replace(/(\d{4})-(\d{2})-(\d{2})/, '$1 $2 $3'), null, x.criado)
}

/** Junta os ficheiros da mesma reunião. A chave é estável entre importações (início ao minuto + código). */
export function agrupar(ficheiros: FicheiroMeet[]): GrupoMeet[] {
  const ord = ficheiros.map((x) => ({ x, t: new Date(inicioDoFicheiro(x)).getTime(), meet: codigoMeet(x.nome) })).sort((a, b) => a.t - b.t)
  const grupos: Array<GrupoMeet & { t: number }> = []
  for (const { x, t, meet } of ord) {
    const g = grupos.find((g) => !g[x.tipo] && Math.abs(g.t - t) <= JANELA_MS && (!g.meet || !meet || g.meet === meet))
    if (g) {
      g[x.tipo] = x
      g.meet ??= meet
      g.titulo ??= tituloDoNome(x.nome)
      continue
    }
    grupos.push({ chave: '', t, inicio: new Date(t).toISOString(), meet, titulo: tituloDoNome(x.nome), duracaoMin: null, video: null, transcricao: null, notas: null, [x.tipo]: x })
  }
  return grupos
    .map(({ t: _t, ...g }) => ({
      ...g,
      chave: `${g.inicio.slice(0, 16)}|${g.meet ?? ''}`,
      duracaoMin: g.video?.duracaoMs ? Math.max(1, Math.round(g.video.duracaoMs / 60_000)) : null,
    }))
    .sort((a, b) => b.inicio.localeCompare(a.inicio))
    .slice(0, MAX_REUNIOES)
}

export async function exportarDoc(f: Fetcher, token: string, id: string, max: number): Promise<string> {
  if (!ID_DRIVE.test(id)) throw new Error('Documento inválido.')
  const r = await f(`${DRIVE}/files/${id}/export?mimeType=text/plain`, { headers: { Authorization: `Bearer ${token}` } })
  if (!r.ok) throw new Error(`Google: não consegui ler a transcrição (HTTP ${r.status}).`)
  return (await r.text()).replace(/^﻿/, '').slice(0, max)
}

const RANGE = /^bytes=\d{0,15}-\d{0,15}$/
const PASSAR = ['content-type', 'content-length', 'content-range', 'accept-ranges']

/**
 * Serve a gravação ao <video> sem a descarregar: pede ao Drive só o pedaço que o leitor quer (Range),
 * com o token no main. O renderer nunca vê o token nem o id do Drive.
 */
export async function servirVideo(f: Fetcher, token: string, id: string, range: string | null): Promise<Response> {
  if (!ID_DRIVE.test(id)) return new Response('not found', { status: 404 })
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (range && RANGE.test(range)) headers['Range'] = range
  const r = await f(`${DRIVE}/files/${id}?alt=media`, { headers })
  if (!r.ok) return new Response('erro', { status: r.status === 416 ? 416 : r.status === 404 ? 404 : 502 })
  const h = new Headers()
  for (const k of PASSAR) {
    const v = r.headers.get(k)
    if (v) h.set(k, v)
  }
  if (!h.has('accept-ranges')) h.set('accept-ranges', 'bytes')
  return new Response(r.body, { status: r.status, headers: h })
}
