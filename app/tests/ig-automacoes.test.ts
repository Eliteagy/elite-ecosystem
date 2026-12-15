import Database from 'better-sqlite3'
import { createHmac } from 'node:crypto'
import { beforeEach, describe, expect, it } from 'vitest'
import { SCHEMA, cron, http, type D1Like, type D1Stmt, type Env } from '../agendador/src/nucleo'
import { SCHEMA_IG } from '../agendador/src/ig/motor'
import { SCHEMA_CONVITES } from '../agendador/src/convites'
import { lerEventos } from '../agendador/src/ig/rotas'
import { casaTexto, emailValido, escolherVariante, normalizar, validarRegra } from '../src/shared/ig-automacoes'

function d1(db: Database.Database): D1Like {
  const stmt = (sql: string, args: unknown[] = []): D1Stmt => ({
    bind: (...v) => stmt(sql, v),
    run: async () => ({ meta: { changes: db.prepare(sql).run(...(args as never[])).changes } }),
    first: async <T,>() => (db.prepare(sql).get(...(args as never[])) as T) ?? null,
    all: async <T,>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
  })
  return { prepare: (sql) => stmt(sql) }
}

const AGORA = Date.parse('2026-12-15T12:00:00Z')
const CONTA = '17841400000000001'
const MEDIA = '18000000000000001'
const SEGREDO_APP = 'segredo-da-app-meta'
const auth = { Authorization: 'Bearer s3gredo-teste' }
const pedido = (path: string, init: RequestInit = {}): Request => new Request(`https://ag.test${path}`, init)

/** Meta falsa: grava as chamadas e responde ok (ou com o erro que o teste pedir). */
type Chamada = { url: string; corpo: Record<string, unknown> }
let chamadas: Chamada[]
let segue = true
let falhar: ((url: string) => Response | null) | null = null
const meta = async (url: string, init?: RequestInit): Promise<Response> => {
  const corpo = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
  chamadas.push({ url, corpo })
  const f = falhar?.(url)
  if (f) return f
  if (url.includes('fields=is_user_follow_business')) return new Response(JSON.stringify({ is_user_follow_business: segue }))
  return new Response(JSON.stringify({ id: '1', success: true }))
}

let env: Env
let db: Database.Database
beforeEach(() => {
  db = new Database(':memory:')
  db.exec(SCHEMA)
  db.exec(SCHEMA_IG)
  db.exec(SCHEMA_CONVITES)
  env = { DB: d1(db), SEGREDO: 's3gredo-teste', CHAVE_TOKENS: Buffer.alloc(32, 7).toString('base64'), URL_PUBLICO: 'https://ag.test', IG_APP_SECRET: SEGREDO_APP, IG_VERIFY_TOKEN: 'verifica-123' }
  chamadas = []
  segue = true
  falhar = null
})

const regraBase = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'regra-arroz-01',
  conta: CONTA,
  nome: 'Arroz',
  posts: [MEDIA],
  palavras: ['arroz'],
  respostaPublica: ['Enviei-te DM {nome} 👀'],
  abertura: { texto: 'Obrigado por comentares {nome}!', botao: 'Ok, seguir' },
  passos: [{ tipo: 'link', texto: 'Aqui está o guia', botao: 'Abrir guia', url: 'https://eliteagency.digital/guia' }],
  limiteHora: 60,
  ...extra,
})

async function preparar(extra: Record<string, unknown> = {}): Promise<void> {
  expect((await http(env, pedido('/ig/contas', { method: 'PUT', headers: auth, body: JSON.stringify({ id: CONTA, nome: '@goldrajch_', token: 'TOKEN-PAGINA' }) }), AGORA, meta)).status).toBe(200)
  const r = await http(env, pedido('/ig/regras', { method: 'PUT', headers: auth, body: JSON.stringify(regraBase(extra)) }), AGORA, meta)
  expect(r.status).toBe(200)
  chamadas = [] // ligar a conta já falou com a Meta (Página e subscrição)
}

