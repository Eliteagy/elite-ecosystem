import { describe, expect, it } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { MIGRACOES } from '../src/main/db/migracoes'
import { lerTranscricao, segundos } from '../src/shared/reunioes'
import { agrupar, servirVideo, tipoDe, tituloDoNome, type FicheiroMeet } from '../src/main/reunioes/drive'
import { excerto, registarReunioes } from '../src/main/reunioes/servico'
import type { Reuniao, ReuniaoCompleta, ResultadoPesquisa } from '../src/shared/reunioes'

const ANALISE = { resumo: 'Quer começar em janeiro.', objecoes: ['Preço'], sinais: ['Pediu proposta'], melhorar: [], nota: 8, proximoPasso: 'Proposta até qui', proximoPassoEm: null, mensagem: 'Obrigado!' }

const TRANSCRICAO = `Consultoria Ana - 2026/12/09 12:49 WET - Transcrição
Participantes: Gui, Ana Exemplo

Transcrição
00:00:00

Gui: Olá Ana, tudo bem?
Ana Exemplo: Tudo, obrigada.
continuação da frase da Ana
00:10:31

Ana Exemplo: O preço assusta-me um bocadinho.
Gui: Percebo.
A transcrição terminou após 00:34:05`

const f = (id: string, nome: string, tipo: FicheiroMeet['tipo'], extra: Partial<FicheiroMeet> = {}): FicheiroMeet => ({ id, nome, tipo, mime: tipo === 'video' ? 'video/mp4' : 'application/vnd.google-apps.document', criado: '2026-12-09T14:00:00Z', duracaoMs: null, ...extra })

describe('reuniões: ficheiros do Meet', () => {
  it('migração 26 só cria a tabela', () => {
    const m = MIGRACOES.find((x) => x.versao === 26)!
    expect(m.nome).toBe('reunioes')
    expect(m.sql).not.toMatch(/ALTER|DROP|DELETE/i)
  })

  it('reconhece gravação, transcrição e notas; ignora outros vídeos', () => {
    expect(tipoDe('abc-defg-hij (2026-12-09 12:49 GMT) - Recording', 'video/mp4')).toBe('video')
    expect(tipoDe('Reel cliente final', 'video/mp4')).toBeNull()
    expect(tipoDe('Consultoria - 2026/12/09 12:49 WET - Transcrição', 'application/vnd.google-apps.document')).toBe('transcricao')
    expect(tipoDe('Reunião iniciada a 2026 12 09 12 49 WET – Notas do Gemini', 'application/vnd.google-apps.document')).toBe('notas')
    expect(tipoDe('Transcrição.pdf', 'application/pdf')).toBeNull()
  })

  it('título sem sufixo, data nem código', () => {
    expect(tituloDoNome('Consultoria Ana - 2026/12/09 12:49 WET - Recording')).toBe('Consultoria Ana')
    expect(tituloDoNome('abc-defg-hij (2026-12-09 12:49 GMT) - Recording')).toBeNull()
    expect(tituloDoNome('Reunião iniciada a 2026 12 09 12 49 WET – Notas do Gemini')).toBeNull()
  })

  it('junta os ficheiros da mesma reunião pela hora e separa reuniões diferentes', () => {
    const g = agrupar([
      f('notasAAAAAAAA1', 'Reunião iniciada a 2026 12 09 12 49 WET – Notas do Gemini', 'notas'),
      f('videoAAAAAAAA1', 'Consultoria Ana - 2026/12/09 12:52 WET - Recording', 'video', { duracaoMs: 34 * 60_000 }),
      f('transAAAAAAAA1', 'Consultoria Ana - 2026/12/09 12:52 WET - Transcrição', 'transcricao'),
      f('videoBBBBBBBB2', 'Reunião Pedro - 2026/12/09 15:00 WET - Recording', 'video'),
    ])
    expect(g).toHaveLength(2)
    const ana = g.find((x) => x.video?.id === 'videoAAAAAAAA1')!
    expect(ana.notas?.id).toBe('notasAAAAAAAA1')
    expect(ana.transcricao?.id).toBe('transAAAAAAAA1')
    expect(ana.titulo).toBe('Consultoria Ana')
    expect(ana.duracaoMin).toBe(34)
    expect(g[0]!.titulo).toBe('Reunião Pedro')
  })
})

