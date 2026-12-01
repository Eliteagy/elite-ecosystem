import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'

/**
 * Guardados do Instagram / favoritos do TikTok a partir da exportação oficial dos dados
 * (Centro de Contas → Transferir as tuas informações). Sem ligar a conta, sem automação no site.
 */

export interface LinkGuardado {
  url: string
  autor: string
  /** ISO, quando foi guardado. */
  quando: string | null
}

const POST_IG = /^https:\/\/(www\.)?instagram\.com\/(p|reel|reels|tv)\/[\w-]+/i
const POST_TT = /^https:\/\/(www\.|vm\.|m\.)?tiktok(v)?\.com\//i

/** Normaliza: só http(s) de posts; tira parâmetros de rastreio. */
export function limparLink(u: string): string | null {
  try {
    const x = new URL(u.trim())
    if (x.protocol !== 'https:' && x.protocol !== 'http:') return null
    x.protocol = 'https:'
    x.search = ''
    x.hash = ''
    const s = x.toString()
    return POST_IG.test(s) || POST_TT.test(s) ? s : null
  } catch {
    return null
  }
}

const iso = (t: unknown): string | null => {
  const n = typeof t === 'number' ? t : Number(t)
  if (Number.isFinite(n) && n > 1e9) return new Date(n < 1e12 ? n * 1000 : n).toISOString()
  if (typeof t === 'string' && /^\d{4}-\d{2}-\d{2}/.test(t)) return new Date(t.replace(' ', 'T')).toISOString()
  return null
}

/**
 * Lê qualquer JSON das exportações (a estrutura muda de ano para ano): procura em profundidade objetos
 * com um link de post e, à volta, o autor (title / username) e a data (timestamp / Date).
 */
export function linksDeJson(dados: unknown): { links: LinkGuardado[]; fonte: 'instagram' | 'tiktok' | 'desconhecida' } {
  const out = new Map<string, LinkGuardado>()
  let ig = 0
  let tt = 0
  const andar = (o: unknown, autor: string, quando: string | null): void => {
    if (Array.isArray(o)) {
      for (const x of o) andar(x, autor, quando)
      return
    }
    if (!o || typeof o !== 'object') return
    const r = o as Record<string, unknown>
    const a = typeof r['title'] === 'string' && r['title'] ? (r['title'] as string) : typeof r['username'] === 'string' ? (r['username'] as string) : autor
    const q = iso(r['timestamp']) ?? iso(r['Date']) ?? iso(r['date']) ?? quando
    for (const k of ['href', 'Link', 'link', 'url', 'value']) {
      const v = r[k]
      if (typeof v !== 'string') continue
      const u = limparLink(v)
      if (!u) continue
      if (POST_IG.test(u)) ig++
      else tt++
      if (!out.has(u)) out.set(u, { url: u, autor: a, quando: q })
    }
    for (const v of Object.values(r)) if (v && typeof v === 'object') andar(v, a, q)
  }
  andar(dados, '', null)
  return { links: [...out.values()], fonte: ig >= tt ? (ig ? 'instagram' : tt ? 'tiktok' : 'desconhecida') : 'tiktok' }
}

/** Os JSON de uma exportação que podem ter guardados/favoritos. */
const NOMES_UTEIS = /(saved|guardad|favorite|favourite|user_data|liked)/i

function jsonsEm(dir: string, prof = 0): string[] {
  if (prof > 6) return []
  const out: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...jsonsEm(p, prof + 1))
    else if (/\.json$/i.test(e.name) && NOMES_UTEIS.test(e.name) && statSync(p).size < 80_000_000) out.push(p)
  }
  return out
}

