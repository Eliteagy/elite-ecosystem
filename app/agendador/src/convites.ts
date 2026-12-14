// Link de ligação para clientes: o Gui manda um link, o cliente abre no telemóvel e faz login no TikTok, LinkedIn
// ou Pinterest. Este Worker troca o código pelo token e guarda-o CIFRADO com a chave pública da app (RSA-OAEP +
// AES-GCM): só a app no PC do Gui o consegue ler. A app vem buscar as ligações e apaga-as daqui.
import { descobrirContas, gerarPkce, limparErro, trocarCodigo, urlAutorizacao, type AppCred, type Grupo } from '../../src/main/publicar/oauth'
import { cifrar, decifrar, iguais, type Env, type Fetcher } from './nucleo'

export const GRUPOS_REMOTOS = ['tiktok', 'linkedin', 'pinterest'] as const
export type GrupoRemoto = (typeof GRUPOS_REMOTOS)[number]
const ehRemoto = (g: unknown): g is GrupoRemoto => typeof g === 'string' && (GRUPOS_REMOTOS as readonly string[]).includes(g)
const NOMES: Record<GrupoRemoto, string> = { tiktok: 'TikTok', linkedin: 'LinkedIn', pinterest: 'Pinterest' }
const CONVITE_RE = /^[A-Za-z0-9_-]{32,64}$/
const MAX_DIAS = 14

export const SCHEMA_CONVITES = `CREATE TABLE IF NOT EXISTS app_rede (grupo TEXT PRIMARY KEY, cred_cifrada TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS convite (id TEXT PRIMARY KEY, cliente INTEGER NOT NULL, nome TEXT NOT NULL, redes TEXT NOT NULL, chave_publica TEXT NOT NULL, expira TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS login_remoto (state TEXT PRIMARY KEY, convite_id TEXT NOT NULL, grupo TEXT NOT NULL, verifier TEXT NOT NULL, expira TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ligacao (id INTEGER PRIMARY KEY AUTOINCREMENT, convite_id TEXT NOT NULL, cliente INTEGER NOT NULL, carga TEXT NOT NULL, criado_em TEXT NOT NULL DEFAULT (datetime('now')));`

const enc = new TextEncoder()
const b64 = (b: ArrayBuffer | Uint8Array): string => btoa(String.fromCharCode(...new Uint8Array(b)))
const de64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

/** Cifra para a app: chave AES nova por mensagem, embrulhada com a chave pública RSA-OAEP (SHA-256) da app. */
export async function cifrarParaApp(chavePublicaSpki: string, texto: string): Promise<string> {
  const pub = await crypto.subtle.importKey('spki', de64(chavePublicaSpki), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
  const aes = crypto.getRandomValues(new Uint8Array(32))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const k = await crypto.subtle.importKey('raw', aes, 'AES-GCM', false, ['encrypt'])
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(texto))
  const embrulho = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, pub, aes)
  return JSON.stringify({ k: b64(embrulho), iv: b64(iv), ct: b64(ct) })
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
function pagina(titulo: string, corpo: string, status = 200): Response {
  const html = `<!doctype html><html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(titulo)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0c;color:#f4f1ea;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{width:min(420px,90vw);padding:32px 28px;border:1px solid #2a2724;border-radius:20px;background:#141312}
h1{font-size:22px;margin:0 0 6px}p{color:#b9b2a6;margin:0 0 22px}.marca{color:#D3A874;font-weight:700;letter-spacing:.08em;font-size:12px;text-transform:uppercase;margin-bottom:18px}
a.b{display:block;text-align:center;padding:14px;margin:10px 0;border-radius:12px;background:#D3A874;color:#0b0b0c;font-weight:700;text-decoration:none}
small{display:block;color:#7d766b;margin-top:18px;font-size:12px}</style></head><body><main><div class="marca">Elite Agency</div>${corpo}</main></body></html>`
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" } })
}

