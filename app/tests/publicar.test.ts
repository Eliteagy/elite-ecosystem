import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { MIGRACOES } from '../src/main/db/migracoes'
import { contasDaPagina, desafio, descobrirContas, gerarPkce, limparErro, paginasMeta, urlAutorizacao, type Conta, type Fetcher } from '../src/main/publicar/oauth'
import type { Envio } from '../src/main/publicar/redes/comum'
import { publicarLinkedin, textoLinkedin } from '../src/main/publicar/redes/linkedin'
import { publicarFacebook, publicarInstagram } from '../src/main/publicar/redes/meta'
import { publicarPinterest } from '../src/main/publicar/redes/pinterest'
import { planoPedacos, publicarTiktok } from '../src/main/publicar/redes/tiktok'
import { PEDACO_YT, publicarYoutube } from '../src/main/publicar/redes/youtube'
import { chaveConta, lerPedido, registarPublicar, validarVideo } from '../src/main/publicar/servico'
import { agendaNaRede, type EventoPublicar } from '../src/shared/publicar'
import { enquadrar, linhasTitulo, tamanhoJpeg } from '../src/main/publicar/thumbnail'

const pasta = mkdtempSync(join(tmpdir(), 'pub-'))
function video(bytes: number, nome = 'v.mp4'): string {
  const f = join(pasta, nome)
  writeFileSync(f, Buffer.alloc(bytes, 7))
  return f
}

type Pedido = { url: string; init?: RequestInit }
/** fetch falso: cada rota devolve uma Response; regista todos os pedidos. */
function falso(rotas: Array<[RegExp, (p: Pedido, n: number) => Response]>): { f: Fetcher; pedidos: Pedido[] } {
  const pedidos: Pedido[] = []
  const contagem = new Map<RegExp, number>()
  const f: Fetcher = async (url, init) => {
    const p = { url, ...(init ? { init } : {}) }
    pedidos.push(p)
    for (const [re, fn] of rotas) {
      if (re.test(url)) {
        const n = (contagem.get(re) ?? 0) + 1
        contagem.set(re, n)
        return fn(p, n)
      }
    }
    return new Response(JSON.stringify({ error: { message: `sem rota ${url}` } }), { status: 404 })
  }
  return { f, pedidos }
}
const j = (o: unknown, status = 200, headers: Record<string, string> = {}): Response => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...headers } })

const conta = (alvo: string): Conta => ({ token: 'TOKEN-SECRETO-123', refresh: null, expira: null, nome: 'Elite', alvo })
function envio(f: Fetcher, caminho: string, bytes: number, extra: Partial<Envio> = {}): Envio & { fases: string[]; pcts: number[] } {
  const fases: string[] = []
  const pcts: number[] = []
  return {
    caminho,
    bytes,
    conta: conta('alvo-1'),
    texto: { titulo: 'Moradia T4 em Cascais', texto: 'Uma casa incrível #imobiliario #cascais' },
    opcoes: {},
    agendadoPara: null,
    f,
    esperar: async () => {},
    progresso: (p, fase) => {
      pcts.push(p)
      if (fase) fases.push(fase)
    },
    fases,
    pcts,
    ...extra,
  }
}

describe('publicar — regras puras', () => {
  it('migração 19 só cria tabelas', () => {
    const m = MIGRACOES.find((x) => x.versao === 19)!
    expect(m.sql.replace('ON DELETE CASCADE', '')).not.toMatch(/ALTER|DROP|DELETE/i)
  })

  it('TikTok: pedaços de 10 MB, o último leva o resto; vídeo pequeno vai num só', () => {
    expect(planoPedacos(3_000_000)).toEqual({ tamanho: 3_000_000, total: 1 })
    expect(planoPedacos(25 * 1024 * 1024)).toEqual({ tamanho: 10 * 1024 * 1024, total: 2 })
  })

  it('LinkedIn: escapa caracteres reservados e mantém hashtags clicáveis', () => {
    expect(textoLinkedin('Olá (teste) @ana #imobiliário')).toBe('Olá \\(teste\\) \\@ana {hashtag|\\#|imobiliário}')
  })

  it('OAuth: PKCE S256 no Google, hex no TikTok, sem PKCE no LinkedIn', () => {
    const p = gerarPkce()
    const app = { clientId: 'cid', clientSecret: 'seg' }
    const yt = new URL(urlAutorizacao('youtube', app, p))
    expect(yt.searchParams.get('code_challenge')).toBe(desafio('youtube', p.verifier))
    expect(yt.searchParams.get('access_type')).toBe('offline')
    expect(yt.searchParams.get('redirect_uri')).toBe('http://localhost:53690/cb')
    expect(new URL(urlAutorizacao('tiktok', app, p)).searchParams.get('code_challenge')).toMatch(/^[0-9a-f]{64}$/)
    expect(new URL(urlAutorizacao('linkedin', app, p)).searchParams.has('code_challenge')).toBe(false)
    expect(new URL(urlAutorizacao('meta', app, p)).searchParams.get('scope')).toContain('instagram_content_publish')
    const fl = new URL(urlAutorizacao('meta', { ...app, configId: '123456789' }, p)).searchParams
    expect(fl.get('config_id')).toBe('123456789')
    expect(fl.has('scope')).toBe(false)
  })

  it('limparErro tira tokens das mensagens', () => {
    expect(limparErro('falhou access_token=abc123 com TOKEN-SECRETO-123', 'TOKEN-SECRETO-123')).toBe('falhou access_token=*** com ***')
  })

  it('valida o vídeo e o pedido vindos do renderer', () => {
    expect(() => validarVideo('C:/nao/existe.mp4')).toThrow(/já não existe/)
    expect(() => validarVideo(video(10, 'x.exe'))).toThrow(/Formato/)
    expect(validarVideo(video(10)).bytes).toBe(10)
    expect(() => lerPedido({ redes: ['myspace'] })).toThrow(/pelo menos uma rede/)
    const p = lerPedido({ caminho: 'a.mp4', redes: ['youtube', 'youtube', 'tiktok'], textos: { youtube: { titulo: 't', texto: 'x' } }, agendadoPara: '2026-12-10T10:00:00Z' })
    expect(p.redes).toEqual(['youtube', 'tiktok'])
    expect(p.textos.tiktok).toEqual({ titulo: '', texto: '' })
    expect(p.agendadoPara).toBe('2026-12-10T10:00:00.000Z')
  })

  it('Meta: escolhe a Página com Instagram profissional', async () => {
    const { f } = falso([[/me\/accounts/, () => j({ data: [{ id: 'p1', name: 'Sem IG', access_token: 'a' }, { id: 'p2', name: 'Elite', access_token: 'b', instagram_business_account: { id: 'ig9', username: 'eliteagency' } }] })]])
    const c = await descobrirContas(f, 'meta', { token: 'u', refresh: null, expira: null })
    expect(c.facebook).toMatchObject({ alvo: 'p2', token: 'b', expira: null })
    expect(c.instagram).toMatchObject({ alvo: 'ig9', nome: '@eliteagency' })
  })
})

