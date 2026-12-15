// Rotas HTTP das automações Instagram.
// Públicas: /ig/webhook (a Meta chama; GET = verificação, POST = eventos com assinatura X-Hub-Signature-256).
// Da app (Bearer SEGREDO): contas, regras, disparos e leads.
import { ID_REGRA_RE, validarRegra } from '../../../src/shared/ig-automacoes'
import { cifrar, decifrar, GRAPH, iguais, type Env, type Fetcher } from '../nucleo'
import { subscreverPagina } from './graph'
import { aoComentario, aoMensagem, type Comentario, type Mensagem } from './motor'

const MAX_CORPO = 256 * 1024
const ID_META_RE = /^\d{5,30}$/
const resp = (v: unknown, status = 200): Response => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
const s = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const enc = new TextEncoder()

export async function assinaturaMeta(segredo: string, corpo: string, cabecalho: string): Promise<boolean> {
  if (!segredo || !cabecalho.startsWith('sha256=')) return false
  const k = await crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const hex = [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(corpo)))].map((b) => b.toString(16).padStart(2, '0')).join('')
  return iguais(`sha256=${hex}`, cabecalho.toLowerCase())
}

/** App Secret da Meta: o secret do Worker, ou o que a app enviou (guardado cifrado no D1). */
async function segredoApp(env: Env): Promise<string> {
  if (env.IG_APP_SECRET) return env.IG_APP_SECRET
  const r = await env.DB.prepare("SELECT cred_cifrada FROM app_rede WHERE grupo = 'ig_meta'").first<{ cred_cifrada: string }>()
  if (!r) return ''
  try {
    return s(JSON.parse(await decifrar(env, r.cred_cifrada))['segredo'])
  } catch {
    return ''
  }
}

/** Tira os eventos que interessam do corpo do webhook (o resto é ignorado). */
export function lerEventos(corpo: unknown): { comentarios: Comentario[]; mensagens: Mensagem[] } {
  const comentarios: Comentario[] = []
  const mensagens: Mensagem[] = []
  const entradas = Array.isArray(obj(corpo)['entry']) ? (obj(corpo)['entry'] as unknown[]).slice(0, 50) : []
  for (const e of entradas) {
    const conta = s(obj(e)['id'])
    for (const ch of Array.isArray(obj(e)['changes']) ? (obj(e)['changes'] as unknown[]).slice(0, 50) : []) {
      if (obj(ch)['field'] !== 'comments') continue
      const v = obj(obj(ch)['value'])
      const c = { conta, id: s(v['id']), texto: s(v['text']).slice(0, 2200), media: s(obj(v['media'])['id']), de: s(obj(v['from'])['id']), nome: s(obj(v['from'])['username']) }
      if (ID_META_RE.test(c.conta) && ID_META_RE.test(c.id) && ID_META_RE.test(c.media) && c.de) comentarios.push(c)
    }
    for (const m of Array.isArray(obj(e)['messaging']) ? (obj(e)['messaging'] as unknown[]).slice(0, 50) : []) {
      const msg = obj(obj(m)['message'])
      if (msg['is_echo'] === true) continue // as nossas próprias mensagens
      const de = s(obj(obj(m)['sender'])['id'])
      const para = s(obj(obj(m)['recipient'])['id']) || conta
      const pl = s(obj(obj(m)['postback'])['payload']) || s(obj(msg['quick_reply'])['payload'])
      const texto = s(msg['text']).slice(0, 500)
      if (de && ID_META_RE.test(para) && (pl || texto)) mensagens.push({ conta: para, de, ...(pl ? { payload: pl } : { texto }) })
    }
  }
  return { comentarios, mensagens }
}