async function webhook(corpo: unknown, assinatura?: string, agora = AGORA): Promise<Response> {
  const txt = JSON.stringify(corpo)
  const sig = assinatura ?? `sha256=${createHmac('sha256', SEGREDO_APP).update(txt).digest('hex')}`
  return http(env, pedido('/ig/webhook', { method: 'POST', headers: { 'x-hub-signature-256': sig, 'content-type': 'application/json' }, body: txt }), agora, meta)
}
const comentario = (texto: string, id = '17900000000000001', de = '9001', media = MEDIA): unknown => ({
  object: 'instagram',
  entry: [{ id: CONTA, time: 1, changes: [{ field: 'comments', value: { id, text: texto, from: { id: de, username: 'ana' }, media: { id: media } } }] }],
})
const clique = (payload: string, de = '555'): unknown => ({ object: 'instagram', entry: [{ id: CONTA, messaging: [{ sender: { id: de }, recipient: { id: CONTA }, postback: { payload } }] }] })
const texto = (t: string, de = '555'): unknown => ({ object: 'instagram', entry: [{ id: CONTA, messaging: [{ sender: { id: de }, recipient: { id: CONTA }, message: { mid: 'm1', text: t } }] }] })
const disparo = (): Record<string, unknown> => db.prepare('SELECT * FROM ig_disparo').get() as Record<string, unknown>
const payloadDe = (c: Chamada): string => {
  const m = c.corpo['message'] as { attachment: { payload: { buttons: Array<{ payload?: string }> } } }
  return m.attachment.payload.buttons[0]!.payload!
}

describe('regras (puro)', () => {
  it('casa a palavra sem acentos nem maiúsculas, e só a palavra inteira no modo palavra', () => {
    expect(normalizar('  ARRÓZ!!! 🍚 ')).toBe('arroz')
    expect(casaTexto('Quero ARRÓZ por favor', ['arroz'], 'palavra')).toBe(true)
    expect(casaTexto('arrozal', ['arroz'], 'palavra')).toBe(false)
    expect(casaTexto('arrozal', ['arroz'], 'contem')).toBe(true)
    expect(casaTexto('guia grátis', ['guia gratis'], 'palavra')).toBe(true)
    expect(casaTexto('', ['arroz'], 'palavra')).toBe(false)
  })
  it('valida e limpa a regra, com erros em PT-PT', () => {
    expect(validarRegra(regraBase()).ok).toBe(true)
    const semPalavra = validarRegra(regraBase({ palavras: ['  ', '!!'] }))
    expect(semPalavra.ok ? '' : semPalavra.erro).toMatch(/palavra-chave/)
    const linkMau = validarRegra(regraBase({ passos: [{ tipo: 'link', texto: 'x', botao: 'y', url: 'javascript:alert(1)' }] }))
    expect(linkMau.ok ? '' : linkMau.erro).toMatch(/https/)
    const r = validarRegra(regraBase({ limiteHora: 99999 }))
    expect(r.ok && r.valor.limiteHora).toBe(200)
  })
  it('email e variante', () => {
    expect(emailValido(' Ana@Gmail.com ')).toBe('ana@gmail.com')
    expect(emailValido('ana@gmail')).toBeNull()
    expect(emailValido('olá tudo bem')).toBeNull()
    expect(escolherVariante(['a', 'b', 'c'], 'x1')).toBe(escolherVariante(['a', 'b', 'c'], 'x1'))
  })
})

