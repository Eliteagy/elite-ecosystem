// Agendador na nuvem do Elite Ecosystem (Cloudflare Worker): guarda o vídeo no R2 e publica no Instagram e no
// LinkedIn à hora marcada, com o PC desligado. Cada execução do cron avança cada tarefa vencida UM passo e sai
// (nada espera dentro da execução, para caber no limite de CPU do plano grátis).
// Puro e testável: D1/R2/fetch entram por interfaces mínimas.
import { VERSAO_LINKEDIN, textoLinkedin } from '../../src/shared/linkedin-texto'
import { rotasApp, rotasPublicas } from './convites'
import { cronIg } from './ig/motor'
import { rotasIgApp, rotasIgPublicas } from './ig/rotas'

export const GRAPH = 'https://graph.facebook.com/v21.0'
const LI = 'https://api.linkedin.com/rest'
export const MAX_VIDEO = 95 * 1024 * 1024
/** Depois disto (desde a hora marcada) uma tarefa por acabar passa a erro. */
export const PRAZO_MS = 45 * 60_000
export const MAX_TENTATIVAS = 3
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/

// ---------- interfaces mínimas do runtime ----------
export interface D1Stmt {
  bind(...v: unknown[]): D1Stmt
  run(): Promise<{ meta?: { changes?: number } } | unknown>
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
}
export interface D1Like {
  prepare(sql: string): D1Stmt
}
export interface R2Obj {
  body: ReadableStream
  size: number
}
export interface R2Like {
  put(k: string, v: ReadableStream | ArrayBuffer | Uint8Array | null, o?: { httpMetadata?: { contentType?: string } }): Promise<unknown>
  get(k: string, o?: { range?: { offset: number; length: number } }): Promise<R2Obj | null>
  head(k: string): Promise<{ size: number } | null>
  delete(k: string): Promise<void>
}
export interface Env {
  DB: D1Like
  /** Opcional: sem R2 ativo na conta, o Worker serve só o link de ligação dos clientes. */
  VIDEOS?: R2Like
  /** Bearer que a app usa em todas as rotas. */
  SEGREDO: string
  /** 32 bytes em base64: cifra os tokens das contas em repouso (AES-GCM). */
  CHAVE_TOKENS: string
  /** URL público deste Worker (para o Instagram descarregar o vídeo). */
  URL_PUBLICO: string
  /** App Secret da app Meta: valida a assinatura dos webhooks do Instagram. */
  IG_APP_SECRET?: string
  /** Texto combinado com o painel Meta na verificação do webhook. */
  IG_VERIFY_TOKEN?: string
}
export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>

const SEM_R2 = 'Agendamento na nuvem desligado: falta ativar o R2 na conta Cloudflare.'
function videos(env: Env): R2Like {
  if (!env.VIDEOS) throw new Error(SEM_R2)
  return env.VIDEOS
}

// ---------- cripto ----------
const enc = new TextEncoder()
const b64 = (b: ArrayBuffer | Uint8Array): string => btoa(String.fromCharCode(...new Uint8Array(b)))
const de64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const b64url = (b: ArrayBuffer): string => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