describe('publicar — cada rede com fetch simulado', () => {
  it('YouTube: upload resumable em pedaços, 308 continua, devolve link do Short e agenda com publishAt', async () => {
    const bytes = PEDACO_YT + 1000
    const f0 = video(bytes, 'yt.mp4')
    const { f, pedidos } = falso([
      [/uploadType=resumable/, () => new Response('', { status: 200, headers: { Location: 'https://upload.example/sessao' } })],
      [/upload\.example\/sessao/, (_p, n) => (n === 1 ? new Response('', { status: 308, headers: { Range: `bytes=0-${PEDACO_YT - 1}` } }) : j({ id: 'abc123' }))],
    ])
    const e = envio(f, f0, bytes, { opcoes: { youtube: { privacidade: 'public', paraCriancas: false, short: true } }, agendadoPara: '2026-12-10T10:00:00Z' })
    const r = await publicarYoutube(e)
    expect(r.link).toBe('https://youtube.com/shorts/abc123')
    const meta = JSON.parse(String(pedidos[0]!.init!.body))
    expect(meta.status).toMatchObject({ privacyStatus: 'private', publishAt: '2026-12-10T10:00:00.000Z' })
    expect(meta.snippet.description).toContain('#Shorts')
    expect((pedidos[2]!.init!.headers as Record<string, string>)['Content-Range']).toBe(`bytes ${PEDACO_YT}-${bytes - 1}/${bytes}`)
    expect(e.pcts.at(-1)).toBe(100)
  })

  it('YouTube: erro da API sai em português e sem o token', async () => {
    const { f } = falso([[/uploadType=resumable/, () => j({ error: { message: 'quotaExceeded TOKEN-SECRETO-123' } }, 403)]])
    await expect(publicarYoutube(envio(f, video(100), 100))).rejects.toThrow(/YouTube \(iniciar upload\): quotaExceeded \*\*\*/)
  })

  it('TikTok: sem auditoria cai para SELF_ONLY, envia pedaços e espera pelo PUBLISH_COMPLETE', async () => {
    const f0 = video(1000, 'tt.mp4')
    const { f, pedidos } = falso([
      [/creator_info/, () => j({ data: { privacy_level_options: ['SELF_ONLY'] } })],
      [/video\/init/, () => j({ data: { publish_id: 'pub1', upload_url: 'https://tt.example/up' } })],
      [/tt\.example\/up/, () => new Response('', { status: 201 })],
      [/status\/fetch/, (_p, n) => j({ data: n < 2 ? { status: 'PROCESSING_UPLOAD' } : { status: 'PUBLISH_COMPLETE', publicaly_available_post_id: [777] } })],
    ])
    const e = envio(f, f0, 1000)
    const r = await publicarTiktok(e)
    expect(r.link).toBe('https://www.tiktok.com/@/video/777')
    expect(r.aviso).toMatch(/privado/)
    const init = JSON.parse(String(pedidos.find((p) => /video\/init/.test(p.url))!.init!.body))
    expect(init.post_info.privacy_level).toBe('SELF_ONLY')
    expect(init.source_info).toMatchObject({ video_size: 1000, chunk_size: 1000, total_chunk_count: 1 })
    expect(e.fases).toContain('a_processar')
  })

  it('TikTok: FAILED vira erro claro', async () => {
    const { f } = falso([
      [/creator_info/, () => j({ data: { privacy_level_options: ['PUBLIC_TO_EVERYONE'] } })],
      [/video\/init/, () => j({ data: { publish_id: 'p', upload_url: 'https://tt.example/up' } })],
      [/tt\.example/, () => new Response('', { status: 201 })],
      [/status\/fetch/, () => j({ data: { status: 'FAILED', fail_reason: 'duration_check' } })],
    ])
    await expect(publicarTiktok(envio(f, video(50), 50))).rejects.toThrow(/duration_check/)
  })

  it('Instagram: contentor resumable → upload do ficheiro (sem link público) → FINISHED → publish → permalink', async () => {
    const { f, pedidos } = falso([
      [/ig\.example\/up/, () => j({ success: true })],
      [/\/alvo-1\/media_publish/, () => j({ id: 'media9' })],
      [/\/alvo-1\/media$/, () => j({ id: 'cont1', uri: 'https://ig.example/up' })],
      [/\/cont1\?/, (_p, n) => j({ status_code: n < 2 ? 'IN_PROGRESS' : 'FINISHED' })],
      [/\/media9\?/, () => j({ permalink: 'https://www.instagram.com/reel/XYZ/' })],
    ])
    const r = await publicarInstagram(envio(f, video(300, 'ig.mp4'), 300))
    expect(r.link).toBe('https://www.instagram.com/reel/XYZ/')
    const cria = new URLSearchParams(String(pedidos[0]!.init!.body))
    expect(cria.get('upload_type')).toBe('resumable')
    expect(cria.get('media_type')).toBe('REELS')
    expect((pedidos[1]!.init!.headers as Record<string, string>)['file_size']).toBe('300')
  })

  it('Facebook: start → rupload → finish PUBLISHED → espera pronto', async () => {
    const { f, pedidos } = falso([
      [/fb\.example\/up/, () => j({ success: true })],
      [/video_reels/, (p) => (new URLSearchParams(String(p.init!.body)).get('upload_phase') === 'start' ? j({ video_id: 'v5', upload_url: 'https://fb.example/up' }) : j({ success: true }))],
      [/\/v5\?/, () => j({ status: { video_status: 'ready' } })],
    ])
    const r = await publicarFacebook(envio(f, video(200), 200))
    expect(r.link).toBe('https://www.facebook.com/reel/v5')
    const fim = new URLSearchParams(String(pedidos[2]!.init!.body))
    expect(fim.get('video_state')).toBe('PUBLISHED')
  })

  it('LinkedIn: partes com ETag, finalize, espera AVAILABLE e cria o post', async () => {
    const f0 = video(20, 'li.mp4')
    const { f, pedidos } = falso([
      [/initializeUpload/, () => j({ value: { video: 'urn:li:video:1', uploadToken: 'tk', uploadInstructions: [{ uploadUrl: 'https://li.example/1', firstByte: 0, lastByte: 9 }, { uploadUrl: 'https://li.example/2', firstByte: 10, lastByte: 19 }] } })],
      [/li\.example\/(\d)/, (p) => new Response('', { status: 200, headers: { ETag: `etag-${p.url.slice(-1)}` } })],
      [/finalizeUpload/, () => new Response('', { status: 200 })],
      [/rest\/videos\/urn/, () => j({ status: 'AVAILABLE' })],
      [/rest\/posts/, () => new Response('', { status: 201, headers: { 'x-restli-id': 'urn:li:share:99' } })],
    ])
    const r = await publicarLinkedin(envio(f, f0, 20))
    expect(r.link).toBe('https://www.linkedin.com/feed/update/urn:li:share:99')
    const fin = JSON.parse(String(pedidos.find((p) => /finalizeUpload/.test(p.url))!.init!.body))
    expect(fin.finalizeUploadRequest.uploadedPartIds).toEqual(['etag-1', 'etag-2'])
    const post = JSON.parse(String(pedidos.at(-1)!.init!.body))
    expect(post).toMatchObject({ author: 'alvo-1', lifecycleState: 'PUBLISHED', content: { media: { id: 'urn:li:video:1' } } })
  })
})

