import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it } from 'vitest'
import { SCHEMA, cifrar, cron, decifrar, http, urlVideo, type D1Like, type D1Stmt, type Env, type R2Like } from '../agendador/src/nucleo'

// D1 falso sobre better-sqlite3
function d1(db: Database.Database): D1Like {
  const stmt = (sql: string, args: unknown[] = []): D1Stmt => ({
    bind: (...v) => stmt(sql, v),
    run: async () => ({ meta: { changes: db.prepare(sql).run(...(args as never[])).changes } }),
    first: async <T,>() => (db.prepare(sql).get(...(args as never[])) as T) ?? null,
    all: async <T,>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
  })
  return { prepare: (sql) => stmt(sql) }
}
function r2(): R2Like & { m: Map<string, Uint8Array> } {
  const m = new Map<string, Uint8Array>()
  const corpo = (b: Uint8Array): ReadableStream => new Response(new Uint8Array(b)).body!
  return {
    m,
    put: async (k, v) => {
      m.set(k, v instanceof Uint8Array ? v : new Uint8Array(await new Response(v as BodyInit).arrayBuffer()))
    },
    get: async (k, o) => {
      const b = m.get(k)
      if (!b) return null
      const p = o?.range ? b.slice(o.range.offset, o.range.offset + o.range.length) : b
      return { body: corpo(p), size: p.length }
    },
    head: async (k) => (m.has(k) ? { size: m.get(k)!.length } : null),
    delete: async (k) => void m.delete(k),
  }
}

const AGORA = Date.parse('2026-12-10T09:00:00Z')
let env: Env & { VIDEOS: ReturnType<typeof r2> }
let db: Database.Database
const auth = { Authorization: 'Bearer s3gredo-teste' }
const pedido = (path: string, init: RequestInit = {}): Request => new Request(`https://ag.test${path}`, init)
const j = (v: unknown, status = 200, h: Record<string, string> = {}): Response => new Response(JSON.stringify(v), { status, headers: h })

beforeEach(() => {
  db = new Database(':memory:')
  db.exec(SCHEMA)
  env = { DB: d1(db), VIDEOS: r2(), SEGREDO: 's3gredo-teste', CHAVE_TOKENS: Buffer.alloc(32, 7).toString('base64'), URL_PUBLICO: 'https://ag.test' }
})

async function agendar(rede: 'instagram' | 'linkedin', quando = AGORA): Promise<void> {
  const v = new Uint8Array(10_000).fill(1)
  expect((await http(env, pedido('/video/video-0001', { method: 'PUT', headers: { ...auth, 'content-length': String(v.length) }, body: v }), AGORA)).status).toBe(200)
  const r = await http(env, pedido('/tarefas', { method: 'POST', headers: auth, body: JSON.stringify({ videoId: 'video-0001', quando: new Date(quando).toISOString(), tarefas: [{ id: `tar-${rede}-01`, rede, texto: { titulo: 'T', texto: 'Olá #vendas' }, opcoes: {}, conta: { token: 'TOKEN-SECRETO', alvo: rede === 'linkedin' ? 'urn:li:person:1' : '178' } }] }) }), AGORA)
  expect(r.status).toBe(200)
}