async function chaveAes(env: Env): Promise<CryptoKey> {
  const raw = de64(env.CHAVE_TOKENS)
  if (raw.length !== 32) throw new Error('CHAVE_TOKENS inválida')
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
}
export async function cifrar(env: Env, texto: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chaveAes(env), enc.encode(texto))
  const out = new Uint8Array(12 + ct.byteLength)
  out.set(iv)
  out.set(new Uint8Array(ct), 12)
  return b64(out)
}
export async function decifrar(env: Env, s: string): Promise<string> {
  const raw = de64(s)
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, await chaveAes(env), raw.slice(12))
  return new TextDecoder().decode(pt)
}
async function hmac(segredo: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64url(await crypto.subtle.sign('HMAC', k, enc.encode(msg)))
}
/** Comparação em tempo constante. */
export function iguais(a: string, b: string): boolean {
  const x = enc.encode(a)
  const y = enc.encode(b)
  let d = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return d === 0
}
export async function urlVideo(env: Env, id: string, agora: number): Promise<string> {
  const exp = Math.floor(agora / 1000) + 2 * 3600
  return `${env.URL_PUBLICO.replace(/\/$/, '')}/v/${id}?exp=${exp}&sig=${await hmac(env.SEGREDO, `${id}.${exp}`)}`
}
export async function assinaturaValida(env: Env, id: string, exp: string, sig: string, agora: number): Promise<boolean> {
  if (!/^\d+$/.test(exp) || Number(exp) * 1000 < agora) return false
  return iguais(await hmac(env.SEGREDO, `${id}.${exp}`), sig)
}
const limpar = (s: string, token: string): string => (token ? s.split(token).join('***') : s).replace(/access_token=[^&\s"]+/gi, 'access_token=***').slice(0, 400)

// ---------- tarefas ----------
export type Rede = 'instagram' | 'linkedin'
export type EstadoTarefa = 'agendado' | 'a_publicar' | 'publicado' | 'erro' | 'cancelado'
export interface Tarefa {
  id: string
  video_id: string
  rede: Rede
  quando: string
  passo: string
  estado: EstadoTarefa
  texto: string
  opcoes: string
  conta_cifrada: string
  dados: string
  link: string | null
  erro: string | null
  tentativas: number
}
export interface NovaTarefa {
  id: string
  rede: Rede
  texto: { titulo: string; texto: string }
  opcoes: Record<string, unknown>
  conta: { token: string; alvo: string }
}

export const SCHEMA = `CREATE TABLE IF NOT EXISTS tarefa (
  id TEXT PRIMARY KEY, video_id TEXT NOT NULL, rede TEXT NOT NULL, quando TEXT NOT NULL,
  passo TEXT NOT NULL DEFAULT 'inicio', estado TEXT NOT NULL DEFAULT 'agendado',
  texto TEXT NOT NULL, opcoes TEXT NOT NULL, conta_cifrada TEXT NOT NULL, dados TEXT NOT NULL DEFAULT '{}',
  link TEXT, erro TEXT, tentativas INTEGER NOT NULL DEFAULT 0, bloqueio INTEGER NOT NULL DEFAULT 0, criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS tarefa_quando ON tarefa (estado, quando);`

const json = async (r: Response): Promise<Record<string, unknown>> => {
  const t = await r.text().catch(() => '')
  try {
    return (JSON.parse(t) ?? {}) as Record<string, unknown>
  } catch {
    return { _texto: t.slice(0, 300) }
  }
}
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
function msgErro(d: Record<string, unknown>, status: number): string {
  const e = d['error']
  if (e && typeof e === 'object') {
    const o = e as Record<string, unknown>
    return str(o['error_user_msg']) || str(o['message']) || `HTTP ${status}`
  }
  return str(d['message']) || str(d['_texto']) || `HTTP ${status}`
}
class ErroDefinitivo extends Error {}

type Passo = { passo?: string; dados?: Record<string, unknown>; fim?: { link: string } }

/** Instagram Reels a partir de um URL do vídeo (o Instagram descarrega-o do Worker). */
async function passoInstagram(env: Env, f: Fetcher, t: Tarefa, conta: { token: string; alvo: string }, dados: Record<string, unknown>, agora: number): Promise<Passo> {
  const texto = JSON.parse(t.texto) as { texto: string }
  const opc = JSON.parse(t.opcoes) as { instagram?: { tambemNoFeed?: boolean } }
  const form = (p: Record<string, string>): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...p, access_token: conta.token }).toString() })
  if (t.passo === 'inicio') {
    const r = await f(`${GRAPH}/${conta.alvo}/media`, form({ media_type: 'REELS', video_url: await urlVideo(env, t.video_id, agora), caption: (texto.texto ?? '').slice(0, 2200), share_to_feed: String(opc.instagram?.tambemNoFeed ?? true) }))
    const d = await json(r)
    if (!r.ok || !str(d['id'])) throw new Error(`Instagram (criar reel): ${msgErro(d, r.status)}`)
    return { passo: 'processar', dados: { contentor: str(d['id']) } }
  }
  if (t.passo === 'processar') {
    const r = await f(`${GRAPH}/${str(dados['contentor'])}?${new URLSearchParams({ fields: 'status_code,status', access_token: conta.token })}`)
    const d = await json(r)
    const st = str(d['status_code'])
    if (st === 'ERROR' || st === 'EXPIRED') throw new ErroDefinitivo(`Instagram recusou o vídeo: ${str(d['status']) || st}`)
    if (st !== 'FINISHED') return {}
    return { passo: 'publicar' }
  }
  if (t.passo === 'publicar') {
    const r = await f(`${GRAPH}/${conta.alvo}/media_publish`, form({ creation_id: str(dados['contentor']) }))
    const d = await json(r)
    const media = str(d['id'])
    if (!r.ok || !media) throw new Error(`Instagram (publicar): ${msgErro(d, r.status)}`)
    const l = await json(await f(`${GRAPH}/${media}?${new URLSearchParams({ fields: 'permalink', access_token: conta.token })}`))
    return { fim: { link: str(l['permalink']) || 'https://www.instagram.com/' } }
  }
  throw new ErroDefinitivo(`passo desconhecido: ${t.passo}`)
}

