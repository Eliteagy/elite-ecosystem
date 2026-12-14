import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it } from 'vitest'
import { SCHEMA, http, type D1Like, type D1Stmt, type Env, type R2Like } from '../agendador/src/nucleo'
import { SCHEMA_CONVITES, cifrarParaApp } from '../agendador/src/convites'
import { contasValidas, decifrarDoWorker, gerarChaves } from '../src/main/publicar/convites'
import { SqliteRepo } from '../src/main/db/sqlite'
import { registarPublicar } from '../src/main/publicar/servico'
import type { Fetcher } from '../src/main/publicar/oauth'
import type { EventoPublicar } from '../src/shared/publicar'

function d1(db: Database.Database): D1Like {
  const stmt = (sql: string, args: unknown[] = []): D1Stmt => ({
    bind: (...v) => stmt(sql, v),
    run: async () => ({ meta: { changes: db.prepare(sql).run(...(args as never[])).changes } }),
    first: async <T,>() => (db.prepare(sql).get(...(args as never[])) as T) ?? null,
    all: async <T,>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
  })
  return { prepare: (sql) => stmt(sql) }
}
const semR2 = {} as R2Like
const AGORA = Date.parse('2026-12-14T10:00:00Z')
const auth = { Authorization: 'Bearer s3gredo-teste-com-mais-de-20' }
const pedido = (path: string, init: RequestInit = {}): Request => new Request(`https://ag.test${path}`, init)
const j = (v: unknown, status = 200): Response => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } })
let env: Env
let db: Database.Database
const chaves = gerarChaves()
const ID = 'a'.repeat(43)

/** TikTok falso: token + perfil. */
const tiktok: Fetcher = async (url) => {
  if (url.includes('/oauth/token/')) return j({ access_token: 'TOKEN-CLIENTE', refresh_token: 'R', expires_in: 86400, open_id: 'oid' })
  if (url.includes('/user/info/')) return j({ data: { user: { open_id: 'oid', display_name: 'Conta Teste' } } })
  return j({ error: 'sem rota' }, 404)
}

beforeEach(() => {
  db = new Database(':memory:')
  db.exec(SCHEMA)
  db.exec(SCHEMA_CONVITES)
  env = { DB: d1(db), VIDEOS: semR2, SEGREDO: auth.Authorization.slice(7), CHAVE_TOKENS: Buffer.alloc(32, 7).toString('base64'), URL_PUBLICO: 'https://ag.test' }
})

async function convidar(nome = 'Imobiliária Teste', redes = ['tiktok']): Promise<Response> {
  await http(env, pedido('/apps/tiktok', { method: 'PUT', headers: auth, body: JSON.stringify({ clientId: 'ck-123', clientSecret: 'SEGREDO-APP' }) }), AGORA)
  return http(env, pedido('/convites', { method: 'POST', headers: auth, body: JSON.stringify({ id: ID, cliente: 4, nome, redes, chavePublica: chaves.publica }) }), AGORA)
}

describe('link de ligação (Worker)', () => {
  it('cliente abre o link, faz login no TikTok e a conta chega cifrada só para a app', async () => {
    const r = (await (await convidar()).json()) as { url: string }
    expect(r.url).toBe(`https://ag.test/l/${ID}`)
    expect(await (await http(env, pedido(`/l/${ID}`), AGORA)).text()).toContain('Ligar TikTok')
    const ir = await http(env, pedido(`/l/${ID}/tiktok`), AGORA)
    expect(ir.status).toBe(302)
    const destino = new URL(ir.headers.get('location')!)
    expect(destino.searchParams.get('redirect_uri')).toBe('https://ag.test/cb')
    expect(destino.searchParams.get('code_challenge')).toBeNull()
    const state = destino.searchParams.get('state')!
    const cb = await http(env, pedido(`/cb?code=CODIGO&state=${state}`), AGORA, tiktok)
    expect(cb.status).toBe(200)
    expect(await cb.text()).toContain('Conta Teste')
    // o state só serve uma vez
    expect((await http(env, pedido(`/cb?code=CODIGO&state=${state}`), AGORA, tiktok)).status).toBe(400)
    // nada em claro na base de dados do Worker
    expect(JSON.stringify(db.prepare('SELECT * FROM ligacao').all())).not.toContain('TOKEN-CLIENTE')
    expect(JSON.stringify(db.prepare('SELECT * FROM app_rede').all())).not.toContain('SEGREDO-APP')
    const l = (await (await http(env, pedido('/ligacoes', { headers: auth }), AGORA)).json()) as { ligacoes: Array<{ id: number; cliente: number; carga: string }> }
    expect(l.ligacoes[0]!.cliente).toBe(4)
    const contas = contasValidas(decifrarDoWorker(chaves.privada, l.ligacoes[0]!.carga))
    expect(contas.tiktok).toMatchObject({ token: 'TOKEN-CLIENTE', refresh: 'R', alvo: 'oid', nome: 'Conta Teste' })
    await http(env, pedido(`/ligacoes/${l.ligacoes[0]!.id}`, { method: 'DELETE', headers: auth }), AGORA)
    expect(db.prepare('SELECT COUNT(*) AS n FROM ligacao').get()).toEqual({ n: 0 })
  })

  it('rotas da app pedem o Bearer; link expirado e rede fora do convite são recusados', async () => {
    await convidar()
    expect((await http(env, pedido('/ligacoes'), AGORA)).status).toBe(401)
    expect((await http(env, pedido(`/l/${ID}/linkedin`), AGORA)).status).toBe(400)
    expect((await http(env, pedido(`/l/${ID}`), AGORA + 8 * 24 * 3600_000)).status).toBe(404)
    expect((await http(env, pedido('/cb?code=x&state=inventado'), AGORA)).status).toBe(400)
  })

  it('o nome do cliente é escapado na página', async () => {
    await convidar('<script>alert(1)</script>')
    const t = await (await http(env, pedido(`/l/${ID}`), AGORA)).text()
    expect(t).not.toContain('<script>alert')
    expect(t).toContain('&lt;script&gt;')
  })

  it('login cancelado pelo cliente não liga nada', async () => {
    await convidar()
    const state = new URL((await http(env, pedido(`/l/${ID}/tiktok`), AGORA)).headers.get('location')!).searchParams.get('state')!
    expect(await (await http(env, pedido(`/cb?error=access_denied&state=${state}`), AGORA)).text()).toContain('cancelado')
    expect(db.prepare('SELECT COUNT(*) AS n FROM ligacao').get()).toEqual({ n: 0 })
  })
})