describe('publicar — serviço (fila, agendamento, cofre)', () => {
  function montar(f: Fetcher, agora = Date.parse('2026-12-07T10:00:00Z')) {
    const repo = new SqliteRepo(':memory:')
    repo.migrar()
    const handlers = new Map<string, (...a: unknown[]) => unknown>()
    const eventos: EventoPublicar[] = []
    const relogio = { t: agora }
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
      agora: () => relogio.t,
    })
    const chamar = (c: string, ...a: unknown[]): unknown => handlers.get(c)!({}, ...a)
    return { repo, s, chamar, eventos, relogio }
  }

  it('tokens ficam cifrados e o estado nunca devolve segredos', async () => {
    const { repo, chamar, s } = montar(falso([]).f)
    const est = (await chamar('publicar:guardarApp', 'instagram', 'meu-client-id', 'meu-segredo')) as Array<{ rede: string; configurada: boolean }>
    expect(repo.lerConfig('pub_app_meta')).not.toContain('meu-segredo')
    expect(est.filter((e) => e.configurada).map((e) => e.rede)).toEqual(['instagram', 'facebook'])
    expect(JSON.stringify(est)).not.toContain('meu-segredo')
    s.parar()
  })

  it('uma rede que falha não trava as outras; tentar de novo volta a enviar', async () => {
    let ytFalha = true
    const { f } = falso([
      [/uploadType=resumable/, () => (ytFalha ? j({ error: { message: 'boom' } }, 500) : new Response('', { status: 200, headers: { Location: 'https://up.example/s' } }))],
      [/up\.example/, () => j({ id: 'yt1' })],
      [/fb\.example/, () => j({ success: true })],
      [/video_reels/, (p) => (new URLSearchParams(String(p.init!.body)).get('upload_phase') === 'start' ? j({ video_id: 'v1', upload_url: 'https://fb.example/u' }) : j({ success: true }))],
      [/\/v1\?/, () => j({ status: { video_status: 'ready' } })],
    ])
    const { repo, chamar, s } = montar(f)
    const cofre = (t: string): string => Buffer.from(`X${t}`).toString('base64')
    repo.gravarConfig('pub_conta_youtube', cofre(JSON.stringify(conta('canal'))))
    repo.gravarConfig('pub_conta_facebook', cofre(JSON.stringify(conta('pag'))))
    const v = video(100, 'fila.mp4')
    const pub = chamar('publicar:enviar', { caminho: v, redes: ['youtube', 'facebook', 'linkedin'], textos: {}, opcoes: {} }) as { id: number }
    await new Promise((r) => setTimeout(r, 30))
    let h = (await chamar('publicar:historico')) as Array<{ envios: Array<{ rede: string; estado: string; erro: string | null }> }>
    const porRede = Object.fromEntries(h[0]!.envios.map((e) => [e.rede, e]))
    expect(porRede['youtube']!.estado).toBe('erro')
    expect(porRede['facebook']!.estado).toBe('publicado')
    expect(porRede['linkedin']!.erro).toMatch(/não está ligado/)
    ytFalha = false
    expect(await chamar('publicar:tentarDeNovo', pub.id, 'youtube')).toBe(true)
    await new Promise((r) => setTimeout(r, 30))
    h = (await chamar('publicar:historico')) as typeof h
    expect(h[0]!.envios.find((e) => e.rede === 'youtube')!.estado).toBe('publicado')
    s.parar()
  })

  it('agendado: YouTube vai já (publishAt), as outras só à hora marcada', async () => {
    const { f, pedidos } = falso([
      [/uploadType=resumable/, () => new Response('', { status: 200, headers: { Location: 'https://up.example/s' } })],
      [/up\.example/, () => j({ id: 'yt1' })],
      [/creator_info/, () => j({ data: { privacy_level_options: ['PUBLIC_TO_EVERYONE'] } })],
      [/video\/init/, () => j({ data: { publish_id: 'p', upload_url: 'https://tt.example/up' } })],
      [/tt\.example/, () => new Response('', { status: 201 })],
      [/status\/fetch/, () => j({ data: { status: 'PUBLISH_COMPLETE', publicaly_available_post_id: [1] } })],
    ])
    const { repo, chamar, s, relogio } = montar(f)
    const cofre = (t: string): string => Buffer.from(`X${t}`).toString('base64')
    repo.gravarConfig('pub_conta_youtube', cofre(JSON.stringify(conta('canal'))))
    repo.gravarConfig('pub_conta_tiktok', cofre(JSON.stringify(conta('open'))))
    chamar('publicar:enviar', { caminho: video(100, 'ag.mp4'), redes: ['youtube', 'tiktok'], textos: {}, opcoes: {}, agendadoPara: '2026-12-07T18:00:00Z' })
    await new Promise((r) => setTimeout(r, 30))
    expect(pedidos.some((p) => /creator_info/.test(p.url))).toBe(false)
    let h = (await chamar('publicar:historico')) as Array<{ envios: Array<{ rede: string; estado: string }> }>
    expect(Object.fromEntries(h[0]!.envios.map((e) => [e.rede, e.estado]))).toEqual({ youtube: 'na_rede', tiktok: 'agendado' })
    expect(((await chamar('publicar:agendadas')) as unknown[]).length).toBe(1)
    relogio.t = Date.parse('2026-12-07T18:00:30Z')
    await s.processarAgendadas()
    h = (await chamar('publicar:historico')) as typeof h
    expect(Object.fromEntries(h[0]!.envios.map((e) => [e.rede, e.estado]))).toEqual({ youtube: 'publicado', tiktok: 'publicado' })
    expect(((await chamar('publicar:agendadas')) as unknown[]).length).toBe(0)
    s.parar()
  })

  it('Facebook agenda do lado deles (SCHEDULED); fora da janela de 15 min a 29 dias fica na fila', async () => {
    const { f, pedidos } = falso([
      [/fb\.example/, () => j({ success: true })],
      [/video_reels/, (p) => (new URLSearchParams(String(p.init!.body)).get('upload_phase') === 'start' ? j({ video_id: 'v1', upload_url: 'https://fb.example/u' }) : j({ success: true }))],
      [/\/v1\?/, () => j({ status: { video_status: 'processing', processing_phase: { status: 'complete' }, publishing_phase: { status: 'not_started' } } })],
    ])
    const { repo, chamar, s } = montar(f)
    repo.gravarConfig('pub_conta_facebook', Buffer.from(`X${JSON.stringify(conta('pag'))}`).toString('base64'))
    chamar('publicar:enviar', { caminho: video(100, 'fb.mp4'), redes: ['facebook'], textos: {}, opcoes: {}, agendadoPara: '2026-12-08T09:00:00Z' })
    await new Promise((r) => setTimeout(r, 30))
    const fim = pedidos.find((p) => /video_reels/.test(p.url) && /finish/.test(String(p.init?.body)))!
    const corpo = new URLSearchParams(String(fim.init!.body))
    expect(corpo.get('video_state')).toBe('SCHEDULED')
    expect(corpo.get('scheduled_publish_time')).toBe(String(Date.parse('2026-12-08T09:00:00Z') / 1000))
    let h = (await chamar('publicar:historico')) as Array<{ envios: Array<{ rede: string; estado: string }> }>
    expect(h[0]!.envios[0]!.estado).toBe('na_rede')
    // 5 minutos à frente: o Facebook não aceita, vai para a fila da app
    chamar('publicar:enviar', { caminho: video(100, 'fb2.mp4'), redes: ['facebook'], textos: {}, opcoes: {}, agendadoPara: '2026-12-07T10:05:00Z' })
    await new Promise((r) => setTimeout(r, 30))
    h = (await chamar('publicar:historico')) as typeof h
    expect(h[0]!.envios[0]!.estado).toBe('agendado')
    s.parar()
  })

  it('mudar hora e publicar já só mexem no que está na fila da app; o que está na rede fica', async () => {
    const { f } = falso([
      [/uploadType=resumable/, () => new Response('', { status: 200, headers: { Location: 'https://up.example/s' } })],
      [/up\.example/, () => j({ id: 'yt1' })],
    ])
    const { repo, chamar, s } = montar(f)
    repo.gravarConfig('pub_conta_youtube', Buffer.from(`X${JSON.stringify(conta('canal'))}`).toString('base64'))
    const pub = chamar('publicar:enviar', { caminho: video(100, 'mix.mp4'), redes: ['youtube', 'linkedin'], textos: {}, opcoes: {}, agendadoPara: '2026-12-07T18:00:00Z' }) as { id: number }
    await new Promise((r) => setTimeout(r, 30))
    await expect(Promise.resolve().then(() => chamar('publicar:reagendar', pub.id, '2026-12-07T10:00:30Z'))).rejects.toThrow(/1 minuto/)
    expect(await chamar('publicar:reagendar', pub.id, '2026-12-08T12:00:00Z')).toBe(true)
    const ag = (await chamar('publicar:agendadas')) as Array<{ id: number; agendadoPara: string; envios: Array<{ rede: string; estado: string }> }>
    expect(ag.map((p) => [p.agendadoPara, p.envios.map((e) => `${e.rede}:${e.estado}`).join()])).toEqual([
      ['2026-12-07T18:00:00.000Z', 'youtube:na_rede'],
      ['2026-12-08T12:00:00.000Z', 'linkedin:agendado'],
    ])
    expect(await chamar('publicar:publicarJa', ag[1]!.id)).toBe(true)
    await new Promise((r) => setTimeout(r, 30))
    const h = (await chamar('publicar:historico')) as Array<{ envios: Array<{ rede: string; estado: string; erro: string | null }> }>
    expect(h[0]!.envios[0]!.erro).toMatch(/não está ligado/) // LinkedIn tentou já
    expect(await chamar('publicar:publicarJa', pub.id)).toBe(false) // o YouTube não sai da rede
    s.parar()
  })

  it('agendador na nuvem: Instagram/LinkedIn sobem para a nuvem; falha cai na fila do PC', async () => {
    let falhar = false
    const { f, pedidos } = falso([
      [/ag\.example\/video\//, () => (falhar ? j({ erro: 'boom' }, 500) : j({ ok: true }))],
      [/ag\.example\/tarefas$/, () => j({ ok: true })],
      [/ag\.example\/tarefas\?ids=/, () => j({ tarefas: [{ id: 'abc123-p1-instagram', estado: 'publicado', link: 'https://www.instagram.com/reel/x/', erro: null }] })],
    ])
    const { repo, chamar, s, relogio } = montar(f)
    const cofre = (t: string): string => Buffer.from(`X${t}`).toString('base64')
    repo.gravarConfig('pub_agendador', cofre(JSON.stringify({ url: 'https://ag.example', segredo: 'x'.repeat(32), prefixo: 'abc123' })))
    repo.gravarConfig('pub_conta_instagram', cofre(JSON.stringify(conta('178'))))
    repo.gravarConfig('pub_conta_linkedin', cofre(JSON.stringify(conta('urn:li:person:1'))))
    const v = video(100, 'nuvem.mp4')
    const quando = new Date(relogio.t + 3600_000).toISOString()
    chamar('publicar:enviar', { caminho: v, redes: ['instagram', 'linkedin'], textos: {}, opcoes: {}, agendadoPara: quando })
    await new Promise((r) => setTimeout(r, 30))
    let h = (await chamar('publicar:historico')) as Array<{ envios: Array<{ rede: string; estado: string; link: string | null; erro: string | null }> }>
    expect(h[0]!.envios.map((e) => e.estado)).toEqual(['na_nuvem', 'na_nuvem'])
    const criar = pedidos.find((p) => p.url.endsWith('/tarefas'))!
    expect(JSON.parse(String(criar.init!.body)).tarefas.map((t: { id: string }) => t.id)).toEqual(['abc123-p1-instagram', 'abc123-p1-linkedin'])
    // a nuvem diz que o Instagram saiu
    await s.processarAgendadas()
    h = (await chamar('publicar:historico')) as typeof h
    const ig = h[0]!.envios.find((e) => e.rede === 'instagram')!
    expect(ig.estado).toBe('publicado')
    expect(ig.link).toBe('https://www.instagram.com/reel/x/')
    // agendador em baixo: fica na fila do PC com aviso
    falhar = true
    chamar('publicar:enviar', { caminho: v, redes: ['linkedin'], textos: {}, opcoes: {}, agendadoPara: quando })
    await new Promise((r) => setTimeout(r, 30))
    h = (await chamar('publicar:historico')) as typeof h
    expect(h[0]!.envios[0]!.estado).toBe('agendado')
    expect(h[0]!.envios[0]!.erro).toMatch(/Ficou no PC/)
    s.parar()
  })
})