/** LinkedIn (perfil pessoal): initializeUpload → partes a partir do R2 → finalizeUpload → AVAILABLE → post. */
async function passoLinkedin(env: Env, f: Fetcher, t: Tarefa, conta: { token: string; alvo: string }, dados: Record<string, unknown>): Promise<Passo> {
  const h = { Authorization: `Bearer ${conta.token}`, 'LinkedIn-Version': VERSAO_LINKEDIN, 'X-Restli-Protocol-Version': '2.0.0', 'Content-Type': 'application/json' }
  if (t.passo === 'inicio') {
    const head = await videos(env).head(t.video_id)
    if (!head) throw new ErroDefinitivo('O vídeo já não está no agendador.')
    const r = await f(`${LI}/videos?action=initializeUpload`, { method: 'POST', headers: h, body: JSON.stringify({ initializeUploadRequest: { owner: conta.alvo, fileSizeBytes: head.size, uploadCaptions: false, uploadThumbnail: false } }) })
    const d = await json(r)
    const v = (d['value'] ?? {}) as Record<string, unknown>
    const partes = (v['uploadInstructions'] as Array<{ uploadUrl: string; firstByte: number; lastByte: number }>) ?? []
    if (!r.ok || !str(v['video']) || !partes.length) throw new Error(`LinkedIn (iniciar upload): ${msgErro(d, r.status)}`)
    return { passo: 'partes', dados: { video: str(v['video']), uploadToken: str(v['uploadToken']), partes, etags: [] } }
  }
  if (t.passo === 'partes') {
    const partes = dados['partes'] as Array<{ uploadUrl: string; firstByte: number; lastByte: number }>
    const etags = [...((dados['etags'] as string[]) ?? [])]
    for (let i = etags.length; i < partes.length; i++) {
      const p = partes[i]!
      const length = p.lastByte - p.firstByte + 1
      const o = await videos(env).get(t.video_id, { range: { offset: p.firstByte, length } })
      if (!o) throw new ErroDefinitivo('O vídeo já não está no agendador.')
      const r = await f(p.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(length) }, body: corpoFixo(o.body, length) } as RequestInit)
      const etag = r.headers.get('etag')
      if (!r.ok || !etag) throw new Error(`LinkedIn (enviar parte ${i + 1}/${partes.length}): ${msgErro(await json(r), r.status)}`)
      etags.push(etag)
    }
    return { passo: 'finalizar', dados: { etags } }
  }
  if (t.passo === 'finalizar') {
    const r = await f(`${LI}/videos?action=finalizeUpload`, { method: 'POST', headers: h, body: JSON.stringify({ finalizeUploadRequest: { video: dados['video'], uploadToken: dados['uploadToken'], uploadedPartIds: dados['etags'] } }) })
    if (!r.ok) throw new Error(`LinkedIn (fechar upload): ${msgErro(await json(r), r.status)}`)
    return { passo: 'processar' }
  }
  if (t.passo === 'processar') {
    const r = await f(`${LI}/videos/${encodeURIComponent(str(dados['video']))}`, { headers: h })
    const st = str((await json(r))['status'])
    if (st === 'PROCESSING_FAILED') throw new ErroDefinitivo('LinkedIn recusou o vídeo (o processamento falhou).')
    return st === 'AVAILABLE' ? { passo: 'post' } : {}
  }
  if (t.passo === 'post') {
    const texto = JSON.parse(t.texto) as { titulo?: string; texto: string }
    const opc = JSON.parse(t.opcoes) as { linkedin?: { visibilidade?: string } }
    const corpo = {
      author: conta.alvo,
      commentary: textoLinkedin((texto.texto ?? '').slice(0, 3000)),
      visibility: opc.linkedin?.visibilidade ?? 'PUBLIC',
      distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
      content: { media: { title: (texto.titulo || 'Vídeo').slice(0, 200), id: dados['video'] } },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    }
    const r = await f(`${LI}/posts`, { method: 'POST', headers: h, body: JSON.stringify(corpo) })
    if (!r.ok) throw new Error(`LinkedIn (publicar post): ${msgErro(await json(r), r.status)}`)
    const urn = r.headers.get('x-restli-id') ?? ''
    return { fim: { link: urn ? `https://www.linkedin.com/feed/update/${urn}` : 'https://www.linkedin.com/in/me/recent-activity/all/' } }
  }
  throw new ErroDefinitivo(`passo desconhecido: ${t.passo}`)
}