describe('reuniões: transcrição', () => {
  it('tempos, quem fala, linhas partidas; o cabeçalho fica de fora', () => {
    expect(segundos('00:10:31')).toBe(631)
    expect(segundos('12:31')).toBe(751)
    expect(segundos('olá')).toBeNull()
    const fs = lerTranscricao(TRANSCRICAO)
    expect(fs.map((x) => x.quem)).toEqual(['Gui', 'Ana Exemplo', 'Ana Exemplo', 'Gui'])
    expect(fs[1]).toEqual({ t: 0, quem: 'Ana Exemplo', texto: 'Tudo, obrigada. continuação da frase da Ana' })
    expect(fs[2]!.t).toBe(631)
  })

  it('sem tempos também lê', () => {
    expect(lerTranscricao('Gui: olá\nAna: olá')).toEqual([{ t: null, quem: 'Gui', texto: 'olá' }, { t: null, quem: 'Ana', texto: 'olá' }])
  })

  it('excerto à volta da palavra', () => {
    expect(excerto('a'.repeat(300) + ' preço alto ' + 'b'.repeat(300), 'preço')).toMatch(/^….*preço alto.*…$/)
  })
})

describe('reuniões: vídeo', () => {
  it('passa o Range ao Drive e devolve 206 com os cabeçalhos certos', async () => {
    let pedido: RequestInit | undefined
    let url = ''
    const r = await servirVideo(async (u, i) => {
      url = u
      pedido = i
      return new Response('xy', { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-1/100', 'set-cookie': 'x=1' } })
    }, 'tok', 'videoAAAAAAAA1', 'bytes=0-1')
    expect(url).toContain('/files/videoAAAAAAAA1?alt=media')
    expect((pedido!.headers as Record<string, string>)['Range']).toBe('bytes=0-1')
    expect(r.status).toBe(206)
    expect(r.headers.get('content-range')).toBe('bytes 0-1/100')
    expect(r.headers.get('set-cookie')).toBeNull()
  })

  it('recusa ids e Range inválidos', async () => {
    let chamou = false
    const r = await servirVideo(async () => ((chamou = true), new Response('')), 'tok', '../../etc', null)
    expect(r.status).toBe(404)
    expect(chamou).toBe(false)
    let h: Record<string, string> = {}
    await servirVideo(async (_u, i) => ((h = i!.headers as Record<string, string>), new Response('')), 'tok', 'videoAAAAAAAA1', 'bytes=0-1\r\nX: y')
    expect(h['Range']).toBeUndefined()
  })
})

describe('reuniões: serviço', () => {
  const montar = () => {
    const repo = new SqliteRepo(':memory:')
    repo.migrar()
    repo.conexao
      .prepare("INSERT INTO chamada (doc_id, meet, inicio, titulo, notas, analise, contacto) VALUES ('notasAAAAAAAA1', NULL, '2026-12-09T12:49:00Z', 'Consultoria Ana', 'Notas: falaram do preço.', ?, ?)")
      .run(JSON.stringify(ANALISE), JSON.stringify({ tipo: 'lead', id: '716b6c20-8550-4867-be45-43e5cdb66a5e', nome: 'Ana Exemplo', empresa: null, email: null }))
    const cfg = new Map<string, string>()
    const handlers = new Map<string, (...a: unknown[]) => unknown>()
    let ficheiros = [
      { id: 'notasAAAAAAAA1', name: 'Reunião iniciada a 2026 12 09 12 49 WET – Notas do Gemini', mimeType: 'application/vnd.google-apps.document', createdTime: '2026-12-09T13:30:00Z' },
      { id: 'videoAAAAAAAA1', name: 'Consultoria Ana - 2026/12/09 12:50 WET - Recording', mimeType: 'video/mp4', createdTime: '2026-12-09T13:30:00Z', videoMediaMetadata: { durationMillis: '2040000' } },
      { id: 'videoBBBBBBBB2', name: 'Reunião Pedro - 2026/12/09 15:00 WET - Recording', mimeType: 'video/mp4', createdTime: '2026-12-09T15:30:00Z' },
      { id: 'outroCCCCCCCC3', name: 'Reel de cliente', mimeType: 'video/mp4', createdTime: '2026-12-09T15:30:00Z' },
    ]
    const exportados: string[] = []
    const fetcher = async (url: string): Promise<Response> => {
      if (url.includes('/drive/v3/files?')) return Response.json({ files: ficheiros })
      if (url.includes('/export?')) {
        exportados.push(url)
        return new Response(TRANSCRICAO)
      }
      if (url.includes('alt=media')) return new Response('vid', { status: 200, headers: { 'content-type': 'video/mp4' } })
      return new Response('{}', { status: 404 })
    }
    const gerados: string[] = []
    const abertos: string[] = []
    const s = registarReunioes({
      ipcMain: { handle: (c: string, h: (...a: unknown[]) => unknown) => void handlers.set(c, h) } as never,
      db: repo.conexao,
      lerConfig: (c) => cfg.get(c) ?? null,
      gravarConfig: (c, v) => void cfg.set(c, v),
      fetcher,
      token: async () => 'tok',
      google: async () => ({ ligada: true, conta: 'eu@x.pt' }),
      abrirBrowser: (u) => void abertos.push(u),
      chaveGemini: async () => 'chave',
      emitir: () => {},
      gerar: async (p) => (gerados.push(p.prompt), JSON.stringify({ ...ANALISE, nota: 5 })),
    })
    const chamar = (c: string, ...a: unknown[]) => handlers.get(c)!({}, ...a)
    return { s, chamar, exportados, gerados, abertos, mudar: (x: typeof ficheiros) => (ficheiros = x), base: () => ficheiros }
  }

  it('importa, liga à chamada (contacto e análise) e não duplica', async () => {
    const t = montar()
    expect(await t.s.atualizar()).toEqual({ novas: 2 })
    const l = (await t.chamar('reunioes:listar')) as Reuniao[]
    expect(l).toHaveLength(2)
    const ana = l.find((r) => r.temNotas)!
    expect(ana.contacto?.nome).toBe('Ana Exemplo')
    expect(ana.analise?.nota).toBe(8)
    expect(ana.temVideo).toBe(true)
    expect(ana.duracaoMin).toBe(34)
    expect(await t.s.atualizar()).toEqual({ novas: 0 })
    t.s.parar()
  })

  it('uma transcrição que chega depois junta-se à reunião que já existe', async () => {
    const t = montar()
    await t.s.atualizar()
    t.mudar([...t.base(), { id: 'transAAAAAAAA1', name: 'Consultoria Ana - 2026/12/09 12:50 WET - Transcrição', mimeType: 'application/vnd.google-apps.document', createdTime: '2026-12-09T13:40:00Z' }])
    expect(await t.s.atualizar()).toEqual({ novas: 0 })
    const ana = ((await t.chamar('reunioes:listar')) as Reuniao[]).find((r) => r.temNotas)!
    expect(ana.temTranscricao).toBe(true)
    const c = (await t.chamar('reunioes:abrir', ana.id)) as ReuniaoCompleta
    expect(c.falas).toHaveLength(4)
    expect(t.exportados).toHaveLength(1)
    await t.s.atualizar()
    expect(t.exportados).toHaveLength(1)
    t.s.parar()
  })

  it('resume com o Gemini só quando não há análise da chamada', async () => {
    const t = montar()
    t.mudar([...t.base(), { id: 'transBBBBBBBB2', name: 'Reunião Pedro - 2026/12/09 15:00 WET - Transcrição', mimeType: 'application/vnd.google-apps.document', createdTime: '2026-12-09T15:40:00Z' }])
    await t.s.atualizar()
    const l = (await t.chamar('reunioes:listar')) as Reuniao[]
    const pedro = l.find((r) => r.titulo === 'Reunião Pedro')!
    const ana = l.find((r) => r.temNotas)!
    expect(((await t.chamar('reunioes:resumir', pedro.id)) as Reuniao).analise?.nota).toBe(5)
    expect(((await t.chamar('reunioes:resumir', ana.id)) as Reuniao).analise?.nota).toBe(8)
    expect(t.gerados).toHaveLength(1)
    expect(t.gerados[0]).toContain('O preço assusta-me')
    t.s.parar()
  })

  it('procura em todas as transcrições e notas, com LIKE escapado', async () => {
    const t = montar()
    await t.s.atualizar()
    const r = (await t.chamar('reunioes:procurar', 'preço')) as ResultadoPesquisa[]
    expect(r).toHaveLength(1)
    expect(r[0]!.titulo).toBe('Ana Exemplo')
    expect(await t.chamar('reunioes:procurar', '%')).toEqual([])
    expect(await t.chamar('reunioes:procurar', 'x')).toEqual([])
    t.s.parar()
  })

  it('vídeo só de reuniões que existem; Drive abre pelo id guardado', async () => {
    const t = montar()
    await t.s.atualizar()
    const [r] = (await t.chamar('reunioes:listar')) as Reuniao[]
    expect((await t.s.video(r!.id, null)).status).toBe(200)
    expect((await t.s.video(999, null)).status).toBe(404)
    expect((await t.s.video(Number.NaN, null)).status).toBe(404)
    await t.chamar('reunioes:abrirDrive', r!.id)
    expect(t.abertos[0]).toMatch(/^https:\/\/drive\.google\.com\/file\/d\/video[A-Z]+\d\/view$/)
    await expect(t.chamar('reunioes:abrir', 'x')).rejects.toThrow('Reunião inválida')
    t.s.parar()
  })
})
