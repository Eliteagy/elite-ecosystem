import { CAMINHOS, lerEnv } from './segredos'

/**
 * Inbox (Libredesk on 127.0.0.1:9000). Logs in as System with the password from its .env and keeps
 * the session in memory. Writes send the CSRF header Libredesk asks for.
 */
const ORIGEM = process.env['ELITE_INBOX_URL'] ?? 'http://127.0.0.1:9000'
let sessao: { cookie: string; csrf: string } | null = null

/** Session and CSRF cookie values from Set-Cookie headers. */
export function cookiesDe(setCookies: string[]): { cookie: string; csrf: string } | null {
  const v: Record<string, string> = {}
  for (const c of setCookies) {
    const par = c.split(';')[0] ?? ''
    const i = par.indexOf('=')
    if (i > 0) v[par.slice(0, i).trim()] = par.slice(i + 1).trim()
  }
  const s = v['libredesk_session']
  if (!s) return null
  const csrf = v['csrf_token'] ?? ''
  return { cookie: `libredesk_session=${s}${csrf ? `; csrf_token=${csrf}` : ''}`, csrf }
}

async function entrar(): Promise<{ cookie: string; csrf: string }> {
  const password = lerEnv(CAMINHOS.inboxEnv, 'LIBREDESK_SYSTEM_USER_PASSWORD')
  if (!password) throw new Error('Inbox: falta a password do System no .env da Libredesk.')
  const r = await fetch(`${ORIGEM}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'System', password }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  if (!r) throw new Error('Inbox desligada: abre a Elite Ecosystem > Agência > Inbox (ou o Docker Desktop).')
  if (!r.ok) throw new Error(`Inbox: login recusado (HTTP ${r.status}).`)
  const s = cookiesDe(r.headers.getSetCookie())
  if (!s) throw new Error('Inbox: o login não devolveu sessão.')
  return s
}

async function api(caminho: string, corpo?: unknown, tentar = true): Promise<unknown> {
  sessao ??= await entrar()
  const r = await fetch(`${ORIGEM}${caminho}`, {
    method: corpo === undefined ? 'GET' : 'POST',
    headers: {
      Cookie: sessao.cookie,
      ...(corpo === undefined ? {} : { 'Content-Type': 'application/json', 'X-CSRFTOKEN': sessao.csrf }),
    },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    signal: AbortSignal.timeout(20_000),
  })
  if (r.status === 401 && tentar) {
    sessao = null
    return api(caminho, corpo, false)
  }
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>
  if (!r.ok) throw new Error(`Inbox: ${typeof j['message'] === 'string' ? j['message'] : `HTTP ${r.status}`}`)
  return j['data'] ?? j
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')

/** HTML of a message to plain text, short. */
export function semHtml(html: string, max = 2000): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)
}

export async function conversas(o: { estado?: string; limite?: number }) {
  const n = Math.min(Math.max(Math.trunc(Number(o.limite)) || 20, 1), 50)
  const d = (await api(`/api/v1/conversations/all?page=1&page_size=${n}`)) as Record<string, unknown>
  const lista = Array.isArray(d['results']) ? (d['results'] as Record<string, unknown>[]) : []
  return lista
    .filter((c) => !o.estado || txt(c['status'], 30).toLowerCase() === o.estado.toLowerCase())
    .map((c) => {
      const contacto = (c['contact'] ?? {}) as Record<string, unknown>
      return {
        uuid: txt(c['uuid'], 40),
        estado: txt(c['status'], 30),
        canal: txt(c['inbox_channel'] ?? c['inbox_name'], 40),
        assunto: txt(c['subject'], 200),
        contacto: [txt(contacto['first_name'], 60), txt(contacto['last_name'], 60)].filter(Boolean).join(' ') || txt(contacto['email'], 120),
        ultimaMensagem: semHtml(txt(c['last_message'], 4000), 300),
        quando: txt(c['last_message_at'], 40),
      }
    })
}

export async function mensagens(uuid: string) {
  if (!UUID.test(uuid)) throw new Error('Inbox: uuid de conversa inválido.')
  const d = (await api(`/api/v1/conversations/${uuid}/messages?page=1&page_size=30`)) as Record<string, unknown>
  const lista = Array.isArray(d['results']) ? (d['results'] as Record<string, unknown>[]) : Array.isArray(d) ? (d as Record<string, unknown>[]) : []
  return lista.map((m) => ({
    de: txt(m['sender_type'], 20),
    privada: m['private'] === true,
    quando: txt(m['created_at'], 40),
    texto: semHtml(txt(m['content'], 20_000)),
  }))
}

export async function responder(uuid: string, texto: string, nota = false): Promise<void> {
  if (!UUID.test(uuid)) throw new Error('Inbox: uuid de conversa inválido.')
  const t = texto.trim().slice(0, 10_000)
  if (!t) throw new Error('Inbox: mensagem vazia.')
  const html = t.split('\n').map((l) => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`).join('')
  await api(`/api/v1/conversations/${uuid}/messages`, { message: html, private: nota, sender_type: 'agent', attachments: [], to: [], cc: [], bcc: [], mentions: [] })
}