type LinhaConvite = { id: string; cliente: number; nome: string; redes: string; chave_publica: string; expira: string }
async function convite(env: Env, id: string, agora: number): Promise<LinhaConvite | null> {
  if (!CONVITE_RE.test(id)) return null
  const c = await env.DB.prepare('SELECT * FROM convite WHERE id = ?').bind(id).first<LinhaConvite>()
  return c && Date.parse(c.expira) > agora ? c : null
}
async function appDe(env: Env, g: GrupoRemoto): Promise<AppCred | null> {
  const r = await env.DB.prepare('SELECT cred_cifrada FROM app_rede WHERE grupo = ?').bind(g).first<{ cred_cifrada: string }>()
  if (!r) return null
  try {
    return JSON.parse(await decifrar(env, r.cred_cifrada)) as AppCred
  } catch {
    return null
  }
}
const redirect = (env: Env): string => `${env.URL_PUBLICO.replace(/\/$/, '')}/cb`
const json = (v: unknown, status = 200): Response => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

/** Rotas públicas do link (sem Bearer). null = não é uma rota daqui. */
export async function rotasPublicas(env: Env, req: Request, agora: number, f: Fetcher): Promise<Response | null> {
  if (req.method !== 'GET') return null
  const u = new URL(req.url)
  const partes = u.pathname.split('/').filter(Boolean)

  if (partes[0] === 'l' && (partes.length === 2 || partes.length === 3)) {
    const c = await convite(env, partes[1]!, agora)
    if (!c) return pagina('Link expirado', '<h1>Este link já não é válido</h1><p>Pede um link novo à Elite Agency.</p>', 404)
    const redes = (JSON.parse(c.redes) as unknown[]).filter(ehRemoto)
    if (partes.length === 2) {
      const botoes = redes.map((g) => `<a class="b" href="/l/${esc(c.id)}/${g}">Ligar ${NOMES[g]}</a>`).join('')
      return pagina('Ligar contas', `<h1>Olá, ${esc(c.nome)}</h1><p>Liga as tuas contas para a Elite Agency publicar os teus vídeos. Fazes login na própria rede: nunca vemos a tua password.</p>${botoes}<small>Podes desligar quando quiseres nas definições de cada rede. Link válido até ${esc(c.expira.slice(0, 10))}.</small>`)
    }
    const g = partes[2]
    if (!ehRemoto(g) || !redes.includes(g)) return pagina('Rede inválida', '<h1>Rede não incluída neste link</h1>', 400)
    const app = await appDe(env, g)
    if (!app) return pagina('Indisponível', '<h1>Ainda não está pronto</h1><p>Avisa a Elite Agency: falta configurar esta rede.</p>', 503)
    const p = gerarPkce()
    await env.DB.prepare("DELETE FROM login_remoto WHERE expira < ?").bind(new Date(agora).toISOString()).run()
    await env.DB.prepare('INSERT INTO login_remoto (state, convite_id, grupo, verifier, expira) VALUES (?, ?, ?, ?, ?)').bind(p.state, c.id, g, '', new Date(agora + 15 * 60_000).toISOString()).run()
    return Response.redirect(urlAutorizacao(g as Grupo, app, p, redirect(env), false), 302)
  }

  if (u.pathname === '/cb') {
    const state = u.searchParams.get('state') ?? ''
    const l = state ? await env.DB.prepare('SELECT * FROM login_remoto WHERE state = ?').bind(state).first<{ convite_id: string; grupo: string; verifier: string; expira: string }>() : null
    if (!l || Date.parse(l.expira) < agora || !ehRemoto(l.grupo)) return pagina('Login expirado', '<h1>O login expirou</h1><p>Volta ao link e tenta outra vez.</p>', 400)
    // um state serve uma vez
    await env.DB.prepare('DELETE FROM login_remoto WHERE state = ?').bind(state).run()
    const voltar = `<a class="b" href="/l/${esc(l.convite_id)}">Voltar</a>`
    if (u.searchParams.get('error')) return pagina('Cancelado', `<h1>Login cancelado</h1><p>Não ficou nada ligado.</p>${voltar}`)
    const c = await convite(env, l.convite_id, agora)
    const app = await appDe(env, l.grupo)
    const code = u.searchParams.get('code') ?? ''
    if (!c || !app || !code) return pagina('Erro', '<h1>Não foi possível ligar</h1><p>Pede um link novo à Elite Agency.</p>', 400)
    try {
      const t = await trocarCodigo(f, l.grupo, app, code, l.verifier, agora, redirect(env))
      const contas = await descobrirContas(f, l.grupo, t)
      const nomes = Object.values(contas).map((x) => x!.nome).join(', ')
      await env.DB.prepare('INSERT INTO ligacao (convite_id, cliente, carga) VALUES (?, ?, ?)').bind(c.id, c.cliente, await cifrarParaApp(c.chave_publica, JSON.stringify(contas))).run()
      return pagina('Ligado', `<h1>${NOMES[l.grupo]} ligado ✓</h1><p>${esc(nomes)}</p>${voltar}`)
    } catch (e) {
      return pagina('Erro', `<h1>Não foi possível ligar o ${NOMES[l.grupo]}</h1><p>${esc(limparErro(e instanceof Error ? e.message : String(e), code, app.clientSecret))}</p>${voltar}`, 502)
    }
  }
  return null
}