describe('link de ligação (app)', () => {
  it('contasValidas ignora redes fora do link e contas mal formadas', () => {
    const c = contasValidas(JSON.stringify({ tiktok: { token: 't', alvo: 'a', nome: 'n' }, instagram: { token: 't', alvo: 'a', nome: 'n' }, linkedin: { token: '', alvo: 'a', nome: 'n' } }))
    expect(Object.keys(c)).toEqual(['tiktok'])
  })

  it('cria o link e guarda no cofre as contas que o cliente ligou', async () => {
    const repo = new SqliteRepo(':memory:')
    repo.migrar()
    const cofre = (t: string): string => Buffer.from(`X${t}`).toString('base64')
    const descofre = (b64: string): string => Buffer.from(b64, 'base64').toString().slice(1)
    repo.gravarConfig('pub_agendador', cofre(JSON.stringify({ url: 'https://ag.test', segredo: auth.Authorization.slice(7), prefixo: 'abc123' })))
    repo.gravarConfig('pub_app_tiktok', cofre(JSON.stringify({ clientId: 'ck-123', clientSecret: 'SEGREDO-APP' })))
    const handlers = new Map<string, (...a: unknown[]) => unknown>()
    const eventos: EventoPublicar[] = []
    // a "nuvem" é o próprio Worker em memória
    const f: Fetcher = async (url, init) => http(env, new Request(url, init), AGORA, tiktok)
    const s = registarPublicar({
      ipcMain: { handle: (c: string, h: (...a: unknown[]) => unknown) => handlers.set(c, h) } as never,
      db: repo.conexao,
      lerConfig: (c) => repo.lerConfig(c),
      gravarConfig: (c, v) => repo.gravarConfig(c, v),
      cofre: { disponivel: async () => true, cifrar: async (t) => Buffer.from(`X${t}`), decifrar: async (b) => b.toString().slice(1) },
      fetcher: f,
      chaveGemini: async () => null,
      abrirBrowser: async () => {},
      escolherFicheiro: async () => null,
      emitir: (e) => eventos.push(e),
      esperar: async () => {},
      agora: () => AGORA,
    })
    const chamar = (c: string, ...a: unknown[]): Promise<unknown> => Promise.resolve(handlers.get(c)!({}, ...a))
    const cli = (await chamar('publicar:criarCliente', 'Conta Teste')) as { id: number }
    await expect(chamar('publicar:linkCliente', cli.id, ['instagram'])).rejects.toThrow(/TikTok, LinkedIn e Pinterest/)
    await expect(chamar('publicar:linkCliente', 0, ['tiktok'])).rejects.toThrow(/clientes/)
    const link = (await chamar('publicar:linkCliente', cli.id, ['tiktok', 'linkedin'].slice(0, 1))) as { url: string }
    expect(link.url).toMatch(/^https:\/\/ag\.test\/l\/[\w-]{43}$/)
    expect(descofre(repo.lerConfig('pub_convite_chaves')!)).toContain('PRIVATE KEY')
    // cliente faz login
    const id = link.url.split('/').pop()!
    const state = new URL((await http(env, pedido(`/l/${id}/tiktok`), AGORA)).headers.get('location')!).searchParams.get('state')!
    expect((await http(env, pedido(`/cb?code=C&state=${state}`), AGORA, tiktok)).status).toBe(200)
    await s.processarAgendadas()
    const est = (await chamar('publicar:redes', cli.id)) as Array<{ rede: string; ligada: boolean; conta: string | null }>
    expect(est.find((e) => e.rede === 'tiktok')).toMatchObject({ ligada: true, conta: 'Conta Teste' })
    expect(eventos).toContainEqual({ tipo: 'ligacao', clienteId: cli.id, redes: ['tiktok'] })
    expect(db.prepare('SELECT COUNT(*) AS n FROM ligacao').get()).toEqual({ n: 0 })
    s.parar()
  })
})


describe('agendador sem R2', () => {
  it('serve o link dos clientes e recusa vídeos com 503', async () => {
    const semVideos: Env = { ...env, VIDEOS: undefined }
    expect((await http(semVideos, pedido('/video/video-0001', { method: 'PUT', headers: { ...auth, 'content-length': '10' }, body: new Uint8Array(10) }), AGORA)).status).toBe(503)
    expect((await http(semVideos, pedido('/saude', { headers: auth }), AGORA)).status).toBe(200)
  })
})
