import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { ServicoSpy } from '../src/main/spy/servico'
import { NucleoCopiloto } from '../src/main/copiloto/nucleo'
import { DIC } from '../src/renderer/src/i18n-dic'
import { contarNovos, ESTADOS_REC, ESTILOS_PADRAO, lerAnunciante, lerData, lerInicio, lerIndexTelegram, ORIGENS, TIPOS_REC, urlBibliotecaMeta } from '../src/shared/spy'

const HOJE = new Date('2026-11-17T12:00:00Z')

describe('leitor de datas e anunciante (PT + EN)', () => {
  const casos: Array<[string, string, number]> = [
    ['Started running on 12 Mar 2026', '2026-03-12', 250],
    ['Started running on Nov 10, 2026', '2026-11-10', 7],
    ['Começou a ser veiculado em 12 de mar de 2026', '2026-03-12', 250],
    ['Começou a ser veiculado em 3 de novembro de 2026', '2026-11-03', 14],
    ['Começou a ser veiculado em 17/11/2026', '2026-11-17', 0],
    ['Started running on 2026-01-01 · Platforms', '2026-01-01', 320],
    ['Começou a ser publicado a 19/05/2026', '2026-05-19', 182],
    ['Começou a ser veiculado em 5 de março de 2025', '2025-03-05', 622],
  ]
  for (const [txt, inicio, dias] of casos)
    it(`${txt.slice(0, 48)} -> ${dias} dias`, () => expect(lerInicio(txt, HOJE)).toEqual({ inicio, dias }))
  it('sem marcador, ou data impossivel -> null (nunca inventa)', () => {
    expect(lerInicio('Library ID: 123 Active', HOJE)).toBeNull()
    expect(lerInicio('Started running on 31 Feb 2026', HOJE)).toBeNull()
    expect(lerData('lixo')).toBeNull()
  })
  it('anunciante: a linha antes de Sponsored/Patrocinado', () => {
    expect(lerAnunciante('Active\nLibrary ID: 99\nStarted running on 1 Jan 2026\nPlatforms\nAnunciante Exemplo\nSponsored\nTexto')).toBe('Anunciante Exemplo')
    expect(lerAnunciante('Ativo\nID da biblioteca: 99\nJobber\nPatrocinado\nx')).toBe('Jobber')
  })
  it('novos desde a ultima visita conta so os posteriores e diz quantos leu', () => {
    const segs = ['Library ID: 1 Started running on 10 Nov 2026', 'Library ID: 2 Started running on 1 Jan 2026', 'Library ID: 3 sem data']
    expect(contarNovos(segs, '2026-11-01T00:00:00Z')).toEqual({ novos: 1, lidos: 2 })
    expect(contarNovos(['lixo'], '2026-11-01T00:00:00Z')).toEqual({ novos: 0, lidos: 0 })
  })
  it('URL da Biblioteca: pais, midia, 60 dias', () => {
    const u = urlBibliotecaMeta('serviços locais', { pais: 'pt', ativosHaDias: 60, hoje: HOJE })
    expect(u).toContain('country=PT')
    expect(u).toContain('active_status=active')
    expect(decodeURIComponent(u)).toContain('start_date[max]=2026-09-18')
    expect(decodeURIComponent(u)).toContain('q=serviços+locais')
  })
})

let repo: SqliteRepo
let raizTmp: string
let spy: ServicoSpy
let lr: number
let segundo: number

beforeEach(() => {
  repo = new SqliteRepo(':memory:')
  repo.migrar()
  repo.semear()
  raizTmp = mkdtempSync(join(tmpdir(), 'spy-'))
  mkdirSync(join(raizTmp, 'telegram'), { recursive: true })
  spy = new ServicoSpy({ repo, pasta: join(raizTmp, 'recomendacoes'), pastaTelegram: join(raizTmp, 'telegram'), agora: () => HOJE })
  const es = repo.listarEspacos()
  lr = es.find((e) => e.nome === 'Espaço Exemplo')!.id
  segundo = es.find((e) => e.nome === 'Espaço Segundo')!.id
})
const PNG = Buffer.from('89504e470d0a1a0a', 'hex')

