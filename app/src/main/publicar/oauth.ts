// OAuth das 5 apps de programador (Google, TikTok, LinkedIn, Meta, Pinterest). Miolo puro: sem Electron, fetch injectado.
// Os tokens saem daqui direto para o cofre (servico.ts) e nunca vão ao renderer.
import { createHash, randomBytes } from 'node:crypto'
import { REDIRECT_PUBLICAR, REDIRECT_TIKTOK, type Rede } from '../../shared/publicar'

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>

/** Instagram e Facebook partilham a mesma app Meta e o mesmo login. */
export type Grupo = 'youtube' | 'tiktok' | 'linkedin' | 'meta' | 'pinterest'
export const grupoDe = (r: Rede): Grupo => (r === 'instagram' || r === 'facebook' ? 'meta' : r)

export interface AppCred {
  clientId: string
  clientSecret: string
  /** Meta, app do tipo Business: Facebook Login for Business usa um config_id em vez de scope. */
  configId?: string
}

/** O que fica no cofre por rede. */
export interface Conta {
  token: string
  refresh: string | null
  /** ms epoch; null = não expira (token de Página). */
  expira: number | null
  nome: string
  /** YouTube: canal; TikTok: open_id; LinkedIn: urn:li:person:…; Facebook: page id; Instagram: ig user id. */
  alvo: string
}

export const redirectDe = (g: Grupo): string => (g === 'tiktok' ? REDIRECT_TIKTOK : REDIRECT_PUBLICAR)

export const GRAPH = 'https://graph.facebook.com/v21.0'
export const PINTEREST = 'https://api.pinterest.com/v5'
export const ESCOPOS: Record<Grupo, string> = {
  youtube: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
  tiktok: 'user.info.basic,video.publish,video.upload',
  linkedin: 'openid profile w_member_social',
  pinterest: 'boards:read,pins:read,pins:write,user_accounts:read',
  meta: 'pages_show_list,pages_read_engagement,pages_manage_posts,publish_video,instagram_basic,instagram_content_publish,business_management',
}

const b64url = (b: Buffer): string => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export interface Pkce {
  verifier: string
  state: string
}
export function gerarPkce(rand: (n: number) => Buffer = randomBytes): Pkce {
  // só caracteres não reservados (RFC 7636) — o TikTok rejeita '-' e '_' em alguns clientes, por isso hex
  return { verifier: rand(32).toString('hex'), state: b64url(rand(24)) }
}
/** Google: BASE64URL(SHA256). TikTok (desktop): SHA256 em hexadecimal, como diz a documentação deles. */
export const desafio = (g: Grupo, verifier: string): string => {
  const h = createHash('sha256').update(verifier, 'ascii').digest()
  return g === 'tiktok' ? h.toString('hex') : b64url(h)
}

/** pkce=false: login web do TikTok (link remoto), que não usa PKCE. */
export function urlAutorizacao(g: Grupo, app: AppCred, p: Pkce, redirect = redirectDe(g), pkce = true): string {
  let u: URL
  if (g === 'youtube') {
    u = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    u.searchParams.set('client_id', app.clientId)
    u.searchParams.set('scope', ESCOPOS.youtube)
    u.searchParams.set('access_type', 'offline')
    u.searchParams.set('prompt', 'consent')
    u.searchParams.set('include_granted_scopes', 'true')
  } else if (g === 'tiktok') {
    u = new URL('https://www.tiktok.com/v2/auth/authorize/')
    u.searchParams.set('client_key', app.clientId)
    u.searchParams.set('scope', ESCOPOS.tiktok)
  } else if (g === 'linkedin') {
    u = new URL('https://www.linkedin.com/oauth/v2/authorization')
    u.searchParams.set('client_id', app.clientId)
    u.searchParams.set('scope', ESCOPOS.linkedin)
  } else if (g === 'pinterest') {
    u = new URL('https://www.pinterest.com/oauth/')
    u.searchParams.set('client_id', app.clientId)
    u.searchParams.set('scope', ESCOPOS.pinterest)
  } else {
    u = new URL('https://www.facebook.com/v21.0/dialog/oauth')
    u.searchParams.set('client_id', app.clientId)
    if (app.configId) u.searchParams.set('config_id', app.configId)
    else u.searchParams.set('scope', ESCOPOS.meta)
  }
  u.searchParams.set('redirect_uri', redirect)
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('state', p.state)
  // LinkedIn e Pinterest não usam PKCE (cliente confidencial com segredo)
  if (pkce && g !== 'linkedin' && g !== 'pinterest') {
    u.searchParams.set('code_challenge', desafio(g, p.verifier))
    u.searchParams.set('code_challenge_method', 'S256')
  }
  return u.toString()
}