/** Corpo com tamanho fixo (Content-Length) no Workers; em testes/Node passa o stream tal como está. */
function corpoFixo(s: ReadableStream, n: number): ReadableStream {
  const FLS = (globalThis as { FixedLengthStream?: new (n: number) => TransformStream }).FixedLengthStream
  if (!FLS) return s
  const t = new FLS(n)
  void s.pipeTo(t.writable)
  return t.readable
}

/** Avança uma tarefa um passo. Grava sempre o resultado. */
export async function avancar(env: Env, f: Fetcher, t: Tarefa, agora: number): Promise<void> {
  const dados = JSON.parse(t.dados || '{}') as Record<string, unknown>
  let token = ''
  try {
    if (agora - Date.parse(t.quando) > PRAZO_MS) throw new ErroDefinitivo('Passou mais de 45 minutos da hora marcada sem conseguir publicar.')
    const conta = JSON.parse(await decifrar(env, t.conta_cifrada)) as { token: string; alvo: string }
    token = conta.token
    const r = t.rede === 'instagram' ? await passoInstagram(env, f, t, conta, dados, agora) : await passoLinkedin(env, f, t, conta, dados)
    const novos = { ...dados, ...(r.dados ?? {}) }
    if (r.fim) {
      await env.DB.prepare("UPDATE tarefa SET estado = 'publicado', passo = 'fim', link = ?, erro = NULL, dados = '{}', conta_cifrada = '' WHERE id = ?").bind(r.fim.link, t.id).run()
      await limparVideo(env, t.video_id)
      return
    }
    await env.DB.prepare("UPDATE tarefa SET estado = 'a_publicar', passo = ?, dados = ?, tentativas = 0 WHERE id = ?").bind(r.passo ?? t.passo, JSON.stringify(novos), t.id).run()
  } catch (x) {
    const msg = limpar(x instanceof Error ? x.message : String(x), token)
    const tent = t.tentativas + 1
    if (x instanceof ErroDefinitivo || tent >= MAX_TENTATIVAS) {
      await env.DB.prepare("UPDATE tarefa SET estado = 'erro', erro = ?, tentativas = ?, conta_cifrada = '' WHERE id = ?").bind(msg, tent, t.id).run()
      await limparVideo(env, t.video_id)
    } else {
      await env.DB.prepare("UPDATE tarefa SET estado = 'a_publicar', erro = ?, tentativas = ? WHERE id = ?").bind(msg, tent, t.id).run()
    }
  }
}