/** Rotas da app (já autenticadas com o Bearer). null = não é uma rota daqui. */
export async function rotasApp(env: Env, req: Request, agora: number): Promise<Response | null> {
  const u = new URL(req.url)
  const partes = u.pathname.split('/').filter(Boolean)

  if (req.method === 'PUT' && partes[0] === 'apps' && partes.length === 2) {
    const g = partes[1]
    if (!ehRemoto(g)) return json({ erro: 'rede inválida' }, 400)
    const b = (await req.json().catch(() => null)) as Partial<AppCred> | null
    if (!b || typeof b.clientId !== 'string' || typeof b.clientSecret !== 'string' || b.clientId.length < 4 || b.clientSecret.length < 4) return json({ erro: 'credenciais inválidas' }, 400)
    const cifrada = await cifrar(env, JSON.stringify({ clientId: b.clientId.slice(0, 300), clientSecret: b.clientSecret.slice(0, 300) }))
    await env.DB.prepare('INSERT INTO app_rede (grupo, cred_cifrada) VALUES (?, ?) ON CONFLICT(grupo) DO UPDATE SET cred_cifrada = excluded.cred_cifrada').bind(g, cifrada).run()
    return json({ ok: true })
  }

  if (req.method === 'POST' && u.pathname === '/convites') {
    const b = (await req.json().catch(() => null)) as { id?: string; cliente?: number; nome?: string; redes?: unknown[]; chavePublica?: string; dias?: number } | null
    const redes = Array.isArray(b?.redes) ? [...new Set(b!.redes.filter(ehRemoto))] : []
    if (!b || !CONVITE_RE.test(b.id ?? '') || !Number.isInteger(b.cliente) || (b.cliente ?? 0) < 1 || typeof b.nome !== 'string' || !b.nome.trim() || !redes.length || typeof b.chavePublica !== 'string' || b.chavePublica.length > 2000) return json({ erro: 'pedido inválido' }, 400)
    try {
      await crypto.subtle.importKey('spki', de64(b.chavePublica), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
    } catch {
      return json({ erro: 'chave pública inválida' }, 400)
    }
    const dias = Math.min(Math.max(Number(b.dias) || 7, 1), MAX_DIAS)
    const expira = new Date(agora + dias * 24 * 3600_000).toISOString()
    await env.DB.prepare('DELETE FROM convite WHERE expira < ?').bind(new Date(agora).toISOString()).run()
    await env.DB.prepare('INSERT INTO convite (id, cliente, nome, redes, chave_publica, expira) VALUES (?, ?, ?, ?, ?, ?)').bind(b.id, b.cliente, b.nome.trim().slice(0, 80), JSON.stringify(redes), b.chavePublica, expira).run()
    return json({ ok: true, url: `${env.URL_PUBLICO.replace(/\/$/, '')}/l/${b.id}`, expira })
  }

  if (req.method === 'DELETE' && partes[0] === 'convites' && partes.length === 2) {
    if (!CONVITE_RE.test(partes[1]!)) return json({ erro: 'id inválido' }, 400)
    await env.DB.prepare('DELETE FROM convite WHERE id = ?').bind(partes[1]).run()
    return json({ ok: true })
  }

  if (req.method === 'GET' && u.pathname === '/ligacoes') {
    const { results } = await env.DB.prepare('SELECT id, cliente, carga FROM ligacao ORDER BY id LIMIT 50').all<{ id: number; cliente: number; carga: string }>()
    return json({ ligacoes: results })
  }

  if (req.method === 'DELETE' && partes[0] === 'ligacoes' && partes.length === 2) {
    const id = Number(partes[1])
    if (!Number.isInteger(id) || id < 1) return json({ erro: 'id inválido' }, 400)
    await env.DB.prepare('DELETE FROM ligacao WHERE id = ?').bind(id).run()
    return json({ ok: true })
  }
  return null
}

export { iguais }
