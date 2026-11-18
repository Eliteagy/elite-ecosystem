import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { BUSINESS_JA, CONTA_JA, CONTA_LR, fetcherLogin } from '../src/main/meta/fixtures'
import { ClienteGraph, type Fetcher } from '../src/main/meta/graph'
import { CONFIG_ID, desafioS256, executarLogin, gerarPkce, hostPermitido, lerRedirect, PERMISSOES_ESPERADAS, REDIRECT_URI, trocarCodigo, urlAutorizacao, type AbrirJanela } from '../src/main/meta/login'
import { ServicoMeta, type Cofre } from '../src/main/meta/servico'

const TOKEN = 'TESTFAKELOGINTOKEN1234567890abcdefXYZ_fb'
const CODE = 'AQDfakeAuthCode_9f8e7d6c5b4a'

const cofre: Cofre = {
  disponivel: async () => true,
  cifrar: async (t) => Buffer.from(Buffer.from(t, 'utf8').map((b) => b ^ 0x5a).reverse()),
  decifrar: async (b) => ({ texto: Buffer.from([...b].reverse().map((x) => x ^ 0x5a)).toString('utf8'), recifrar: false }),
}

let dir: string
let repo: SqliteRepo
let chamadas: Array<{ url: string; auth: string }>
let verifiers: string[]

/** "Janela" falsa: le o state do URL de autorizacao e devolve o redirect como a Meta o faria. */
const janelaOk: AbrirJanela = async (url, state) => {
  const u = new URL(url)
  expect(u.searchParams.get('state')).toBe(state)
  return lerRedirect(`${REDIRECT_URI}?code=${CODE}&state=${encodeURIComponent(state)}`, state)!
}
function montar(fetcher?: Fetcher, abrirJanela: AbrirJanela = janelaOk) {
  const f = fetcher ?? fetcherLogin({ token: TOKEN, code: CODE, verifier: (v) => verifiers.push(v), regista: (url, auth) => chamadas.push({ url, auth }) })
  const servico = new ServicoMeta({ repo, cofre, fetcher: f, agora: () => '2026-11-17T10:00:00.000Z' })
  const graph = new ClienteGraph(f, (e) => repo.registarMeta(e))
  return { servico, run: () => executarLogin({ servico, graph, fetcher: f, abrirJanela }) }
}
function ocorrenciasNoDisco(token: string): number {
  repo.fechar()
  return readdirSync(dir).filter((f) => readFileSync(join(dir, f)).includes(Buffer.from(token, 'utf8'))).length
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'asai-login-'))
  repo = new SqliteRepo(join(dir, 'app.db'))
  repo.migrar()
  repo.semear()
  chamadas = []
  verifiers = []
})
afterEach(() => {
  try { repo.fechar() } catch { /* ja fechado */ }
  rmSync(dir, { recursive: true, force: true })
})

