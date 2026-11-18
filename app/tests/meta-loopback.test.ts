import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
import { abrirLoopback } from '../src/main/meta/login-loopback'
import { gerarPkce, redirectLoopback, urlAutorizacao, type LeituraRedirect } from '../src/main/meta/login'

const get = (porta: number, caminho: string): Promise<{ status: number; corpo: string }> =>
  new Promise((resolve, reject) => {
    const r = request({ host: '127.0.0.1', port: porta, path: caminho, method: 'GET' }, (res) => {
      let b = ''
      res.on('data', (c) => (b += String(c)))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: b }))
    })
    r.on('error', reject)
    r.end()
  })
const cedo = (): Promise<void> => new Promise((r) => setTimeout(r, 15))

/** Arranca o loopback com a porta efemera e devolve tudo o que o teste precisa. */
async function arrancar(extra: { limiteMs?: number; lang?: 'pt' | 'en' } = {}) {
  const pkce = gerarPkce()
  let endereco!: AddressInfo
  let urlAberto = ''
  let acabou: (LeituraRedirect & { redirectUri: string }) | null = null
  const fluxo = abrirLoopback((ru) => urlAutorizacao(pkce, ru), pkce.state, {
    portas: [0],
    limiteMs: extra.limiteMs,
    lang: extra.lang,
    aoEscutar: (a) => { endereco = a },
    abrir: (u) => { urlAberto = u },
  }).then((r) => (acabou = r))
  while (!urlAberto) await cedo()
  const porta = endereco.port
  return { pkce, endereco, porta, urlAberto, fluxo, acabou: () => acabou }
}

describe('login por loopback (RFC 8252)', () => {
  it('so escuta em 127.0.0.1 e o redirect_uri do dialogo e http://localhost:<porta>/fb', async () => {
    const t = await arrancar()
    expect(t.endereco.address).toBe('127.0.0.1')
    const u = new URL(t.urlAberto)
    expect(u.searchParams.get('redirect_uri')).toBe(redirectLoopback(t.porta))
    expect(t.urlAberto).not.toMatch(/client_secret/i)
    await get(t.porta, `/fb?code=c1&state=${encodeURIComponent(t.pkce.state)}`)
    await t.fluxo
  })

  it('state errado responde 400 e NAO fecha o fluxo (nem com error= forjado); o certo continua a valer', async () => {
    const t = await arrancar()
    expect((await get(t.porta, '/fb?code=roubado&state=errado')).status).toBe(400)
    expect((await get(t.porta, '/fb?error=access_denied&state=errado')).status).toBe(400)
    expect((await get(t.porta, '/fb?code=sem-state')).status).toBe(400)
    await cedo()
    expect(t.acabou()).toBeNull()
    const ok = await get(t.porta, `/fb?code=bom&state=${encodeURIComponent(t.pkce.state)}`)
    expect(ok.status).toBe(200)
    await t.fluxo
    expect(t.acabou()).toMatchObject({ ok: true, code: 'bom' })
  })

  it('qualquer caminho que nao seja /fb da 404 (mesmo com state e code certos) e o fluxo segue aberto', async () => {
    const t = await arrancar()
    const s = encodeURIComponent(t.pkce.state)
    for (const p of ['/', '/outro', '/fb/x', '/favicon.ico']) expect((await get(t.porta, `${p}?code=c&state=${s}`)).status).toBe(404)
    await cedo()
    expect(t.acabou()).toBeNull()
    await get(t.porta, `/fb?code=c&state=${s}`)
    await t.fluxo
  })

  it('fecha depois do 1.o codigo valido: a porta recusa ligacoes e o 2.o codigo nao muda nada', async () => {
    const t = await arrancar()
    const s = encodeURIComponent(t.pkce.state)
    const r = await get(t.porta, `/fb?code=primeiro&state=${s}`)
    expect(r.status).toBe(200)
    expect(r.corpo).toContain('Ligado')
    await expect(get(t.porta, `/fb?code=segundo&state=${s}`)).rejects.toThrow(/ECONNREFUSED|ECONNRESET/)
    await t.fluxo
    expect(t.acabou()).toMatchObject({ ok: true, code: 'primeiro' })
  })

  it('access_denied (state certo) acaba o fluxo com mensagem clara e pagina de erro', async () => {
    const t = await arrancar({ lang: 'en' })
    const r = await get(t.porta, `/fb?error=access_denied&state=${encodeURIComponent(t.pkce.state)}`)
    expect(r.corpo).toContain('Could not connect')
    await t.fluxo
    expect(t.acabou()).toMatchObject({ ok: false, erro: expect.stringMatching(/cancelled or denied/) })
  })

  it('timeout: sem resposta, acaba com erro claro e liberta a porta', async () => {
    const t = await arrancar({ limiteMs: 120 })
    await t.fluxo
    expect(t.acabou()).toMatchObject({ ok: false, erro: expect.stringMatching(/timed out/) })
    await expect(get(t.porta, '/fb')).rejects.toThrow(/ECONNREFUSED|ECONNRESET/)
  })

  it('porta ocupada: tenta a seguinte da lista', async () => {
    const a = await arrancar()
    const pkce = gerarPkce()
    let end!: AddressInfo
    let aberto = ''
    const f2 = abrirLoopback((ru) => urlAutorizacao(pkce, ru), pkce.state, { portas: [a.porta, 0], limiteMs: 100, aoEscutar: (x) => { end = x }, abrir: (u) => { aberto = u } })
    await f2
    expect(aberto).toContain('redirect_uri')
    expect(end.port).not.toBe(a.porta)
    await get(a.porta, `/fb?code=c&state=${encodeURIComponent(a.pkce.state)}`)
    await a.fluxo
  })
})