describe('webhook', () => {
  it('verificação só com o verify token certo', async () => {
    const ok = await http(env, pedido('/ig/webhook?hub.mode=subscribe&hub.verify_token=verifica-123&hub.challenge=abc'), AGORA, meta)
    expect(await ok.text()).toBe('abc')
    expect((await http(env, pedido('/ig/webhook?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=abc'), AGORA, meta)).status).toBe(403)
  })
  it('recusa assinatura inválida e não toca na Meta', async () => {
    await preparar()
    expect((await webhook(comentario('arroz'), 'sha256=00')).status).toBe(403)
    expect(chamadas.filter((c) => c.url.includes('/messages'))).toHaveLength(0)
    expect(db.prepare('SELECT COUNT(*) AS n FROM ig_disparo').get()).toEqual({ n: 0 })
  })
  it('ignora ecos das nossas mensagens', () => {
    const e = lerEventos({ entry: [{ id: CONTA, messaging: [{ sender: { id: CONTA }, recipient: { id: '555' }, message: { text: 'oi', is_echo: true } }] }] })
    expect(e.mensagens).toHaveLength(0)
  })
  it('App Secret enviado pela app (sem secret no Worker) valida a assinatura', async () => {
    const outro = 'a'.repeat(32)
    env.IG_APP_SECRET = undefined
    expect((await http(env, pedido('/ig/app', { method: 'PUT', headers: auth, body: JSON.stringify({ segredo: 'curto' }) }), AGORA, meta)).status).toBe(400)
    expect((await http(env, pedido('/ig/app', { method: 'PUT', headers: auth, body: JSON.stringify({ segredo: outro }) }), AGORA, meta)).status).toBe(200)
    expect(JSON.stringify(db.prepare('SELECT * FROM app_rede').all())).not.toContain(outro)
    const txt = JSON.stringify(comentario('olá'))
    const ok = await http(env, pedido('/ig/webhook', { method: 'POST', headers: { 'x-hub-signature-256': `sha256=${createHmac('sha256', outro).update(txt).digest('hex')}` }, body: txt }), AGORA, meta)
    expect(ok.status).toBe(200)
    expect((await webhook(comentario('olá'))).status).toBe(403) // assinado com o segredo antigo
  })
  it('ligar conta sem Página descobre-a pelo token e subscreve-a', async () => {
    const r = await http(env, pedido('/ig/contas', { method: 'PUT', headers: auth, body: JSON.stringify({ id: CONTA, nome: '@x', token: 'TOKEN-PAGINA' }) }), AGORA, async (u, i) => {
      if (u.includes('/me?fields=id')) return new Response(JSON.stringify({ id: '1122334455' }))
      return meta(u, i)
    })
    expect(r.status).toBe(200)
    expect(chamadas.some((c) => c.url.includes('/1122334455/subscribed_apps'))).toBe(true)
  })
  it('rotas da app exigem o segredo', async () => {
    expect((await http(env, pedido('/ig/regras'), AGORA, meta)).status).toBe(401)
  })
})