/** Rotas públicas: só o webhook. Devolve null se o pedido não é para aqui. */
export async function rotasIgPublicas(env: Env, req: Request, agora: number, f: Fetcher): Promise<Response | null> {
  const u = new URL(req.url)
  if (u.pathname !== '/ig/webhook') return null
  if (req.method === 'GET') {
    const ok = u.searchParams.get('hub.mode') === 'subscribe' && !!env.IG_VERIFY_TOKEN && iguais(u.searchParams.get('hub.verify_token') ?? '', env.IG_VERIFY_TOKEN)
    return ok ? new Response(u.searchParams.get('hub.challenge') ?? '', { headers: { 'Content-Type': 'text/plain' } }) : new Response('forbidden', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 })
  if (Number(req.headers.get('content-length') ?? 0) > MAX_CORPO) return new Response('too large', { status: 413 })
  const corpo = await req.text()
  if (corpo.length > MAX_CORPO || !(await assinaturaMeta(await segredoApp(env), corpo, req.headers.get('x-hub-signature-256') ?? ''))) return new Response('forbidden', { status: 403 })
  let dados: unknown
  try {
    dados = JSON.parse(corpo)
  } catch {
    return new Response('bad request', { status: 400 })
  }
  const { comentarios, mensagens } = lerEventos(dados)
  // um evento que falha não impede os outros nem faz a Meta repetir tudo (a fila do cron trata das falhas)
  for (const c of comentarios) await aoComentario(env, f, c, agora).catch(() => null)
  for (const m of mensagens) await aoMensagem(env, f, m, agora).catch(() => null)
  return new Response('ok')
}