describe('agendador na nuvem', () => {
  it('recusa pedidos sem o segredo', async () => {
    expect((await http(env, pedido('/saude'), AGORA)).status).toBe(401)
    expect((await http(env, pedido('/saude', { headers: { Authorization: 'Bearer errado' } }), AGORA)).status).toBe(401)
    expect((await http(env, pedido('/saude', { headers: auth }), AGORA)).status).toBe(200)
  })

  it('cifra o token em repouso', async () => {
    await agendar('instagram')
    const row = db.prepare('SELECT conta_cifrada FROM tarefa').get() as { conta_cifrada: string }
    expect(row.conta_cifrada).not.toContain('TOKEN-SECRETO')
    expect(JSON.parse(await decifrar(env, row.conta_cifrada)).token).toBe('TOKEN-SECRETO')
    expect(await decifrar(env, await cifrar(env, 'x'))).toBe('x')
  })

  it('URL do vídeo: assinatura válida serve, adulterada ou expirada dá 403', async () => {
    await agendar('instagram')
    const u = await urlVideo(env, 'video-0001', AGORA)
    expect((await http(env, new Request(u), AGORA)).status).toBe(200)
    expect((await http(env, new Request(u.replace(/sig=./, 'sig=X')), AGORA)).status).toBe(403)
    expect((await http(env, new Request(u), AGORA + 3 * 3600_000)).status).toBe(403)
  })

  it('não mexe em tarefas antes da hora', async () => {
    await agendar('instagram', AGORA + 3600_000)
    expect(await cron(env, async () => j({}), AGORA)).toBe(0)
  })

  it('Instagram: cria, espera FINISHED, publica e apaga o vídeo', async () => {
    await agendar('instagram')
    let estado = 'IN_PROGRESS'
    const f = async (url: string, init?: RequestInit): Promise<Response> => {
      if (url.endsWith('/178/media')) {
        expect(String(init?.body)).toContain('video_url=https%3A%2F%2Fag.test%2Fv%2Fvideo-0001')
        return j({ id: 'C1' })
      }
      if (url.includes('/C1?')) return j({ status_code: estado })
      if (url.endsWith('/media_publish')) return j({ id: 'M1' })
      if (url.includes('/M1?')) return j({ permalink: 'https://www.instagram.com/reel/abc/' })
      throw new Error(url)
    }
    await cron(env, f, AGORA) // cria
    await cron(env, f, AGORA + 60_000) // ainda a processar
    estado = 'FINISHED'
    await cron(env, f, AGORA + 120_000) // pronto
    await cron(env, f, AGORA + 180_000) // publica
    const t = db.prepare('SELECT estado, link, conta_cifrada FROM tarefa').get() as Record<string, string>
    expect(t.estado).toBe('publicado')
    expect(t.link).toBe('https://www.instagram.com/reel/abc/')
    expect(t.conta_cifrada).toBe('')
    expect(env.VIDEOS.m.size).toBe(0)
  })

  it('LinkedIn: envia as partes do R2, fecha, espera AVAILABLE e publica', async () => {
    await agendar('linkedin')
    const recebidos: number[] = []
    let st = 'PROCESSING'
    const f = async (url: string, init?: RequestInit): Promise<Response> => {
      if (url.includes('initializeUpload')) return j({ value: { video: 'urn:li:video:9', uploadToken: 'u', uploadInstructions: [{ uploadUrl: 'https://up/1', firstByte: 0, lastByte: 5999 }, { uploadUrl: 'https://up/2', firstByte: 6000, lastByte: 9999 }] } })
      if (url.startsWith('https://up/')) {
        recebidos.push((await new Response(init!.body).arrayBuffer()).byteLength)
        return new Response('', { status: 200, headers: { etag: `e${recebidos.length}` } })
      }
      if (url.includes('finalizeUpload')) {
        expect(JSON.parse(String(init!.body)).finalizeUploadRequest.uploadedPartIds).toEqual(['e1', 'e2'])
        return j({})
      }
      if (url.includes('/videos/')) return j({ status: st })
      if (url.endsWith('/posts')) {
        expect(JSON.parse(String(init!.body)).commentary).toBe('Olá {hashtag|\\#|vendas}')
        return new Response('', { status: 201, headers: { 'x-restli-id': 'urn:li:share:5' } })
      }
      throw new Error(url)
    }
    for (let i = 0; i < 4; i++) await cron(env, f, AGORA + i * 60_000)
    st = 'AVAILABLE'
    for (let i = 4; i < 7; i++) await cron(env, f, AGORA + i * 60_000)
    expect(recebidos).toEqual([6000, 4000])
    const t = db.prepare('SELECT estado, link FROM tarefa').get() as Record<string, string>
    expect(t).toEqual({ estado: 'publicado', link: 'https://www.linkedin.com/feed/update/urn:li:share:5' })
  })

  it('erro de rede repete até 3 vezes e esconde o token na mensagem', async () => {
    await agendar('instagram')
    const f = async (): Promise<Response> => j({ error: { message: 'falhou com TOKEN-SECRETO' } }, 400)
    for (let i = 0; i < 3; i++) await cron(env, f, AGORA + i * 60_000)
    const t = db.prepare('SELECT estado, erro FROM tarefa').get() as Record<string, string>
    expect(t.estado).toBe('erro')
    expect(t.erro).not.toContain('TOKEN-SECRETO')
    expect(env.VIDEOS.m.size).toBe(0)
  })

  it('cancelar e reagendar só enquanto está agendado', async () => {
    await agendar('linkedin', AGORA + 3600_000)
    const id = 'tar-linkedin-01'
    expect((await http(env, pedido(`/tarefas/${id}`, { method: 'PATCH', headers: auth, body: JSON.stringify({ quando: new Date(AGORA + 7200_000).toISOString() }) }), AGORA)).status).toBe(200)
    expect((await http(env, pedido(`/tarefas/${id}`, { method: 'DELETE', headers: auth }), AGORA)).status).toBe(200)
    const est = await (await http(env, pedido(`/tarefas?ids=${id}`, { headers: auth }), AGORA)).json() as { tarefas: Array<{ estado: string }> }
    expect(est.tarefas[0]!.estado).toBe('cancelado')
    expect(env.VIDEOS.m.size).toBe(0)
  })
})
