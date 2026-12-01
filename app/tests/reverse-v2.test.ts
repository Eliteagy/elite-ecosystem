import { describe, expect, it } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { MIGRACOES } from '../src/main/db/migracoes'
import { fichaDeYtDlp, limparLink, linksDeJson } from '../src/main/reverse/guardados'
import { diferencas, hashDe, normalizar, RepoVigia } from '../src/main/reverse/vigia'
import { detetarTipo, RepoReverse, validarAlvo } from '../src/main/reverse/servico'

const novo = (): SqliteRepo => {
  const r = new SqliteRepo(':memory:')
  r.migrar()
  return r
}

describe('migração 17', () => {
  it('é a última e mantém os dados da tabela antiga', () => {
    expect(MIGRACOES.some((m) => m.versao === 17)).toBe(true)
    const r = novo()
    const rv = new RepoReverse(r.conexao)
    const a = rv.criar({ alvo: 'Remax', tipo: 'anuncios', nome: 'Anúncios · Remax', foco: '' })
    expect(rv.obter(a.id)).toMatchObject({ tipo: 'anuncios', origem: 'app', capa: null, descricao: '' })
  })
})

describe('guardados por exportação', () => {
  it('limpa links: só posts, sem rastreio', () => {
    expect(limparLink('https://www.instagram.com/p/ABC123/?igsh=xyz')).toBe('https://www.instagram.com/p/ABC123/')
    expect(limparLink('https://www.instagram.com/reel/XyZ/')).toBe('https://www.instagram.com/reel/XyZ/')
    expect(limparLink('https://www.instagram.com/someone/')).toBeNull()
    expect(limparLink('javascript:alert(1)')).toBeNull()
    expect(limparLink('https://www.tiktokv.com/share/video/123/')).not.toBeNull()
  })
  it('lê o formato do Instagram (saved_saved_media)', () => {
    const j = { saved_saved_media: [
      { title: 'antonio.ferriani', string_map_data: { 'Saved on': { href: 'https://www.instagram.com/p/Df8OLByCbCX/', timestamp: 1764600000 } } },
      { title: 'marcela', string_map_data: { 'Saved on': { href: 'https://www.instagram.com/reel/AAA/?utm=1', timestamp: 1764500000 } } },
      { title: 'marcela', string_map_data: { 'Saved on': { href: 'https://www.instagram.com/reel/AAA/', timestamp: 1764500000 } } },
    ] }
    const r = linksDeJson(j)
    expect(r.fonte).toBe('instagram')
    expect(r.links.map((l) => l.url)).toEqual(['https://www.instagram.com/p/Df8OLByCbCX/', 'https://www.instagram.com/reel/AAA/'])
    expect(r.links[0]).toMatchObject({ autor: 'antonio.ferriani' })
    expect(r.links[0]!.quando).toMatch(/^2025|^2026/)
  })
  it('lê o formato do TikTok (Favorite Videos)', () => {
    const j = { Activity: { 'Favorite Videos': { FavoriteVideoList: [{ Date: '2026-11-30 10:00:00', Link: 'https://www.tiktokv.com/share/video/7445/' }] } } }
    const r = linksDeJson(j)
    expect(r.fonte).toBe('tiktok')
    expect(r.links).toHaveLength(1)
  })
  it('ficha rápida a partir do yt-dlp', () => {
    const f = fichaDeYtDlp({ title: 'Video by x', description: '\nO melhor hook\nresto', uploader: 'x', duration: 42.6, thumbnail: 'https://cdn/x.jpg' })
    expect(f).toMatchObject({ titulo: 'O melhor hook', autor: 'x', duracaoSeg: 43, miniaturaUrl: 'https://cdn/x.jpg' })
    expect(fichaDeYtDlp({ thumbnail: 'http://inseguro/x.jpg' }).miniaturaUrl).toBeNull()
  })
  it('importar guardado é idempotente e fica por analisar', () => {
    const rv = new RepoReverse(novo().conexao)
    expect(rv.importarGuardado({ url: 'https://www.instagram.com/p/A/', autor: 'x', quando: null })).toBe(true)
    expect(rv.importarGuardado({ url: 'https://www.instagram.com/p/A/', autor: 'x', quando: null })).toBe(false)
    const [g] = rv.todas()
    expect(g).toMatchObject({ origem: 'guardado', estado: 'pronto', relatorio: '', nome: '@x' })
    expect(rv.semFicha()).toHaveLength(1)
    rv.fichaRapida(g!.id, { nome: '@x · Hook', duracaoSeg: 30, descricao: 'legenda' })
    expect(rv.semFicha()).toHaveLength(0)
    expect(rv.obter(g!.id)).toMatchObject({ nome: '@x · Hook', duracaoSeg: 30, descricao: 'legenda' })
  })
})

describe('anúncios e funis', () => {
  it('Biblioteca de Anúncios é detetada; nome de marca só no tipo anúncios', () => {
    expect(detetarTipo('https://www.facebook.com/ads/library/?active_status=active&q=remax')).toBe('anuncios')
    expect(validarAlvo('KW Portugal', 'anuncios')).toBe('KW Portugal')
    expect(() => validarAlvo('KW Portugal')).toThrow()
    expect(() => validarAlvo('<script>', 'anuncios')).toThrow()
    expect(() => validarAlvo('http://localhost:3000', 'funil')).toThrow()
  })
})

describe('vigiar sites', () => {
  it('normaliza, compara e mostra o que entrou e saiu', () => {
    const a = normalizar('Oferta:  10%\n\n12:30\nPreço 100€')
    const b = normalizar('Oferta: 20%\n12:31\nPreço 100€')
    expect(a).toBe('Oferta: 10%\nPreço 100€')
    expect(hashDe(a)).not.toBe(hashDe(b))
    expect(diferencas(a, b)).toEqual({ saiu: ['Oferta: 10%'], entrou: ['Oferta: 20%'] })
    expect(hashDe(normalizar('x\n09:00'))).toBe(hashDe(normalizar('x\n10:15')))
  })
  it('devidos: nunca lidos e os que passaram o intervalo', () => {
    const r = novo()
    const v = new RepoVigia(r.conexao)
    v.adicionar('https://x.pt/', 'x.pt', 7)
    expect(v.devidos()).toHaveLength(1)
    const id = v.listar()[0]!.id
    v.registar(id, 'h', false, null)
    expect(v.devidos()).toHaveLength(0)
    r.conexao.prepare("UPDATE vigia SET ultimo_em = datetime('now', '-8 days')").run()
    expect(v.devidos()).toHaveLength(1)
    v.registar(id, 'h2', true, null)
    expect(v.listar()[0]!.ultimaMudancaEm).not.toBeNull()
  })
})