/** Rotas da app (já autenticadas pelo chamador). */
export async function rotasIgApp(env: Env, req: Request, agora: number, f: Fetcher): Promise<Response | null> {
  const u = new URL(req.url)
  const p = u.pathname.split('/').filter(Boolean)
  if (p[0] !== 'ig') return null

  if (req.method === 'PUT' && p[1] === 'app' && p.length === 2) {
    const segredo = s(obj(await req.json().catch(() => null))['segredo'])
    if (!/^[0-9a-f]{32}$/i.test(segredo)) return resp({ erro: 'App Secret da Meta inválido (32 caracteres hexadecimais).' }, 400)
    await env.DB.prepare("INSERT INTO app_rede (grupo, cred_cifrada) VALUES ('ig_meta', ?) ON CONFLICT(grupo) DO UPDATE SET cred_cifrada = excluded.cred_cifrada").bind(await cifrar(env, JSON.stringify({ segredo }))).run()
    return resp({ ok: true })
  }

  if (p[1] === 'contas') {
    if (req.method === 'GET' && p.length === 2) {
      const { results } = await env.DB.prepare('SELECT id, nome, cliente, estado, erro, atualizado_em FROM ig_conta ORDER BY nome').all()
      return resp({ contas: results })
    }
    if (req.method === 'PUT' && p.length === 2) {
      const b = obj(await req.json().catch(() => null))
      const id = s(b['id'])
      const token = s(b['token'])
      let pagina = s(b['pagina'])
      if (!ID_META_RE.test(id) || !token || token.length > 1000 || (pagina && !ID_META_RE.test(pagina))) return resp({ erro: 'conta inválida' }, 400)
      // sem a Página subscrita, os cliques nos botões e os emails não chegam ao webhook
      let aviso: string | null = null
      // o token guardado é o da Página: /me devolve o id dela
      if (!pagina && token) {
        const me = obj(await f(`${GRAPH}/me?fields=id`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json()).catch(() => ({})))
        pagina = ID_META_RE.test(s(me['id'])) ? s(me['id']) : ''
        if (!pagina) aviso = 'Não consegui ver a Página do Facebook desta conta: volta a Ligar o Instagram.'
      }
      if (pagina) await subscreverPagina(f, token, pagina).catch((e: unknown) => (aviso = e instanceof Error ? e.message : String(e)))
      await env.DB.prepare(
        "INSERT INTO ig_conta (id, nome, cliente, token_cifrado, estado, erro, atualizado_em) VALUES (?, ?, ?, ?, 'ok', NULL, ?) ON CONFLICT(id) DO UPDATE SET nome = excluded.nome, cliente = excluded.cliente, token_cifrado = excluded.token_cifrado, estado = 'ok', erro = NULL, atualizado_em = excluded.atualizado_em",
      )
        .bind(id, s(b['nome']).slice(0, 80) || id, s(b['cliente']).slice(0, 80), await cifrar(env, JSON.stringify({ token })), new Date(agora).toISOString())
        .run()
      return resp({ ok: true, aviso })
    }
    if (req.method === 'DELETE' && p.length === 3 && ID_META_RE.test(p[2]!)) {
      await env.DB.prepare("UPDATE ig_regra SET ativa = 0 WHERE conta = ?").bind(p[2]).run()
      await env.DB.prepare('DELETE FROM ig_conta WHERE id = ?').bind(p[2]).run()
      return resp({ ok: true })
    }
  }

  if (p[1] === 'regras') {
    if (req.method === 'GET' && p.length === 2) {
      const { results } = await env.DB.prepare(
        `SELECT r.dados, r.ativa,
          (SELECT COUNT(*) FROM ig_disparo d WHERE d.regra = r.id) AS comentarios,
          (SELECT COUNT(*) FROM ig_disparo d WHERE d.regra = r.id AND d.enviado_em IS NOT NULL) AS dms,
          (SELECT COUNT(*) FROM ig_disparo d WHERE d.regra = r.id AND d.igsid IS NOT NULL) AS cliques,
          (SELECT COUNT(*) FROM ig_disparo d WHERE d.regra = r.id AND d.email IS NOT NULL) AS emails,
          (SELECT COUNT(*) FROM ig_disparo d WHERE d.regra = r.id AND d.estado = 'fim') AS concluidos,
          (SELECT COUNT(*) FROM ig_disparo d WHERE d.regra = r.id AND d.estado = 'fila') AS fila
        FROM ig_regra r ORDER BY r.atualizado_em DESC`,
      ).all<{ dados: string; ativa: number; comentarios: number; dms: number; cliques: number; emails: number; concluidos: number; fila: number }>()
      return resp({ regras: results.map(({ dados, ativa, ...n }) => ({ ...JSON.parse(dados), ativa: ativa === 1, numeros: n })) })
    }
    if (req.method === 'PUT' && p.length === 2) {
      const v = validarRegra(await req.json().catch(() => null))
      if (!v.ok) return resp({ erro: v.erro }, 400)
      const conta = await env.DB.prepare('SELECT id FROM ig_conta WHERE id = ?').bind(v.valor.conta).first()
      if (!conta) return resp({ erro: 'Esta conta ainda não está ligada às automações.' }, 400)
      await env.DB.prepare(
        'INSERT INTO ig_regra (id, conta, dados, ativa, atualizado_em) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET conta = excluded.conta, dados = excluded.dados, ativa = excluded.ativa, atualizado_em = excluded.atualizado_em',
      )
        .bind(v.valor.id, v.valor.conta, JSON.stringify(v.valor), v.valor.ativa ? 1 : 0, new Date(agora).toISOString())
        .run()
      return resp({ ok: true, regra: v.valor })
    }
    if (req.method === 'DELETE' && p.length === 3 && ID_REGRA_RE.test(p[2]!)) {
      await env.DB.prepare('DELETE FROM ig_regra WHERE id = ?').bind(p[2]).run()
      return resp({ ok: true })
    }
  }

  if (req.method === 'GET' && p[1] === 'disparos' && p.length === 2) {
    const regra = u.searchParams.get('regra') ?? ''
    if (regra && !ID_REGRA_RE.test(regra)) return resp({ erro: 'regra inválida' }, 400)
    const limite = Math.min(200, Math.max(1, Number(u.searchParams.get('limite')) || 50))
    const sql = `SELECT id, regra, conta, media, nome, texto, estado, passo, email, erro, criado_em, enviado_em, atualizado_em FROM ig_disparo ${regra ? 'WHERE regra = ?' : ''} ORDER BY criado_em DESC LIMIT ${limite}`
    const st = env.DB.prepare(sql)
    const { results } = await (regra ? st.bind(regra) : st).all()
    return resp({ disparos: results })
  }

  // leads para o CRM: quem deu email ou chegou ao fim, desde uma data
  if (req.method === 'GET' && p[1] === 'leads' && p.length === 2) {
    const desde = Date.parse(u.searchParams.get('desde') ?? '1970-01-01')
    if (Number.isNaN(desde)) return resp({ erro: 'data inválida' }, 400)
    const { results } = await env.DB.prepare(
      "SELECT id, regra, conta, media, nome, email, estado, atualizado_em FROM ig_disparo WHERE (email IS NOT NULL OR estado = 'fim') AND atualizado_em > ? ORDER BY atualizado_em LIMIT 500",
    )
      .bind(new Date(desde).toISOString())
      .all()
    return resp({ leads: results })
  }

  return resp({ erro: 'not found' }, 404)
}