/** Mensagem de erro sem tokens nem códigos lá dentro. */
export function limparErro(t: string, ...segredos: Array<string | null | undefined>): string {
  let s = t
  for (const x of segredos) if (x && x.length > 6) s = s.split(x).join('***')
  return s.replace(/(access_token|refresh_token|client_secret|code)=[^&\s"]+/gi, '$1=***').slice(0, 300)
}

async function json(r: Response): Promise<Record<string, unknown>> {
  return ((await r.json().catch(() => ({}))) ?? {}) as Record<string, unknown>
}
const s = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const erroDe = (d: Record<string, unknown>, status: number): string => {
  const e = d['error']
  if (e && typeof e === 'object') return s((e as Record<string, unknown>)['message']) || s((e as Record<string, unknown>)['code']) || `HTTP ${status}`
  return s(d['error_description']) || s(d['message']) || s(e) || `HTTP ${status}`
}

const form = (o: Record<string, string>): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(o).toString(),
})
/** Pinterest: o segredo vai em Basic auth, não no corpo. */
const formBasic = (app: AppCred, o: Record<string, string>): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${Buffer.from(`${app.clientId}:${app.clientSecret}`).toString('base64')}` },
  body: new URLSearchParams(o).toString(),
})

export interface TokenBruto {
  token: string
  refresh: string | null
  expira: number | null
  openId?: string
}

/** Troca o código pelo token (e, na Meta, pelo token de longa duração). */
export async function trocarCodigo(f: Fetcher, g: Grupo, app: AppCred, code: string, verifier: string, agora = Date.now(), redirect = redirectDe(g)): Promise<TokenBruto> {
  let r: Response
  if (g === 'youtube') r = await f('https://oauth2.googleapis.com/token', form({ code, client_id: app.clientId, client_secret: app.clientSecret, redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verifier }))
  else if (g === 'tiktok') r = await f('https://open.tiktokapis.com/v2/oauth/token/', form({ client_key: app.clientId, client_secret: app.clientSecret, code, grant_type: 'authorization_code', redirect_uri: redirect, ...(verifier ? { code_verifier: verifier } : {}) }))
  else if (g === 'linkedin') r = await f('https://www.linkedin.com/oauth/v2/accessToken', form({ code, client_id: app.clientId, client_secret: app.clientSecret, redirect_uri: redirect, grant_type: 'authorization_code' }))
  else if (g === 'pinterest') r = await f(`${PINTEREST}/oauth/token`, formBasic(app, { grant_type: 'authorization_code', code, redirect_uri: redirect }))
  else {
    const u = new URL(`${GRAPH}/oauth/access_token`)
    u.search = new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, redirect_uri: redirect, code, code_verifier: verifier }).toString()
    r = await f(u.toString())
  }
  const d = await json(r)
  const token = s(d['access_token'])
  if (!r.ok || !token) throw new Error(limparErro(`login falhou: ${erroDe(d, r.status)}`, code, app.clientSecret))
  const exp = Number(d['expires_in'])
  let out: TokenBruto = { token, refresh: s(d['refresh_token']) || null, expira: exp > 0 ? agora + exp * 1000 : null, ...(s(d['open_id']) ? { openId: s(d['open_id']) } : {}) }
  if (g === 'meta') out = await longaDuracao(f, app, token, agora)
  return out
}

/** Meta: token de utilizador de 1-2 h → 60 dias. Os tokens de Página tirados dele não expiram. */
export async function longaDuracao(f: Fetcher, app: AppCred, curto: string, agora = Date.now()): Promise<TokenBruto> {
  const u = new URL(`${GRAPH}/oauth/access_token`)
  u.search = new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: app.clientId, client_secret: app.clientSecret, fb_exchange_token: curto }).toString()
  const r = await f(u.toString())
  const d = await json(r)
  const token = s(d['access_token'])
  if (!r.ok || !token) throw new Error(limparErro(`token de longa duração falhou: ${erroDe(d, r.status)}`, curto, app.clientSecret))
  const exp = Number(d['expires_in'])
  return { token, refresh: null, expira: exp > 0 ? agora + exp * 1000 : null }
}

/** Renova um token que expirou (Google 1 h, TikTok 24 h, Pinterest 30 dias). LinkedIn e Meta não têm refresh: volta a ligar. */
export async function renovar(f: Fetcher, g: Grupo, app: AppCred, refresh: string, agora = Date.now()): Promise<TokenBruto> {
  let r: Response
  if (g === 'youtube') r = await f('https://oauth2.googleapis.com/token', form({ client_id: app.clientId, client_secret: app.clientSecret, refresh_token: refresh, grant_type: 'refresh_token' }))
  else if (g === 'tiktok') r = await f('https://open.tiktokapis.com/v2/oauth/token/', form({ client_key: app.clientId, client_secret: app.clientSecret, refresh_token: refresh, grant_type: 'refresh_token' }))
  else if (g === 'pinterest') r = await f(`${PINTEREST}/oauth/token`, formBasic(app, { grant_type: 'refresh_token', refresh_token: refresh }))
  else throw new Error('Esta ligação expirou: carrega em "Ligar" outra vez.')
  const d = await json(r)
  const token = s(d['access_token'])
  if (!r.ok || !token) throw new Error(limparErro(`renovar a ligação falhou: ${erroDe(d, r.status)} — volta a ligar a conta`, refresh, app.clientSecret))
  const exp = Number(d['expires_in'])
  return { token, refresh: s(d['refresh_token']) || refresh, expira: exp > 0 ? agora + exp * 1000 : null }
}

/** Depois do login: descobre a(s) conta(s) e devolve o que guardar por rede. */
export async function descobrirContas(f: Fetcher, g: Grupo, t: TokenBruto): Promise<Partial<Record<Rede, Conta>>> {
  const auth = { headers: { Authorization: `Bearer ${t.token}` } }
  if (g === 'youtube') {
    const r = await f('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', auth)
    const d = await json(r)
    const c = ((d['items'] as Array<{ id?: string; snippet?: { title?: string } }>) ?? [])[0]
    if (!r.ok || !c?.id) throw new Error(limparErro(`não encontrei nenhum canal do YouTube nesta conta Google: ${erroDe(d, r.status)}`, t.token))
    return { youtube: { token: t.token, refresh: t.refresh, expira: t.expira, nome: c.snippet?.title ?? 'Canal', alvo: c.id } }
  }
  if (g === 'tiktok') {
    const r = await f('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name', auth)
    const d = await json(r)
    const u = ((d['data'] as Record<string, unknown>)?.['user'] ?? {}) as Record<string, unknown>
    return { tiktok: { token: t.token, refresh: t.refresh, expira: t.expira, nome: s(u['display_name']) || 'TikTok', alvo: s(u['open_id']) || t.openId || '' } }
  }
  if (g === 'linkedin') {
    const r = await f('https://api.linkedin.com/v2/userinfo', auth)
    const d = await json(r)
    if (!r.ok || !s(d['sub'])) throw new Error(limparErro(`LinkedIn não devolveu o perfil: ${erroDe(d, r.status)}`, t.token))
    return { linkedin: { token: t.token, refresh: null, expira: t.expira, nome: s(d['name']) || 'LinkedIn', alvo: `urn:li:person:${s(d['sub'])}` } }
  }
  if (g === 'pinterest') {
    const r = await f(`${PINTEREST}/user_account`, auth)
    const d = await json(r)
    if (!r.ok || !s(d['username'])) throw new Error(limparErro(`Pinterest não devolveu a conta: ${erroDe(d, r.status)}`, t.token))
    const b = await f(`${PINTEREST}/boards?page_size=25`, auth)
    const bd = await json(b)
    const board = ((bd['items'] as Array<{ id?: string; name?: string }>) ?? []).find((x) => x.id)
    if (!b.ok || !board) throw new Error('A conta Pinterest não tem nenhum board: cria um no Pinterest e liga outra vez.')
    return { pinterest: { token: t.token, refresh: t.refresh, expira: t.expira, nome: `@${s(d['username'])}`, alvo: board.id! } }
  }
  // Meta: a 1.ª Página com Instagram profissional (ou a 1.ª Página)
  const paginas = await paginasMeta(f, t.token)
  return contasDaPagina(paginas.find((x) => x.igId) ?? paginas[0]!)
}

export interface PaginaComToken {
  id: string
  nome: string
  token: string
  igId: string | null
  igNome: string | null
}

/** Todas as Páginas a que o login tem acesso: as do Gui e as que os clientes partilharam com ele. */
export async function paginasMeta(f: Fetcher, tokenUtilizador: string): Promise<PaginaComToken[]> {
  const out: PaginaComToken[] = []
  let proximo: string | null = (() => {
    const u = new URL(`${GRAPH}/me/accounts`)
    u.search = new URLSearchParams({ fields: 'id,name,access_token,instagram_business_account{id,username}', limit: '100', access_token: tokenUtilizador }).toString()
    return u.toString()
  })()
  for (let i = 0; i < 5 && proximo; i++) {
    const r = await f(proximo)
    const d = await json(r)
    if (!r.ok) throw new Error(limparErro(`não consegui ler as Páginas do Facebook: ${erroDe(d, r.status)}`, tokenUtilizador))
    for (const p of (d['data'] as Array<{ id?: string; name?: string; access_token?: string; instagram_business_account?: { id?: string; username?: string } }>) ?? []) {
      if (!p.id || !p.access_token) continue
      const ig = p.instagram_business_account
      out.push({ id: p.id, nome: p.name ?? 'Página', token: p.access_token, igId: ig?.id ?? null, igNome: ig?.id ? (ig.username ? `@${ig.username}` : 'Instagram') : null })
    }
    const seg = (d['paging'] as { next?: unknown } | undefined)?.next
    proximo = typeof seg === 'string' && seg.startsWith(GRAPH) ? seg : null
  }
  if (!out.length) throw new Error('não encontrei nenhuma Página do Facebook com acesso. Se é de um cliente: ele tem de te dar acesso à Página (ou ao teu Business) e no login tens de a selecionar.')
  return out
}

export function contasDaPagina(p: PaginaComToken): Partial<Record<Rede, Conta>> {
  const out: Partial<Record<Rede, Conta>> = { facebook: { token: p.token, refresh: null, expira: null, nome: p.nome, alvo: p.id } }
  if (p.igId) out.instagram = { token: p.token, refresh: null, expira: null, nome: p.igNome ?? 'Instagram', alvo: p.igId }
  return out
}

/** Antes de abrir o browser: pede o URL de login sem sessão e lê o erro que a rede mostra logo (cliente errado,
 *  endereço de retorno não registado…). Devolve a mensagem em português, ou null se parecer bem ou não der para saber. */
export async function verificarAutorizacao(f: Fetcher, g: Grupo, url: string): Promise<string | null> {
  let r: Response
  try {
    r = await f(url, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept-Language': 'en' } })
  } catch {
    return null
  }
  const loc = r.headers.get('location') ?? ''
  if (g === 'youtube') {
    if (!loc.includes('/signin/oauth/error')) return null
    const bruto = new URL(loc, 'https://accounts.google.com').searchParams.get('authError') ?? ''
    const txt = Buffer.from(bruto.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('latin1')
    const partes = txt.match(/[\x20-\x7e]{4,}/g) ?? []
    const codigo = partes.find((p) => /^[a-z_]+$/.test(p)) ?? 'erro'
    const dica: Record<string, string> = {
      invalid_client: 'o Client ID não existe nesse projeto Google. Copia-o outra vez de Credenciais → ID do cliente OAuth e carrega em "Trocar app".',
      redirect_uri_mismatch: 'falta registar http://localhost:53690/cb em "URIs de redirecionamento autorizados" no cliente OAuth (tipo Aplicação Web).',
      unauthorized_client: 'o cliente OAuth não é do tipo "Aplicação Web" ou não tem este fluxo autorizado.',
      access_denied: 'a app está em modo de teste: adiciona o teu email em Ecrã de consentimento OAuth → Utilizadores de teste.',
    }
    return `Google recusou (${codigo}): ${dica[codigo] ?? partes.join(' ').slice(0, 200)}`
  }
  if (g === 'tiktok') {
    if (!/[?&]error=/.test(loc)) return null
    const q = new URL(loc, 'https://www.tiktok.com').searchParams
    return `TikTok recusou (${q.get('error_type') ?? q.get('error')}): confirma a Client key, o produto Login Kit e o endereço de retorno http://localhost:53690/cb na app do TikTok.`
  }
  if (g === 'linkedin') {
    if (r.status >= 300) return null
    const html = await r.text().catch(() => '')
    const m = html.match(/The passed in client_id is invalid[^<]*|[^<>]*redirect_uri[^<>]*does not match[^<>]*|[^<>]*not authorized for the requested scope[^<>]*|[^<>]*is not authorized for your application[^<>]*/i)
    if (!m) return null
    const t = m[0].replace(/&quot;/g, '"').trim()
    if (/client_id/i.test(t)) return `LinkedIn recusou: o Client ID não existe (${t.slice(0, 120)}). Copia-o de Auth → Client ID na app do LinkedIn e carrega em "Trocar app".`
    if (/redirect_uri/i.test(t)) return 'LinkedIn recusou: falta http://localhost:53690/cb em Auth → Authorized redirect URLs.'
    return 'LinkedIn recusou os acessos: adiciona os produtos "Sign In with LinkedIn using OpenID Connect" e "Share on LinkedIn" na app.'
  }
  return null
}