/** Apaga o vídeo quando nenhuma tarefa ainda precisa dele. */
export async function limparVideo(env: Env, videoId: string): Promise<void> {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM tarefa WHERE video_id = ? AND estado IN ('agendado','a_publicar')").bind(videoId).first<{ n: number }>()
  if (!r?.n) await videos(env).delete(videoId)
}

/** Cron: avança as tarefas vencidas (até 10 por execução). */
export async function cron(env: Env, f: Fetcher, agora: number): Promise<number> {
  // as automações Instagram não dependem do R2: correm sempre, e um erro delas não trava a publicação
  await cronIg(env, f, agora).catch(() => 0)
  const { results } = await env.DB.prepare("SELECT * FROM tarefa WHERE estado IN ('agendado','a_publicar') AND quando <= ? ORDER BY quando LIMIT 10").bind(new Date(agora).toISOString()).all<Tarefa>()
  let n = 0
  for (const t of results) {
    // trinco de 5 min: duas execuções do cron sobrepostas nunca avançam a mesma tarefa
    const r = (await env.DB.prepare('UPDATE tarefa SET bloqueio = ? WHERE id = ? AND bloqueio < ?').bind(agora + 5 * 60_000, t.id, agora).run()) as { meta?: { changes?: number } }
    if (r?.meta?.changes === 0) continue
    await avancar(env, f, t, agora)
    await env.DB.prepare('UPDATE tarefa SET bloqueio = 0 WHERE id = ?').bind(t.id).run()
    n++
  }
  return n
}

// ---------- HTTP ----------
const resp = (v: unknown, status = 200): Response => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