describe('Pinterest', () => {
  it('login sem PKCE, com os escopos de pins', () => {
    const u = new URL(urlAutorizacao('pinterest', { clientId: 'abc', clientSecret: 's' }, { verifier: 'v', state: 'st' }))
    expect(u.origin + u.pathname).toBe('https://www.pinterest.com/oauth/')
    expect(u.searchParams.get('scope')).toBe('boards:read,pins:read,pins:write,user_accounts:read')
    expect(u.searchParams.get('code_challenge')).toBeNull()
  })

  it('descobre a conta e o primeiro board', async () => {
    const { f } = falso([
      [/user_account/, () => j({ username: 'eliteagency' })],
      [/boards/, () => j({ items: [{ id: 'b1', name: 'Casas' }] })],
    ])
    const c = await descobrirContas(f, 'pinterest', { token: 'T', refresh: 'R', expira: 1 })
    expect(c.pinterest).toMatchObject({ nome: '@eliteagency', alvo: 'b1', refresh: 'R' })
  })

  it('regista o media, envia para o URL assinado sem token, espera e cria o Pin no board escolhido', async () => {
    const { f, pedidos } = falso([
      [/v5\/media$/, () => j({ media_id: 'm1', upload_url: 'https://s3.example/up', upload_parameters: { key: 'k1', policy: 'p' } })],
      [/s3\.example/, () => new Response(null, { status: 204 })],
      [/v5\/media\/m1/, (_p, n) => j({ status: n < 2 ? 'processing' : 'succeeded' })],
      [/v5\/pins/, () => j({ id: 'pin9' })],
    ])
    const v = video(64, 'pin.mp4')
    const e = envio(f, v, 64, { opcoes: { pinterest: { boardId: 'b7', link: 'https://eliteagency.digital' } } })
    const r = await publicarPinterest(e)
    expect(r.link).toBe('https://www.pinterest.com/pin/pin9/')
    const up = pedidos.find((p) => /s3\.example/.test(p.url))!
    expect(JSON.stringify(up.init?.headers ?? {})).not.toContain('TOKEN-SECRETO')
    const corpo = up.init!.body as FormData
    expect(corpo.get('key')).toBe('k1')
    expect(corpo.get('file')).toBeTruthy()
    const pin = JSON.parse(String(pedidos.find((p) => /v5\/pins/.test(p.url))!.init!.body))
    expect(pin).toMatchObject({ board_id: 'b7', link: 'https://eliteagency.digital', media_source: { source_type: 'video_id', media_id: 'm1' } })
  })

  it('processamento falhado dá erro claro', async () => {
    const { f } = falso([
      [/v5\/media$/, () => j({ media_id: 'm1', upload_url: 'https://s3.example/up', upload_parameters: {} })],
      [/s3\.example/, () => new Response(null, { status: 204 })],
      [/v5\/media\/m1/, () => j({ status: 'failed' })],
    ])
    await expect(publicarPinterest(envio(f, video(64, 'pin2.mp4'), 64))).rejects.toThrow(/recusou/)
  })
})