/** Abre a exportação (.zip ou .json) e devolve os links. O .zip abre-se com o tar do Windows (bsdtar). */
export async function lerExportacao(ficheiro: string): Promise<{ links: LinkGuardado[]; fonte: 'instagram' | 'tiktok' | 'desconhecida' }> {
  const ext = extname(ficheiro).toLowerCase()
  if (ext === '.json') return linksDeJson(JSON.parse(readFileSync(ficheiro, 'utf8')))
  if (ext !== '.zip') throw new Error('Escolhe o .zip da exportação (ou o ficheiro .json dos guardados).')
  const dir = mkdtempSync(join(tmpdir(), 'elite-guardados-'))
  try {
    await new Promise<void>((ok, falha) => {
      const t = spawn('tar', ['-xf', ficheiro, '-C', dir], { shell: false, windowsHide: true, stdio: 'ignore' })
      t.on('error', falha)
      t.on('close', (c) => (c === 0 ? ok() : falha(new Error('Não consegui abrir o .zip.'))))
    })
    const todos = new Map<string, LinkGuardado>()
    let fonte: 'instagram' | 'tiktok' | 'desconhecida' = 'desconhecida'
    for (const f of jsonsEm(dir)) {
      try {
        const r = linksDeJson(JSON.parse(readFileSync(f, 'utf8')))
        if (r.links.length && fonte === 'desconhecida') fonte = r.fonte
        for (const l of r.links) if (!todos.has(l.url)) todos.set(l.url, l)
      } catch {
        // JSON que não é de guardados: ignora
      }
    }
    return { links: [...todos.values()], fonte }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// ── Ficha rápida com yt-dlp (só metadados, sem descarregar o vídeo) ──────────────────────────────

export interface FichaRapida {
  titulo: string
  autor: string
  descricao: string
  duracaoSeg: number | null
  miniatura: string | null
}

export function fichaDeYtDlp(j: Record<string, unknown>): Omit<FichaRapida, 'miniatura'> & { miniaturaUrl: string | null } {
  const t = (k: string): string => (typeof j[k] === 'string' ? (j[k] as string) : '')
  const desc = t('description')
  const titulo = t('title') && !/^Video by /i.test(t('title')) ? t('title') : desc.split(/\r?\n/).find((l) => l.trim().length > 3)?.trim() ?? ''
  const thumbs = Array.isArray(j['thumbnails']) ? (j['thumbnails'] as Array<{ url?: string; width?: number }>) : []
  const melhor = thumbs.filter((x) => typeof x.url === 'string' && /^https:\/\//.test(x.url)).sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url
  const thumb = t('thumbnail') && /^https:\/\//.test(t('thumbnail')) ? t('thumbnail') : melhor ?? null
  const d = Number(j['duration'])
  return { titulo: titulo.slice(0, 140), autor: t('uploader') || t('channel') || t('uploader_id'), descricao: desc.slice(0, 2000), duracaoSeg: Number.isFinite(d) && d > 0 ? Math.round(d) : null, miniaturaUrl: thumb }
}

export function correrYtDlp(url: string, timeoutMs = 45_000): Promise<Record<string, unknown> | null> {
  return new Promise((ok) => {
    let saida = ''
    const f = spawn(process.env.YTDLP ?? 'yt-dlp', ['--dump-json', '--no-download', '--no-warnings', '--no-playlist', '--socket-timeout', '20', url], { shell: false, windowsHide: true })
    const t = setTimeout(() => f.kill(), timeoutMs)
    f.stdout.on('data', (d: Buffer) => (saida += d.toString('utf8')))
    f.on('error', () => (clearTimeout(t), ok(null)))
    f.on('close', () => {
      clearTimeout(t)
      try {
        ok(JSON.parse(saida.trim().split('\n')[0] ?? '') as Record<string, unknown>)
      } catch {
        ok(null)
      }
    })
  })
}

/** Descarrega a miniatura (só https, só imagem, máx. 5 MB) para a pasta das fichas rápidas. */
export async function guardarMiniatura(url: string, dir: string, nome: string): Promise<string | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    const tipo = r.headers.get('content-type') ?? ''
    if (!r.ok || !/^image\/(jpeg|png|webp)/.test(tipo)) return null
    const buf = Buffer.from(await r.arrayBuffer())
    if (buf.length > 5_000_000) return null
    mkdirSync(dir, { recursive: true })
    const f = join(dir, `${nome}.${tipo.includes('png') ? 'png' : tipo.includes('webp') ? 'webp' : 'jpg'}`)
    writeFileSync(f, buf)
    return f
  } catch {
    return null
  }
}

export const existe = (f: string | null): f is string => !!f && existsSync(f)