describe('recomendacoes: guardar, listar, estado', () => {
  it('guarda ref.png + meta.json na pasta certa e na tabela', () => {
    const r = spy.guardar({ espacoId: lr, origem: 'meta', url: 'https://x', anunciante: 'Jobber', dias: 98, inicio: '2026-08-11', tipo: 'estatico', estilos: ['UGC'], nota: 'gosto' }, PNG)
    const dir = resolve(raizTmp, 'recomendacoes', r.id)
    expect(existsSync(join(dir, 'ref.png'))).toBe(true)
    expect(readFileSync(join(dir, 'ref.png')).equals(PNG)).toBe(true)
    expect(JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')).anunciante).toBe('Jobber')
    expect(r.estado).toBe('novo')
    expect(r.ficheiros).toEqual(['ref.png'])
    expect(spy.listar(lr).map((x) => x.id)).toEqual([r.id])
    expect(spy.caminhoImagem(r.id)).toBe(join(dir, 'ref.png'))
  })
  it('estado muda, persiste e rejeita valor desconhecido', () => {
    const r = spy.guardar({ espacoId: lr, origem: 'link', url: 'https://x' })
    expect(spy.mudarEstado(lr, r.id, 'em_teste').estado).toBe('em_teste')
    expect(spy.listar(lr)[0]!.estado).toBe('em_teste')
    expect(JSON.parse(readFileSync(join(raizTmp, 'recomendacoes', r.id, 'meta.json'), 'utf8')).estado).toBe('em_teste')
    expect(() => spy.mudarEstado(lr, r.id, 'virou_ouro')).toThrow()
    expect(ESTADOS_REC).toHaveLength(5)
  })
  it('valores fora da lista caem em defaults seguros', () => {
    const r = spy.guardar({ espacoId: lr, origem: 'meta', tipo: 'xpto' as never, dias: -4, inicio: 'ontem' })
    expect(r.tipo).toBe('estatico')
    expect(r.dias).toBeNull()
    expect(r.inicio).toBeNull()
    expect(() => spy.guardar({ espacoId: lr, origem: 'orkut' as never })).toThrow()
  })
  it('a captura so escreve DENTRO da pasta de recomendacoes (id suspeito recusado)', () => {
    for (const mau of ['../fora', 'rec-..\\x', 'rec-/abs', '..', 'x']) expect(() => spy.pastaDe(mau)).toThrow()
    const r = spy.guardar({ espacoId: lr, origem: 'meta' }, PNG)
    expect(spy.pastaDe(r.id).startsWith(resolve(raizTmp, 'recomendacoes'))).toBe(true)
    expect(spy.caminhoImagem('rec-nao-existe-000')).toBeNull()
  })
  it('ficheiro arrastado: so extensoes de midia', () => {
    const f = join(raizTmp, 'a.exe')
    writeFileSync(f, 'x')
    expect(() => spy.guardar({ espacoId: lr, origem: 'ficheiro' }, null, f)).toThrow()
    const v = join(raizTmp, 'a.mp4')
    writeFileSync(v, 'x')
    expect(spy.guardar({ espacoId: lr, origem: 'ficheiro', tipo: 'video' }, null, v).ficheiros).toEqual(['video.mp4'])
  })
  it('isolamento por espaco: lista, contagem e mudanca de estado', () => {
    const a = spy.guardar({ espacoId: lr, origem: 'meta', anunciante: 'A' })
    spy.guardar({ espacoId: segundo, origem: 'meta', anunciante: 'B' })
    expect(spy.listar(lr).map((x) => x.anunciante)).toEqual(['A'])
    expect(spy.listar(segundo).map((x) => x.anunciante)).toEqual(['B'])
    expect(spy.contarNovos(lr)).toBe(1)
    expect(() => spy.mudarEstado(segundo, a.id, 'em_teste')).toThrow(/not found/)
    expect(spy.listar(lr)[0]!.estado).toBe('novo')
  })
  it('seguidos: LR com Jobber, Housecall Pro, PetDesk; Segundo vazia; semear e idempotente', () => {
    spy.semear()
    spy.semear()
    expect(spy.seguidos(lr).map((s) => s.nome)).toEqual(['Jobber', 'Housecall Pro', 'PetDesk'])
    expect(spy.seguidos(segundo)).toEqual([])
    const s = spy.seguidos(lr)[0]!
    expect(spy.visitar(lr, s.id, 3)[0]).toMatchObject({ ultimosNovos: 3 })
    expect(spy.arquivarSeguido(segundo, s.id).length).toBe(0)
    expect(spy.seguidos(lr)).toHaveLength(3)
    expect(spy.arquivarSeguido(lr, s.id)).toHaveLength(2)
  })
  it('estilos: padrao do prototipo, editaveis e guardados', () => {
    expect(spy.estilos()).toEqual(ESTILOS_PADRAO)
    spy.guardarEstilos(['A', 'A', ' B ', ''])
    expect(spy.estilos()).toEqual(['A', 'B'])
    expect(TIPOS_REC).toEqual(['estatico', 'video', 'carrossel'])
    expect(ORIGENS).toContain('telegram')
  })
})

describe('Telegram entra na mesma lista, sem duplicar', () => {
  const idx = [
    JSON.stringify({ ficheiro: 'a.jpg', nota: 'gosto deste', url: 'https://t' }),
    'lixo nao json',
    JSON.stringify({ file: 'b.mp4', caption: 'video bom', espaco: 'Espaço Segundo' }),
    JSON.stringify({ ficheiro: 'a.jpg', nota: 'repetido no indice' }),
    JSON.stringify({ nota: 'sem ficheiro' }),
  ].join('\n')
  it('le o INDEX tolerante e deduplica por ficheiro', () => {
    expect(lerIndexTelegram(idx).map((x) => x.ficheiro)).toEqual(['a.jpg', 'b.mp4'])
  })
  it('importar duas vezes nao duplica; espaco do indice manda; o resto vai para o padrao', () => {
    writeFileSync(join(raizTmp, 'telegram', 'INDEX.jsonl'), idx)
    writeFileSync(join(raizTmp, 'telegram', 'a.jpg'), PNG)
    expect(spy.importarTelegram(lr)).toEqual({ novos: 2, total: 2 })
    expect(spy.importarTelegram(lr)).toEqual({ novos: 0, total: 2 })
    expect(spy.listar(lr).map((x) => [x.origem, x.tipo, x.nota])).toEqual([['telegram', 'estatico', 'gosto deste']])
    expect(spy.listar(segundo).map((x) => x.tipo)).toEqual(['video'])
    const a = spy.listar(lr)[0]!
    expect(spy.caminhoImagem(a.id)).toBe(join(raizTmp, 'telegram', 'a.jpg'))
  })
  it('sem INDEX nao rebenta', () => expect(spy.importarTelegram(lr)).toEqual({ novos: 0, total: 0 }))
})

describe('Copiloto: list_recommendations e update_recommendation_status', () => {
  const nucleo = (modo: 'ask' | 'accept'): NucleoCopiloto =>
    new NucleoCopiloto({
      repo,
      modo: () => modo,
      contexto: () => ({ espacoId: lr, espaco: 'x', tela: 'spy', criativoId: null, criativoCodigo: null, modelo: null }),
      lerRegras: () => '',
      listarFotos: () => [],
      exportarLote: () => Promise.resolve({ pasta: null, itens: [] }),
      gravarRecomendacao: () => 'x',
      spy: { listar: (e) => spy.listar(e), mudarEstado: (e, id, st) => spy.mudarEstado(e, id, st) },
      emitir: () => undefined,
    })
  it('listar corre em ask (leitura); mudar estado pede OK em ask e corre em accept, e respeita o espaco', async () => {
    const mine = spy.guardar({ espacoId: lr, origem: 'meta', anunciante: 'A' })
    const other = spy.guardar({ espacoId: segundo, origem: 'meta', anunciante: 'B' })
    const ask = nucleo('ask')
    const l = await ask.chamar('list_recommendations', {})
    expect(l.status).toBe('ok')
    expect(JSON.stringify(l)).toContain('"A"')
    expect(JSON.stringify(l)).not.toContain('"B"')
    expect((await ask.chamar('update_recommendation_status', { id: mine.id, estado: 'a_analisar' })).status).toBe('needs_confirmation')
    expect(spy.listar(lr)[0]!.estado).toBe('novo')
    const acc = nucleo('accept')
    expect((await acc.chamar('update_recommendation_status', { id: mine.id, estado: 'a_analisar' })).status).toBe('ok')
    expect(spy.listar(lr)[0]!.estado).toBe('a_analisar')
    expect((await acc.chamar('update_recommendation_status', { id: other.id, estado: 'a_analisar' })).status).toBe('error')
  })
})

describe('i18n do Spy', () => {
  it('chaves dinamicas existem em PT e EN', () => {
    const ks = [
      ...['explorar', 'recs', 'seguidos'].map((x) => `spy.tab.${x}`),
      ...['meta', 'tiktok', 'colar'].map((x) => `spy.src.${x}`),
      ...['all', 'image', 'video'].map((x) => `spy.media.${x}`),
      ...TIPOS_REC.map((x) => `spy.tipo.${x}`),
      ...ESTADOS_REC.map((x) => `spy.st.${x}`),
      ...ORIGENS.map((x) => `spy.origin.${x}`),
      'nav.spy',
    ]
    const d = DIC as Record<string, { pt: string; en: string } | undefined>
    expect(ks.filter((k) => !d[k]?.pt?.trim() || !d[k]?.en?.trim())).toEqual([])
  })
})
