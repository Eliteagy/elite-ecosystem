import { describe, expect, it } from 'vitest'
import { CHAVE_REGRAS, criarAutomacoes } from '../src/main/automacoes/servico'
import { regraNova, validarRegra, validarRegraLocal } from '../src/shared/ig-automacoes'
import { caminho, cartoes, fios } from '../src/renderer/src/automacoes-fluxo'

function servico() {
  const cfg = new Map<string, string>()
  return { cfg, s: criarAutomacoes({ lerConfig: (k) => cfg.get(k) ?? null, gravarConfig: (k, v) => void cfg.set(k, v) }) }
}
const valida = () => {
  const r = regraNova('regra-teste-01', 0)
  r.regra.palavras = ['arroz']
  return r
}

describe('automações na app', () => {
  it('a regra nova só falha pela palavra-chave', () => {
    const r = validarRegraLocal(regraNova('regra-teste-01', 0))
    expect(r.ok ? '' : r.erro).toMatch(/palavra-chave/)
    expect(validarRegraLocal(valida()).ok).toBe(true)
  })
  it('o Worker continua a exigir a conta; o rascunho no PC não', () => {
    expect(validarRegra(valida().regra).ok).toBe(false)
    expect(validarRegra(valida().regra, { contaOpcional: true }).ok).toBe(true)
  })
  it('guarda, atualiza, apaga e limpa posições estranhas', () => {
    const { s, cfg } = servico()
    const r = valida()
    r.posicoes = { gatilho: { x: 10, y: 20 }, ['<script>' as 'fim']: { x: 1, y: 1 }, abertura: { x: 1e9, y: 0 } }
    const g = s.guardar(r)
    expect(g.ok).toBe(true)
    expect(s.estado().regras[0]!.posicoes).toEqual({ gatilho: { x: 10, y: 20 } })
    s.guardar({ ...valida(), regra: { ...valida().regra, nome: 'Outro nome' } })
    expect(s.estado().regras).toHaveLength(1)
    expect(s.estado().regras[0]!.regra.nome).toBe('Outro nome')
    expect(s.estado().ligado).toBe(false)
    s.apagar('regra-teste-01')
    expect(s.estado().regras).toHaveLength(0)
    expect(() => s.apagar('../x')).toThrow()
    cfg.set(CHAVE_REGRAS, '{lixo')
    expect(s.estado().regras).toEqual([])
  })
  it('recusa a regra inválida sem gravar', () => {
    const { s } = servico()
    const r = s.guardar({ ...valida(), regra: { ...valida().regra, passos: [{ tipo: 'link', texto: 'x', botao: 'y', url: 'http://x' }] } })
    expect(r.ok).toBe(false)
    expect(s.estado().regras).toHaveLength(0)
  })
})

describe('quadro', () => {
  it('cartões e fios seguem as opções da regra', () => {
    const r = valida().regra
    expect(cartoes(r)).toEqual(['gatilho', 'publica', 'abertura', 'passo-0', 'fim'])
    const c = { ...r, seguirObrigatorio: true, pedirEmail: true, respostaPublica: [] }
    expect(cartoes(c)).toEqual(['gatilho', 'abertura', 'seguir', 'email', 'passo-0', 'fim'])
    const f = fios(c, null)
    expect(f.find((x) => x.de === 'seguir' && x.para === 'email')?.tipo).toBe('sim')
    expect(f.find((x) => x.para === 'pede-seguir')?.tipo).toBe('nao')
    expect(caminho({ x: 0, y: 0, w: 100, h: 50 }, { x: 200, y: 0, w: 100, h: 50 })).toMatch(/^M100 25 C/)
  })
})
