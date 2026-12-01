import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { ConteudoRepo, validarHook, validarSlides } from '../src/main/conteudo/repo'
import { HOOKS_SEMENTE } from '../src/main/conteudo/semente'
import { gerarHooks, lerPedidoHooks } from '../src/main/conteudo/hooks'
import { estrategiaParaMd, gerarEstrategia, lerPedidoEstrategia } from '../src/main/conteudo/estrategias'
import { caminhoImagem, escreverCarrossel, lerPedidoCarrossel } from '../src/main/conteudo/carrosseis'
import { htmlSlide } from '../src/shared/carrossel-html'
import { MODELOS_ESTRATEGIA } from '../src/shared/conteudo'
import { carregarFiltro, Filtro } from '../src/main/filtro'

const CEREBRO = resolve(__dirname, '..', '..', 'cerebro')
const temFiltro = existsSync(join(CEREBRO, 'conhecimento', 'proibidas-pt.json'))
const filtro = (): Filtro => (temFiltro ? carregarFiltro(CEREBRO) : new Filtro([], {}, 1))

let sql: SqliteRepo
let repo: ConteudoRepo
beforeEach(() => {
  sql = new SqliteRepo(':memory:')
  sql.migrar()
  repo = new ConteudoRepo(sql.conexao)
  repo.semear()
})

describe('biblioteca de hooks', () => {
  it('semeia hooks e estruturas uma vez só (idempotente)', () => {
    const n = repo.listarHooks().length
    expect(n).toBe(HOOKS_SEMENTE.length)
    repo.semear()
    expect(repo.listarHooks().length).toBe(n)
    const e = repo.listarEstruturas()
    expect(e.map((x) => x.nome)).toContain('Estrutura que escala')
    expect(e[0]!.passos.length).toBe(6)
  })

  it('nenhum hook da semente vem marcado como funcionou', () => {
    expect(repo.listarHooks().some((h) => h.funcionou)).toBe(false)
  })

  it('guardar, marcar ★ e apagar; ★ sobem para os exemplos', () => {
    const h = repo.guardarHook(validarHook({ texto: 'A tua casa está à venda há 3 meses?', tipo: 'pergunta', perfil: 'Vitor' }))
    expect(repo.guardarHook(validarHook({ texto: 'A tua casa está à venda há 3 meses?', tipo: 'dor' })).id).toBe(h.id)
    repo.marcarHook(h.id, true, '41 leads')
    expect(repo.listarHooks()[0]!.id).toBe(h.id)
    expect(repo.exemplosHooks('Vitor')).toEqual(['A tua casa está à venda há 3 meses?'])
    expect(repo.exemplosHooks('Outro')).toEqual([])
    expect(repo.apagarHook(h.id)).toBe(true)
  })

  it('valida o que vem do renderer', () => {
    expect(() => validarHook({ texto: 'ab' })).toThrow()
    expect(validarHook({ texto: 'Um hook válido aqui', tipo: 'inventado' }).tipo).toBe('curiosidade')
    expect(() => lerPedidoHooks({ tema: '' })).toThrow()
    expect(lerPedidoHooks({ tema: 'casas', n: 99 }).n).toBe(12)
  })

  it('gerar: tira repetidos e o que já existe, guarda o perfil', async () => {
    const gerar = async (): Promise<string> =>
      JSON.stringify({ hooks: [{ texto: 'Seguidores não pagam comissões.', tipo: 'contraste' }, { texto: 'Quantos proprietários te seguiram este mês?', tipo: 'pergunta' }, { texto: 'Quantos proprietários te seguiram este mês?', tipo: 'pergunta' }] })
    const r = await gerarHooks(lerPedidoHooks({ tema: 'seguidores', perfil: 'Elite Agency', n: 6 }), {
      chave: async () => 'k',
      filtro,
      gerar,
      exemplos: [],
      existentes: repo.listarHooks().map((h) => h.texto),
    })
    expect(r.hooks.map((h) => h.texto)).toEqual(['Quantos proprietários te seguiram este mês?'])
    expect(r.hooks[0]!.perfil).toBe('Elite Agency')
  })

  it('sem chave do Gemini dá erro claro', async () => {
    await expect(gerarHooks(lerPedidoHooks({ tema: 'x casas' }), { chave: async () => null, filtro, exemplos: [], existentes: [] })).rejects.toThrow(/chave do Gemini/)
  })
})