describe('agendaNaRede', () => {
  const agora = Date.parse('2026-12-07T10:00:00Z')
  it('YouTube e Facebook agendam na rede; Facebook só entre 15 min e 29 dias', () => {
    expect(agendaNaRede('youtube', '2026-12-07T10:05:00Z', agora)).toBe(true)
    expect(agendaNaRede('facebook', '2026-12-07T10:05:00Z', agora)).toBe(false)
    expect(agendaNaRede('facebook', '2026-12-07T11:00:00Z', agora)).toBe(true)
    expect(agendaNaRede('facebook', '2027-02-01T10:00:00Z', agora)).toBe(false)
    for (const r of ['instagram', 'tiktok', 'linkedin', 'pinterest'] as const) expect(agendaNaRede(r, '2026-12-08T10:00:00Z', agora)).toBe(false)
    expect(agendaNaRede('youtube', null, agora)).toBe(false)
  })
})

describe('Thumbnail', () => {
  const thumbs = (): { img16x9: string; img9x16: string; tempoSeg: number } => ({ img16x9: video(500, 'th16.jpg'), img9x16: video(400, 'th9.jpg'), tempoSeg: 12.34 })

  it('YouTube: depois do upload envia a 16:9 para thumbnails/set', async () => {
    const { f, pedidos } = falso([
      [/uploadType=resumable/, () => new Response('', { status: 200, headers: { Location: 'https://upload.example/s' } })],
      [/upload\.example\/s/, () => j({ id: 'vid9' })],
      [/thumbnails\/set\?videoId=vid9/, () => j({ items: [] })],
    ])
    const r = await publicarYoutube(envio(f, video(100, 'yt2.mp4'), 100, { thumb: thumbs() }))
    expect(r.aviso).toBeUndefined()
    const t = pedidos.find((p) => p.url.includes('thumbnails/set'))!
    expect((t.init!.headers as Record<string, string>)['Content-Type']).toBe('image/jpeg')
    expect((t.init!.body as Uint8Array).length).toBe(500)
  })

  it('YouTube: thumbnail recusada não faz falhar o vídeo, fica aviso', async () => {
    const { f } = falso([
      [/uploadType=resumable/, () => new Response('', { status: 200, headers: { Location: 'https://upload.example/s' } })],
      [/upload\.example\/s/, () => j({ id: 'vid9' })],
      [/thumbnails\/set/, () => j({ error: { message: 'forbidden' } }, 403)],
    ])
    const r = await publicarYoutube(envio(f, video(100, 'yt3.mp4'), 100, { thumb: thumbs() }))
    expect(r.link).toMatch(/vid9$/)
    expect(r.aviso).toMatch(/verificado/)
  })

  it('TikTok e Instagram levam o segundo do frame como capa', async () => {
    const { f, pedidos } = falso([
      [/creator_info/, () => j({ data: { privacy_level_options: ['SELF_ONLY'] }, error: { code: 'ok' } })],
      [/publish\/video\/init/, () => j({ data: { publish_id: 'p1', upload_url: 'https://up.example/x' }, error: { code: 'ok' } })],
      [/up\.example/, () => new Response('', { status: 201 })],
      [/status\/fetch/, () => j({ data: { status: 'PUBLISH_COMPLETE' }, error: { code: 'ok' } })],
    ])
    await publicarTiktok(envio(f, video(100, 'tk.mp4'), 100, { thumb: thumbs(), opcoes: { tiktok: { privacidade: 'SELF_ONLY', semComentarios: false, semDueto: false, semStitch: false, comercial: false, tuaMarca: false, deMarca: false } } })).catch(() => null)
    const ini = pedidos.find((p) => p.url.includes('publish/video/init'))!
    expect(JSON.parse(String(ini.init!.body)).post_info.video_cover_timestamp_ms).toBe(12340)

    const g = falso([[/\/media$/, () => j({ error: { message: 'parar aqui' } }, 400)]])
    await publicarInstagram(envio(g.f, video(100, 'ig.mp4'), 100, { thumb: thumbs() })).catch(() => null)
    expect(new URLSearchParams(String(g.pedidos[0]!.init!.body)).get('thumb_offset')).toBe('12340')
  })

  it('lerPedido aceita só {lote, id} como thumbnail', () => {
    const base = { caminho: 'x', redes: ['youtube'], textos: {}, opcoes: {}, agendadoPara: null }
    expect(lerPedido({ ...base, thumb: { lote: 'tabc', id: 'p1' } }).thumb).toEqual({ lote: 'tabc', id: 'p1' })
    expect(lerPedido({ ...base, thumb: { img16x9: 'C:/Windows/x.jpg' } }).thumb).toBeNull()
    expect(lerPedido(base).thumb).toBeNull()
  })

  it('título em linhas, destaque a dourado sem acentos a atrapalhar', () => {
    const l = linhasTitulo('O erro que custa leads', 'Custa', 10)
    expect(l.map((x) => x.map((p) => p.t).join(' '))).toEqual(['O ERRO QUE', 'CUSTA', 'LEADS'])
    expect(l[1]![0]!.ouro).toBe(true)
    expect(linhasTitulo('Já não vendes', 'nao', 20)[0]![1]!.ouro).toBe(true)
  })

  it('enquadrar põe a cara no alvo sem deixar bordas vazias', () => {
    const e = enquadrar(1080, 1920, 1280, 720, 0.5, 0.3, 0.28, 0.45, 1)
    expect(e.x).toBeLessThanOrEqual(0)
    expect(e.x + 1080 * e.s).toBeGreaterThanOrEqual(1280)
    expect(e.y + 1920 * e.s).toBeGreaterThanOrEqual(720)
  })

  it('tamanhoJpeg lê o SOF', () => {
    const b = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x05, 0x00, 0x03, 0, 0, 0, 0, 0, 0])
    expect(tamanhoJpeg(b)).toEqual({ w: 1280, h: 720 })
  })
})

