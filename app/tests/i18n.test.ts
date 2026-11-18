import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DIC, traduzir } from '../src/renderer/src/i18n-dic'
import { parseAprendizagens, parseEstruturas, parseIndexVencedores, winnerNn } from '../src/shared/biblioteca'

const SRC = join(__dirname, '..', 'src', 'renderer', 'src')
const entradas = Object.entries(DIC) as Array<[string, { pt: string; en: string }]>
const marcadores = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort()

describe('i18n PT/EN', () => {
  it('cada chave tem PT e EN nao vazios', () => {
    const falta = entradas.filter(([, v]) => !v.pt?.trim() || !v.en?.trim()).map(([k]) => k)
    expect(falta).toEqual([])
  })
  it('PT e EN usam os mesmos {marcadores}', () => {
    const mal = entradas.filter(([, v]) => marcadores(v.pt).join() !== marcadores(v.en).join()).map(([k]) => k)
    expect(mal).toEqual([])
  })
  it('cada t(\'chave\') usado no renderer existe no dicionario', () => {
    const usadas = new Set<string>()
    for (const f of readdirSync(SRC).filter((n) => /\.tsx?$/.test(n) && !n.startsWith('i18n'))) {
      for (const m of readFileSync(join(SRC, f), 'utf8').matchAll(/\bt\(\s*'([^']+)'/g)) usadas.add(m[1] as string)
    }
    expect(usadas.size).toBeGreaterThan(20)
    expect([...usadas].filter((k) => !(k in DIC))).toEqual([])
  })
  it('traduz com variaveis e cai na chave se nao existe', () => {
    expect(traduzir('en', 'top.selected', { n: 3 })).toBe('3 selected')
    expect(traduzir('pt', 'top.selected', { n: 3 })).toBe('3 selecionados')
    expect(traduzir('pt', 'nao.existe')).toBe('nao.existe')
  })
})

describe('leitores da biblioteca', () => {
  it('winnerNn: VET_VEN_NNv -> NN', () => {
    expect(winnerNn('VET_VEN_161')).toBe('16')
    expect(winnerNn('VET_VEN_091')).toBe('09')
    expect(winnerNn('VET_EST_A1')).toBeNull()
  })
  it('INDEX dos vencedores: dias e pasta', () => {
    const md = '| Rank | Format | Advertiser | Evidence | Aspect | Folder |\n|---|---|---|---|---|---|\n| 1 | Phone | Housecall Pro | AD-LEVEL: active, 452 days running (Ad Library) | 1:1 | 16-housecall |\n| 13 | Quote | Google | FORMAT-LEVEL: x | 1:1 | 01-testimonial |'
    const v = parseIndexVencedores(md)
    expect(v.map((x) => [x.nn, x.dias])).toEqual([['16', 452], ['01', null]])
  })
  it('estruturas e correcoes do copy-dono', () => {
    const md = '## Estruturas dele\n\n### E1. Guião vet\n1. Posse\n2. Dor\n\n## Correcções (x)\n\n- 16-11 · Copy: "200 mil" → "200.000€"\n- sem data'
    expect(parseEstruturas(md)[0]).toMatchObject({ id: 'E1', passos: ['Posse', 'Dor'] })
    expect(parseAprendizagens(md, /Correc/i)).toEqual([{ data: '16-11', etiqueta: 'Copy', texto: '"200 mil" → "200.000€"' }])
  })
})