describe('estratégias', () => {
  it('Mantra 3-2-2: 7 dias, 3 mantra, 2 interesse, 2 ao vivo', async () => {
    const m = MODELOS_ESTRATEGIA.find((x) => x.id === 'mantra-322')!
    expect(m.semana.filter((t) => t === 'mantra').length).toBe(3)
    expect(m.semana.filter((t) => t === 'interesse').length).toBe(2)
    expect(m.semana.filter((t) => t === 'ao-vivo').length).toBe(2)
    const gerar = async (): Promise<string> => JSON.stringify({ dias: Array.from({ length: 7 }, (_, i) => ({ formato: 'reel', ideia: `ideia ${i}`, hook: `hook ${i}` })) })
    const p = lerPedidoEstrategia({ modelo: 'mantra-322', cliente: 'Vitor', mantra: 'Casas vendem-se pela história.', interesses: ['surf'], aoVivo: ['visitas'] })
    const e = repo.guardarEstrategia(await gerarEstrategia(p, { chave: async () => 'k', filtro, gerar, exemplos: [] }))
    expect(e.semana.length).toBe(7)
    expect(e.semana.map((d) => d.tipo)).toEqual(m.semana)
    expect(e.semana[0]!.dia).toBe('Segunda')
    const md = estrategiaParaMd(e)
    expect(md).toContain('| Domingo | Interesse |')
    expect(md).toContain('Casas vendem-se pela história.')
  })

  it('recusa estratégia desconhecida', () => {
    expect(() => lerPedidoEstrategia({ modelo: 'xyz' })).toThrow()
  })
})

describe('carrosséis', () => {
  it('escreve, guarda e gera HTML 1080×1350 escapado', async () => {
    const gerar = async (): Promise<string> =>
      JSON.stringify({ slides: [{ titulo: '5 erros <b>caros</b>', texto: '', consulta: 'house' }, { titulo: 'Fotos à noite', texto: 'A luz amarela tira metros.', consulta: 'dark room' }, { titulo: 'Comenta CASA', texto: '', consulta: '' }] })
    const p = lerPedidoCarrossel({ template: 'lista', tema: '5 erros que fazem uma casa ficar à venda', handle: '@elite agency!' })
    expect(p.handle).toBe('@eliteagency')
    const slides = await escreverCarrossel(p, { chave: async () => 'k', filtro, gerar, exemplos: [] })
    const c = repo.criarCarrossel({ template: p.template, cliente: p.cliente, tema: p.tema, handle: p.handle, slides: slides.map(({ titulo, texto, imagem }) => ({ titulo, texto, imagem })) })
    expect(c.slides.length).toBe(3)
    const html = htmlSlide(c, 0, '')
    expect(html).toContain('width:1080px;height:1350px')
    expect(html).toContain('&lt;b&gt;caros&lt;/b&gt;')
    expect(html).toContain('1 / 3')
    expect(htmlSlide(c, 2, '')).toContain('border:6px solid')
  })

  it('valida slides e caminhos de imagem (nunca fora da pasta)', () => {
    expect(() => validarSlides([])).toThrow()
    expect(validarSlides([{ titulo: 'a', texto: 'b', imagem: 1 }])[0]!.imagem).toBe('')
    const dir = mkdtempSync(join(tmpdir(), 'cnt-'))
    try {
      expect(caminhoImagem(dir, '../../segredo.jpg')).toBeNull()
      expect(caminhoImagem(dir, 'nao-existe.jpg')).toBeNull()
      expect(caminhoImagem(dir, 'x.exe')).toBeNull()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('recusa template desconhecido', () => {
    expect(() => lerPedidoCarrossel({ template: 'nada', tema: 'abc' })).toThrow()
  })
})

afterEach(() => {
  sql.conexao.close()
})

describe('migração 14', () => {
  it('segue a 13 e só cria tabelas novas', async () => {
    const { MIGRACOES } = await import('../src/main/db/migracoes')
    const i = MIGRACOES.findIndex((x) => x.versao === 14)
    const m = MIGRACOES[i]!
    expect(MIGRACOES[i - 1]!.versao).toBe(13)
    expect(m.sql).not.toMatch(/ALTER|DROP|DELETE/i)
  })
})