describe('fluxo completo', () => {
  it('comentário → resposta pública + DM com botão; repetido não dispara outra vez', async () => {
    await preparar()
    expect((await webhook(comentario('Arroz! 🙌'))).status).toBe(200)
    const dm = chamadas.find((c) => c.url.endsWith(`/${CONTA}/messages`))!
    expect(dm.corpo['recipient']).toEqual({ comment_id: '17900000000000001' })
    expect(JSON.stringify(dm.corpo)).toContain('Obrigado por comentares @ana!')
    expect(chamadas.find((c) => c.url.includes('/17900000000000001/replies'))!.corpo['message']).toBe('Enviei-te DM @ana 👀')
    expect(disparo()['estado']).toBe('aberto')

    chamadas = []
    await webhook(comentario('arroz'))  // a Meta repete o mesmo webhook
    await webhook(comentario('arroz outra vez', '17900000000000002')) // a mesma pessoa comenta de novo
    expect(chamadas).toHaveLength(0)
  })

  it('não dispara sem a palavra, noutro post ou em comentários da própria conta', async () => {
    await preparar()
    await webhook(comentario('que bom'))
    await webhook(comentario('arroz', '17900000000000003', '9001', '18000000000000999'))
    await webhook(comentario('arroz', '17900000000000004', CONTA))
    expect(chamadas).toHaveLength(0)
  })

  it('seguir obrigatório + email + passos, até ao fim e ao lead', async () => {
    await preparar({ seguirObrigatorio: true, pedirEmail: true, passos: [{ tipo: 'botao', texto: 'Pronto?', botao: 'Sim' }, { tipo: 'link', texto: 'Toma', botao: 'Abrir', url: 'https://x.pt/g' }] })
    await webhook(comentario('arroz'))
    const abrir = payloadDe(chamadas.find((c) => c.url.endsWith('/messages'))!)
    expect(abrir).toMatch(/^ig:[0-9a-f]{24}:abrir$/)

    // não segue → pede para seguir
    segue = false
    chamadas = []
    await webhook(clique(abrir))
    expect(disparo()['estado']).toBe('seguir')
    expect((chamadas.at(-1)!.corpo['recipient'] as { id: string }).id).toBe('555')

    // já segue → pede email
    segue = true
    await webhook(clique(abrir))
    expect(disparo()['estado']).toBe('email')

    // email mau → pede outra vez; bom → passo com botão
    chamadas = []
    await webhook(texto('não tenho'))
    expect(JSON.stringify(chamadas.at(-1)!.corpo)).toContain('não parece certo')
    expect(disparo()['estado']).toBe('email')
    await webhook(texto('Ana@Gmail.com'))
    expect(disparo()['email']).toBe('ana@gmail.com')
    expect(disparo()['estado']).toBe('passos')

    // clique no botão do passo → link → fim
    const p1 = payloadDe(chamadas.at(-1)!)
    expect(p1).toBe(abrir.replace(':abrir', ':p1'))
    chamadas = []
    await webhook(clique(p1))
    expect(disparo()['estado']).toBe('fim')
    expect(JSON.stringify(chamadas.at(-1)!.corpo)).toContain('https://x.pt/g')

    const leads = (await (await http(env, pedido('/ig/leads', { headers: auth }), AGORA, meta)).json()) as { leads: Array<{ email: string }> }
    expect(leads.leads[0]!.email).toBe('ana@gmail.com')
  })

  it('o botão de outra pessoa não avança o fluxo', async () => {
    await preparar()
    await webhook(comentario('arroz'))
    const abrir = payloadDe(chamadas.find((c) => c.url.endsWith('/messages'))!)
    await webhook(clique(abrir, '555'))
    expect(disparo()['estado']).toBe('fim')
    chamadas = []
    await webhook(clique(abrir, '777'))
    expect(chamadas).toHaveLength(0)
  })

  it('limite por hora: o excesso fica na fila e o cron envia depois', async () => {
    await preparar({ limiteHora: 1 })
    await webhook(comentario('arroz', '17900000000000010', '9001'))
    await webhook(comentario('arroz', '17900000000000011', '9002'))
    const estados = () => (db.prepare('SELECT estado FROM ig_disparo ORDER BY criado_em, pessoa').all() as Array<{ estado: string }>).map((r) => r.estado)
    expect(estados()).toEqual(['aberto', 'fila'])
    await cron(env, meta, AGORA + 61 * 60_000)
    expect(estados()).toEqual(['aberto', 'aberto'])
  })

  it('token morto: conta passa a religar e o disparo fica na fila com o erro, sem o token', async () => {
    await preparar()
    falhar = (u) => (u.endsWith('/messages') ? new Response(JSON.stringify({ error: { message: 'Error validating access token TOKEN-PAGINA', code: 190 } }), { status: 401 }) : null)
    await webhook(comentario('arroz'))
    expect(disparo()['estado']).toBe('fila')
    expect(String(disparo()['erro'])).not.toContain('TOKEN-PAGINA')
    expect(db.prepare('SELECT estado FROM ig_conta').get()).toEqual({ estado: 'religar' })
  })

  it('passados 7 dias a fila expira', async () => {
    await preparar({ limiteHora: 1 })
    await webhook(comentario('arroz', '17900000000000020', '9001'))
    await webhook(comentario('arroz', '17900000000000021', '9002'))
    await cron(env, meta, AGORA + 8 * 24 * 3600_000)
    expect((db.prepare("SELECT estado FROM ig_disparo WHERE pessoa = '9002'").get() as { estado: string }).estado).toBe('expirado')
  })
})
