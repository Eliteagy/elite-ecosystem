import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { anunciosDoPainel, gerarLeitura, nomeCurto } from '../src/shared/leitura-anuncios'
import type { Metricas, PainelMeta } from '../src/shared/painel'

interface T { g: number; i: number; cl: number }
interface Amostra { [id: string]: { nome: string; t: T; camp: Array<{ n: string; est: string; t: T; sets: Array<{ n: string; est: string; t: T; ads: Array<{ n: string; est: string; tipo: string; t: T }> }> }> } }
const amostra = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'dashboard-dados.json'), 'utf8')) as Amostra

const met = (t: T): Metricas => ({ gasto: t.g, impressoes: t.i, alcance: 0, cliquesLink: t.cl, cliques: t.cl, leads: 0, ctr: null, cpc: null, cpm: null, cpl: null })
const sem = (s: string): string => s.replace(/\\\|/g, '|')
function painelDe(id: string): PainelMeta {
  const e = amostra[id]!
  return {
    conta: { nome: e.nome, moeda: 'EUR', lidoEm: '2026-11-17T20:00:00Z' },
    lido: true,
    totais: met(e.t),
    campanhas: e.camp.map((c, ci) => ({
      id: `c${ci}`, nome: sem(c.n), objetivo: null, estado: c.est, estadoEfetivo: c.est, orcamentoDiario: null, orcamentoTotal: null, inicio: null, fim: null, criadaEm: null,
      totais: met(c.t),
      conjuntos: c.sets.map((s, si) => ({
        id: `s${ci}${si}`, nome: sem(s.n), estado: s.est, estadoEfetivo: s.est, metaOtimizacao: null, tipoDestino: null, orcamentoDiario: null, orcamentoTotal: null, inicio: null, fim: null,
        totais: met(s.t),
        anuncios: s.ads.map((a, ai) => ({
          id: `a${ci}${si}${ai}`, nome: sem(a.n), estado: a.est, estadoEfetivo: a.est, criadaEm: null,
          criativo: { id: null, titulo: null, texto: null, miniatura: null, tipo: a.tipo, cta: null },
          totais: met(a.t), tiposAcao: [],
        })),
      })),
    })),
    serie: { conta: [], campanhas: {} },
  }
}
const ids = (p: PainelMeta): string[] => gerarLeitura(p).achados.map((a) => a.id)

describe('leitura dos anuncios (amostra real de 17/11)', () => {
  it('Segundo: custo por clique, custo por 1.000 e o melhor parado, a-travar primeiro', () => {
    const l = gerarLeitura(painelDe('3'))
    expect(l.titulo).toBe('O vídeo ganha. O estático está no ar.')
    expect(l.achados.map((a) => a.id)).toEqual(['melhor-parado', 'cpc-formato', 'cpm-formato'])
    expect(l.achados[0]!.severidade).toBe('a-travar')
    const cpc = l.achados[1]!
    expect(cpc.titulo).toBe('Cada clique custa 6× menos no vídeo')
    expect(cpc.numeroGrande).toBe('0,33 €')
    expect(cpc.viz.tipo).toBe('barras')
    if (cpc.viz.tipo === 'barras') {
      const v = Object.fromEntries(cpc.viz.itens.map((i) => [i.rotulo, i.valor]))
      expect(v['Vídeo 1']).toBe(0.33)
      expect(v['Vídeo 2']).toBe(0.66)
      expect(v['AD01']).toBe(2.06)
      expect(v['AD02']).toBe(2.78)
      expect(cpc.viz.itens.find((i) => i.rotulo === 'AD02')!.mau).toBe(true)
    }
    expect(l.achados[2]!.titulo).toBe('O vídeo chega 5× mais barato')
    expect(l.achados[0]!.numeroGrande).toBe('2')
    expect(l.achados[0]!.fazer).toBe('Reactivar Vídeo 1, pausar AD02')
  })
  it('Espaço Pessoal: campanha activa, nada no ar', () => {
    const l = gerarLeitura(painelDe('4'))
    expect(l.titulo).toBe('Campanha activa, nada no ar.')
    expect(l.achados[0]!.id).toBe('campanha-vazia')
    expect(ids(painelDe('4'))).toEqual(['campanha-vazia', 'publico-caro', 'cedo'])
    expect(l.achados[1]!.numeroGrande).toBe('36,30 €')
  })
  it('Espaço Exemplo: sem gasto = ainda sem anúncios no ar', () => {
    const l = gerarLeitura(painelDe('1'))
    expect(l.titulo).toBe('Ainda sem anúncios no ar.')
    expect(l.achados.map((a) => a.id)).toEqual(['campanha-vazia'])
  })
})

describe('leitura dos anuncios (casos limite)', () => {
  const vazio = (): PainelMeta => ({ conta: { nome: null, moeda: null, lidoEm: null }, lido: false, totais: met({ g: 0, i: 0, cl: 0 }), campanhas: [], serie: { conta: [], campanhas: {} } })
  it('conta vazia', () => {
    expect(gerarLeitura(vazio())).toEqual({ titulo: 'Ainda sem anúncios no ar.', achados: [] })
  })
  it('sem vídeo: nada de comparação de formato', () => {
    const p = painelDe('3')
    for (const c of p.campanhas) for (const s of c.conjuntos) for (const a of s.anuncios) a.criativo.tipo = 'SHARE'
    expect(ids(p)).not.toContain('cpc-formato')
    expect(ids(p)).not.toContain('cpm-formato')
  })
  it('sem cliques: sem comparação de cliques nem melhor parado', () => {
    const p = painelDe('3')
    for (const c of p.campanhas) for (const s of c.conjuntos) for (const a of s.anuncios) { a.totais.cliquesLink = 0 }
    p.totais.cliquesLink = 0
    const i = ids(p)
    expect(i).not.toContain('cpc-formato')
    expect(i).not.toContain('melhor-parado')
    expect(i).toContain('cpm-formato')
  })
  it('imagem a ganhar: títulos no feminino', () => {
    const p = painelDe('3')
    for (const c of p.campanhas) for (const s of c.conjuntos) for (const a of s.anuncios) a.criativo.tipo = a.criativo.tipo === 'VIDEO' ? 'SHARE' : 'VIDEO'
    const t = gerarLeitura(p).achados.find((a) => a.id === 'cpc-formato')!.titulo
    expect(t).toBe('Cada clique custa 6× menos na imagem')
  })
  it('nomeCurto e anunciosDoPainel', () => {
    expect(nomeCurto('AD01 | STATIC | 4:5 | X')).toBe('AD01')
    expect(nomeCurto('Novo anúncio')).toBe('Novo anúncio')
    expect(anunciosDoPainel(painelDe('3'))).toHaveLength(4)
  })
  it('nunca fala de leads', () => {
    const txt = [gerarLeitura(painelDe('3')), gerarLeitura(painelDe('4'))].flatMap((l) => [l.titulo, ...l.achados.flatMap((a) => [a.titulo, a.numeroSub])]).join(' ').toLowerCase()
    expect(txt).not.toMatch(/\blead|contacto/)
  })
})