export async function http(env: Env, req: Request, agora: number, f: Fetcher = (x, i) => fetch(x, i)): Promise<Response> {
  const u = new URL(req.url)
  const partes = u.pathname.split('/').filter(Boolean)

  // link de ligação dos clientes (público: o cliente abre no telemóvel)
  const publica = await rotasPublicas(env, req, agora, f)
  if (publica) return publica
  const webhook = await rotasIgPublicas(env, req, agora, f)
  if (webhook) return webhook

  if (!env.VIDEOS && (partes[0] === 'v' || partes[0] === 'video' || (req.method === 'POST' && u.pathname === '/tarefas'))) return resp({ erro: SEM_R2 }, 503)

  // vídeo público com assinatura (o Instagram descarrega daqui)
  if (req.method === 'GET' && partes[0] === 'v' && partes.length === 2) {
    const id = partes[1]!
    if (!ID_RE.test(id) || !(await assinaturaValida(env, id, u.searchParams.get('exp') ?? '', u.searchParams.get('sig') ?? '', agora))) return new Response('forbidden', { status: 403 })
    const o = await videos(env).get(id)
    if (!o) return new Response('not found', { status: 404 })
    return new Response(o.body, { headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(o.size), 'Cache-Control': 'no-store' } })
  }

  const auth = req.headers.get('authorization') ?? ''
  if (!env.SEGREDO || !iguais(auth, `Bearer ${env.SEGREDO}`)) return resp({ erro: 'unauthorized' }, 401)

  if (req.method === 'GET' && u.pathname === '/saude') return resp({ ok: true })

  const daApp = await rotasApp(env, req, agora)
  if (daApp) return daApp
  const ig = await rotasIgApp(env, req, agora, f)
  if (ig) return ig

  if (req.method === 'PUT' && partes[0] === 'video' && partes.length === 2) {
    const id = partes[1]!
    if (!ID_RE.test(id)) return resp({ erro: 'id inválido' }, 400)
    const n = Number(req.headers.get('content-length') ?? 0)
    if (!n || n > MAX_VIDEO) return resp({ erro: `vídeo vazio ou maior que ${MAX_VIDEO / 1048576} MB` }, 413)
    await videos(env).put(id, req.body, { httpMetadata: { contentType: 'video/mp4' } })
    return resp({ ok: true })
  }

  if (req.method === 'POST' && u.pathname === '/tarefas') {
    const b = (await req.json().catch(() => null)) as { videoId?: string; quando?: string; tarefas?: NovaTarefa[] } | null
    const quando = Date.parse(b?.quando ?? '')
    if (!b || !ID_RE.test(b.videoId ?? '') || Number.isNaN(quando) || !Array.isArray(b.tarefas) || !b.tarefas.length || b.tarefas.length > 4) return resp({ erro: 'pedido inválido' }, 400)
    if (!(await videos(env).head(b.videoId!))) return resp({ erro: 'vídeo não enviado' }, 400)
    for (const t of b.tarefas) {
      if (!ID_RE.test(t.id) || (t.rede !== 'instagram' && t.rede !== 'linkedin') || !t.conta?.token || !t.conta?.alvo) return resp({ erro: 'tarefa inválida' }, 400)
    }
    for (const t of b.tarefas) {
      await env.DB.prepare('INSERT INTO tarefa (id, video_id, rede, quando, texto, opcoes, conta_cifrada) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(t.id, b.videoId, t.rede, new Date(quando).toISOString(), JSON.stringify({ titulo: String(t.texto?.titulo ?? '').slice(0, 300), texto: String(t.texto?.texto ?? '').slice(0, 3000) }), JSON.stringify(t.opcoes ?? {}), await cifrar(env, JSON.stringify({ token: t.conta.token, alvo: t.conta.alvo })))
        .run()
    }
    return resp({ ok: true })
  }

  if (req.method === 'GET' && u.pathname === '/tarefas') {
    const ids = (u.searchParams.get('ids') ?? '').split(',').filter((x) => ID_RE.test(x)).slice(0, 100)
    if (!ids.length) return resp({ tarefas: [] })
    const { results } = await env.DB.prepare(`SELECT id, rede, estado, passo, link, erro, quando FROM tarefa WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()
    return resp({ tarefas: results })
  }

  if ((req.method === 'DELETE' || req.method === 'PATCH') && partes[0] === 'tarefas' && partes.length === 2) {
    const id = partes[1]!
    if (!ID_RE.test(id)) return resp({ erro: 'id inválido' }, 400)
    const t = await env.DB.prepare('SELECT video_id, estado FROM tarefa WHERE id = ?').bind(id).first<{ video_id: string; estado: string }>()
    if (!t) return resp({ erro: 'não existe' }, 404)
    if (t.estado !== 'agendado') return resp({ erro: 'já começou a publicar' }, 409)
    if (req.method === 'DELETE') {
      await env.DB.prepare("UPDATE tarefa SET estado = 'cancelado', conta_cifrada = '' WHERE id = ?").bind(id).run()
      await limparVideo(env, t.video_id)
      return resp({ ok: true })
    }
    const b = (await req.json().catch(() => null)) as { quando?: string } | null
    const q = Date.parse(b?.quando ?? '')
    if (Number.isNaN(q)) return resp({ erro: 'data inválida' }, 400)
    await env.DB.prepare('UPDATE tarefa SET quando = ? WHERE id = ?').bind(new Date(q).toISOString(), id).run()
    return resp({ ok: true })
  }

  return resp({ erro: 'not found' }, 404)
}
