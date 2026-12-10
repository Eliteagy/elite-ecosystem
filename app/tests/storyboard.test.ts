import { describe, expect, it } from 'vitest'
import { arrumar, blocoPorOmissao, CARTAO_W, GAP_X, textoDoStoryboard, type Plano, type Storyboard } from '../src/shared/storyboard'
import { duracaoDe, falaDe, intervalos } from '../src/main/storyboard/servico'

const plano = (n: number, bloco: Plano['bloco'], extra: Partial<Plano> = {}): Plano => ({ id: `p${n}`, n, inicio: n - 1, fim: n, frames: [], fala: '', textoEcra: '', plano: '', movimento: '', luz: '', som: '', filmar: '', nota: '', bloco, x: 0, y: 0, ...extra })

describe('storyboard', () => {
  it('cortes viram intervalos e juntam planos curtos', () => {
    expect(intervalos(10, [2, 2.2, 6])).toEqual([[0, 2.2], [2.2, 6], [6, 10]])
    expect(intervalos(5, [])).toEqual([[0, 5]])
  })
  it('limita o número de planos', () => {
    const cortes = Array.from({ length: 299 }, (_, i) => (i + 1) * 1)
    expect(intervalos(300, cortes, 120)).toHaveLength(120)
  })
  it('lê a duração do ffmpeg', () => {
    expect(duracaoDe('  Duration: 00:01:02.50, start: 0')).toBeCloseTo(62.5)
  })
  it('fala do plano pelo meio da frase', () => {
    const fr = [{ ini: 0.2, fim: 1.8, texto: 'Olá' }, { ini: 2.1, fim: 3.9, texto: 'mundo' }]
    expect(falaDe(fr, 0, 2)).toBe('Olá')
    expect(falaDe(fr, 2, 4)).toBe('mundo')
  })
  it('blocos por omissão e arrumação por bloco', () => {
    expect(blocoPorOmissao({ inicio: 0, n: 1 }, 30, 10)).toBe('hook')
    expect(blocoPorOmissao({ inicio: 28, n: 10 }, 30, 10)).toBe('cta')
    expect(blocoPorOmissao({ inicio: 10, n: 4 }, 30, 10)).toBe('meio')
    const a = arrumar([plano(1, 'hook'), plano(2, 'meio'), plano(3, 'meio'), plano(4, 'cta')])
    expect(a[1]!.x + CARTAO_W + GAP_X).toBe(a[2]!.x)
    expect(a[0]!.y).toBeLessThan(a[1]!.y)
    expect(a[3]!.y).toBeGreaterThan(a[2]!.y)
  })
  it('texto para os guiões', () => {
    const s: Storyboard = { id: 'sb-x', nome: 'Ref', origem: 'link', fonte: '', baseId: null, para: null, duracao: 4, planos: [plano(1, 'hook', { fala: 'Sabias que' })], notas: [], estado: 'pronto', passo: '', erro: null, criadoEm: '' }
    expect(textoDoStoryboard(s)).toContain('P01 0:00.0')
    expect(textoDoStoryboard(s)).toContain('"Sabias que"')
  })
})