describe('publicar — clientes', () => {
  function montar(f: Fetcher) {
    const repo = new SqliteRepo(':memory:')
    repo.migrar()
    const handlers = new Map<string, (...a: unknown[]) => unknown>()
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
      emitir: () => {},
      esperar: async () => {},
      agora: () => Date.parse('2026-12-14T10:00:00Z'),
    })
    const chamar = (c: string, ...a: unknown[]): unknown => handlers.get(c)!({}, ...a)
    const cofre = (t: string): string => Buffer.from(`X${t}`).toString('base64')
    return { repo, s, chamar, cofre }
  }

  it('chaveConta: o Gui mantém as chaves antigas, cada cliente tem as suas', () => {
    expect(chaveConta('instagram', 0)).toBe('pub_conta_instagram')
    expect(chaveConta('instagram', 3)).toBe('pub_conta_instagram_c3')
  })

  it('cria, lista, edita e arquiva clientes; arquivar apaga os tokens', async () => {
    const { repo, chamar, s, cofre } = montar(falso([]).f)
    const c = (await chamar('publicar:criarCliente', 'Cliente Teste', '#112233')) as { id: number }
    expect(((await chamar('publicar:clientes')) as Array<{ nome: string }>).map((x) => x.nome)).toEqual(['Eu', 'Cliente Teste'])
    await chamar('publicar:editarCliente', c.id, 'Cliente Teste 2', '#445566')
    repo.gravarConfig(chaveConta('tiktok', c.id), cofre(JSON.stringify(conta('t1'))))
    const est = (await chamar('publicar:redes', c.id)) as Array<{ rede: string; ligada: boolean }>
    expect(est.find((e) => e.rede === 'tiktok')!.ligada).toBe(true)
    expect(((await chamar('publicar:redes')) as typeof est).find((e) => e.rede === 'tiktok')!.ligada).toBe(false)
    await chamar('publicar:arquivarCliente', c.id)
    expect(repo.lerConfig(chaveConta('tiktok', c.id)) || null).toBeNull()
    expect(((await chamar('publicar:clientes')) as unknown[]).length).toBe(1)
    await expect(Promise.resolve().then(() => chamar('publicar:redes', c.id))).rejects.toThrow(/já não existe/)
    s.parar()
  })

  it('a publicação usa a conta do cliente, não a do Gui', async () => {
    const { f, pedidos } = falso([
      [/fb\.example/, () => j({ success: true })],
      [/video_reels/, (p) => (new URLSearchParams(String(p.init!.body)).get('upload_phase') === 'start' ? j({ video_id: 'v1', upload_url: 'https://fb.example/u' }) : j({ success: true }))],
      [/\/v1\?/, () => j({ status: { video_status: 'ready' } })],
    ])
    const { repo, chamar, s, cofre } = montar(f)
    const c = (await chamar('publicar:criarCliente', 'Cliente X')) as { id: number }
    repo.gravarConfig('pub_conta_facebook', cofre(JSON.stringify({ ...conta('pagina-gui'), token: 'TOKEN-GUI' })))
    repo.gravarConfig(chaveConta('facebook', c.id), cofre(JSON.stringify({ ...conta('pagina-cliente'), token: 'TOKEN-CLIENTE' })))
    chamar('publicar:enviar', { caminho: video(100, 'cli.mp4'), redes: ['facebook'], textos: {}, opcoes: {}, clienteId: c.id })
    await new Promise((r) => setTimeout(r, 30))
    expect(pedidos.some((p) => p.url.includes('pagina-cliente'))).toBe(true)
    expect(pedidos.some((p) => p.url.includes('pagina-gui'))).toBe(false)
    const h = (await chamar('publicar:historico', c.id)) as Array<{ clienteId: number; envios: Array<{ estado: string }> }>
    expect(h[0]!.clienteId).toBe(c.id)
    expect(h[0]!.envios[0]!.estado).toBe('publicado')
    expect(((await chamar('publicar:historico', 0)) as unknown[]).length).toBe(0)
    s.parar()
  })

  it('Meta: lista todas as Páginas (com paginação) para o Gui escolher a do cliente', async () => {
    const { f } = falso([
      [/after=X/, () => j({ data: [{ id: 'p3', name: 'Cliente Y', access_token: 'c', instagram_business_account: { id: 'ig3', username: 'clientey' } }] })],
      [/me\/accounts/, () => j({ data: [{ id: 'p1', name: 'Gui', access_token: 'a' }], paging: { next: 'https://graph.facebook.com/v21.0/me/accounts?after=X' } })],
    ])
    const p = await paginasMeta(f, 'u')
    expect(p.map((x) => x.id)).toEqual(['p1', 'p3'])
    expect(contasDaPagina(p[1]!).instagram).toMatchObject({ alvo: 'ig3', nome: '@clientey', token: 'c' })
    expect(contasDaPagina(p[0]!).instagram).toBeUndefined()
  })

  it('pedido sem cliente vai para o Gui; cliente inexistente é recusado', async () => {
    expect(lerPedido({ caminho: 'x', redes: ['youtube'] }).clienteId).toBe(0)
    const { chamar, s } = montar(falso([]).f)
    expect(() => chamar('publicar:enviar', { caminho: video(10, 'z.mp4'), redes: ['youtube'], clienteId: 99 })).toThrow(/já não existe/)
    s.parar()
  })
})