describe('PKCE', () => {
  it('S256 bate com o vector do RFC 7636 (apendice B)', () => {
    expect(desafioS256('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM') // valor do RFC 7636 apendice B (o do briefing tinha um typo)
  })
  it('verifier 43..128 chars url-safe, challenge derivado, state distinto e aleatorio', () => {
    const a = gerarPkce()
    const b = gerarPkce()
    expect(a.verifier).toMatch(/^[A-Za-z0-9\-._~]{43,128}$/)
    expect(a.challenge).toBe(desafioS256(a.verifier))
    expect(a.verifier).not.toBe(b.verifier)
    expect(a.state).not.toBe(b.state)
    expect(a.state.length).toBeGreaterThanOrEqual(20)
  })
})

describe('URL de autorizacao', () => {
  it('Login for Business: config_id, S256, redirect certo; SEM client_secret e SEM scope', () => {
    const p = gerarPkce()
    const url = urlAutorizacao(p)
    const u = new URL(url)
    expect(u.origin + u.pathname).toBe('https://www.facebook.com/v26.0/dialog/oauth')
    expect(u.searchParams.get('config_id')).toBe(CONFIG_ID)
    expect(u.searchParams.get('code_challenge')).toBe(p.challenge)
    expect(u.searchParams.get('code_challenge_method')).toBe('S256')
    expect(u.searchParams.get('redirect_uri')).toBe(REDIRECT_URI)
    expect(u.searchParams.get('response_type')).toBe('code')
    expect(url).not.toMatch(/client_secret|scope=/i)
    expect(url).not.toContain(p.verifier) // o verifier nunca vai no URL do dialogo
  })
  it('permissoes esperadas: leitura apenas, nunca ads_management', () => {
    expect(PERMISSOES_ESPERADAS).toContain('ads_read')
    expect(PERMISSOES_ESPERADAS).not.toContain('ads_management')
  })
  it('a janela so navega em facebook.com / fb.com / meta.com (https)', () => {
    for (const u of ['https://www.facebook.com/x', 'https://m.facebook.com/', 'https://business.facebook.com/', 'https://www.meta.com/']) expect(hostPermitido(u)).toBe(true)
    for (const u of ['https://evil.example.com/', 'https://facebook.com.evil.com/', 'http://www.facebook.com/', 'https://notfacebook.com/', 'javascript:alert(1)', 'lixo']) expect(hostPermitido(u)).toBe(false)
  })
})

describe('redirect', () => {
  it('aceita o codigo quando o state bate', () => {
    expect(lerRedirect(`${REDIRECT_URI}?code=abc&state=S1`, 'S1')).toEqual({ ok: true, code: 'abc' })
  })
  it('state errado ou em falta e RECUSADO (mesmo com code valido)', () => {
    expect(lerRedirect(`${REDIRECT_URI}?code=abc&state=OUTRO`, 'S1')).toMatchObject({ ok: false, erro: expect.stringMatching(/state did not match/) })
    expect(lerRedirect(`${REDIRECT_URI}?code=abc`, 'S1')).toMatchObject({ ok: false })
  })
  it('error=access_denied da mensagem clara e nada e ligado', () => {
    const r = lerRedirect(`${REDIRECT_URI}?error=access_denied&error_reason=user_denied&state=S1`, 'S1')
    expect(r).toMatchObject({ ok: false, erro: expect.stringMatching(/cancelled or denied: nothing was connected/) })
  })
  it('URLs que nao sao o nosso redirect sao ignorados (null)', () => {
    expect(lerRedirect('https://www.facebook.com/login.php?code=abc&state=S1', 'S1')).toBeNull()
    expect(lerRedirect('https://evil.example.com/connect/login_success.html?code=abc&state=S1', 'S1')).toBeNull()
  })
})

describe('troca do codigo (fetcher falso, sem rede)', () => {
  it('chama /oauth/access_token com code_verifier, SEM client_secret e SEM Authorization', async () => {
    const f = fetcherLogin({ token: TOKEN, code: CODE, verifier: (v) => verifiers.push(v), regista: (url, auth) => chamadas.push({ url, auth }) })
    const p = gerarPkce()
    const r = await trocarCodigo(f, CODE, p.verifier)
    expect(r).toEqual({ ok: true, token: TOKEN, expiraEm: 5183944 })
    expect(chamadas).toHaveLength(1)
    const u = new URL(chamadas[0]!.url)
    expect(u.pathname).toBe('/v26.0/oauth/access_token')
    expect(u.searchParams.get('code_verifier')).toBe(p.verifier)
    expect(chamadas[0]!.url).not.toMatch(/client_secret/i)
    expect(chamadas[0]!.auth).toBe('')
  })
  it('codigo recusado pela Meta -> erro limpo, sem eco do codigo', async () => {
    const f: Fetcher = async () => ({ status: 400, json: async () => ({ error: { message: `bad code ${CODE}` } }) })
    const r = await trocarCodigo(f, CODE, gerarPkce().verifier)
    expect(r.ok).toBe(false)
    expect(JSON.stringify(r)).not.toContain(CODE)
  })
})

describe('Ligar com Facebook: fluxo completo', () => {
  it('liga LR, Segundo e Espaço Pessoal (conta descoberta pelo business); Espaço Terceiro NUNCA recebe chave', async () => {
    const { servico, run } = montar()
    const r = await run()
    expect(r).toMatchObject({ ok: true, utilizador: 'AdscaleAI Reader', expiraEm: 5183944 })
    const por = Object.fromEntries(r.espacos.map((e) => [e.espaco, e]))
    expect(por['Espaço Exemplo']).toMatchObject({ estado: 'ligada' })
    expect(por['Espaço Segundo']).toMatchObject({ estado: 'ligada' })
    expect(por['Espaço Pessoal']).toMatchObject({ estado: 'ligada' })
    expect(por['Espaço Terceiro']).toMatchObject({ estado: 'ignorado' })
    const l = servico.ligacoes()
    const ja = l.find((x) => x.espaco === 'Espaço Pessoal')!
    expect([ja.businessId, ja.contaId, ja.temChave]).toEqual([BUSINESS_JA, CONTA_JA, true]) // NAO a conta de outro business
    expect(l.find((x) => x.espaco === 'Espaço Terceiro')).toMatchObject({ temChave: false, contaId: null })
    expect(l.find((x) => x.espaco === 'Espaço Exemplo')!.contaId).toBe(CONTA_LR)
    expect(verifiers).toHaveLength(1)
  })

  it('a chave aparece 0 vezes: BD no disco, registo_meta, resposta ao renderer, logs', async () => {
    const logs: string[] = []
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(' ')) }))
    const { run } = montar()
    const r = await run()
    const saida = JSON.stringify([r, repo.listarRegistoMeta(500)]) + logs.join('\n')
    spies.forEach((x) => x.mockRestore())
    expect(r.ok).toBe(true)
    expect(saida).not.toContain(TOKEN)
    expect(saida).not.toContain(CODE)
    expect(saida).not.toContain(verifiers[0]!)
    expect(saida).not.toContain('Bearer')
    expect(ocorrenciasNoDisco(TOKEN)).toBe(0)
    // a chave foi mesmo guardada (cifrada): 3 espacos com chave
  })

  it('as chaves ficam cifradas na BD (3 espacos, nenhum em claro)', async () => {
    const { servico, run } = montar()
    await run()
    expect(servico.ligacoes().filter((x) => x.temChave).map((x) => x.espaco).sort()).toEqual(['Espaço Exemplo', 'Espaço Pessoal', 'Espaço Segundo'])
    const raw = repo.obterLigacaoMetaRaw(servico.ligacoes().find((x) => x.espaco === 'Espaço Exemplo')!.espacoId)!.token_cifrado as Buffer
    expect(raw.includes(Buffer.from(TOKEN))).toBe(false)
  })

  it('loopback: a troca usa o MESMO redirect_uri do dialogo (http://localhost:<porta>/fb), sem client_secret', async () => {
    const f = fetcherLogin({ token: TOKEN, code: CODE, regista: (url, auth) => chamadas.push({ url, auth }) })
    const servico = new ServicoMeta({ repo, cofre, fetcher: f, agora: () => '2026-11-17T10:00:00.000Z' })
    let urlDialogo = ''
    const r = await executarLogin({
      servico, graph: new ClienteGraph(f, () => undefined), fetcher: f,
      abrirLoopback: async (construir, state) => { urlDialogo = construir('http://localhost:53682/fb'); return { ...lerRedirect(`http://localhost:53682/fb?code=${CODE}&state=${state}`, state, 'http://localhost:53682/fb')!, redirectUri: 'http://localhost:53682/fb' } },
    })
    expect(r.ok).toBe(true)
    expect(new URL(urlDialogo).searchParams.get('redirect_uri')).toBe('http://localhost:53682/fb')
    const troca = chamadas.find((c) => c.url.includes('/oauth/access_token'))!
    expect(new URL(troca.url).searchParams.get('redirect_uri')).toBe('http://localhost:53682/fb')
    expect(troca.url).not.toMatch(/client_secret/i)
  })

  it('cancelar (access_denied) -> erro claro, zero trocas, zero chaves', async () => {
    const negado: AbrirJanela = async (_u, state) => lerRedirect(`${REDIRECT_URI}?error=access_denied&state=${state}`, state)!
    const { servico, run } = montar(undefined, negado)
    const r = await run()
    expect(r).toMatchObject({ ok: false, espacos: [] })
    expect(r.erro).toMatch(/cancelled or denied/)
    expect(chamadas).toHaveLength(0)
    expect(servico.ligacoes().some((x) => x.temChave)).toBe(false)
  })

  it('redirect forjado (state errado) nunca chega a trocar nem a guardar', async () => {
    const forjado: AbrirJanela = async (_u, state) => lerRedirect(`${REDIRECT_URI}?code=${CODE}&state=forjado`, state)!
    const { servico, run } = montar(undefined, forjado)
    const r = await run()
    expect(r.ok).toBe(false)
    expect(chamadas).toHaveLength(0)
    expect(servico.ligacoes().some((x) => x.temChave)).toBe(false)
  })

  it('utilizador sem acesso a conta do business: Espaço Pessoal fica sem conta e SEM chave', async () => {
    const base = fetcherLogin({ token: TOKEN, code: CODE })
    const semJa: Fetcher = async (url, init) => {
      if (new URL(url).pathname.endsWith('/me/adaccounts')) return { status: 200, json: async () => ({ data: [{ id: 'act\u005f9990000000001', name: 'Outro', business: { id: '7770000000001' } }] }) }
      return base(url, init)
    }
    const { servico, run } = montar(semJa)
    const r = await run()
    expect(r.espacos.find((e) => e.espaco === 'Espaço Pessoal')).toMatchObject({ estado: 'sem_conta' })
    expect(servico.ligacoes().find((x) => x.espaco === 'Espaço Pessoal')).toMatchObject({ contaId: null, temChave: false })
  })
})
