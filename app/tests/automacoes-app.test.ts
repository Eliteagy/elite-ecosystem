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
  it('guarda, atualiza, apaga e limpa posições estranhas', async () => {
    const { s, cfg } = servico()
    const r = valida()
    r.posicoes = { gatilho: { x: 10, y: 20 }, ['<script>' as 'fim']: { x: 1, y: 1 }, abertura: { x: 1e9, y: 0 } }
    const g = await s.guardar(r)
    expect(g.ok).toBe(true)
    expect((await s.estado()).regras[0]!.posicoes).toEqual({ gatilho: { x: 10, y: 20 } })
    await s.guardar({ ...valida(), regra: { ...valida().regra, nome: 'Outro nome' } })
    expect((await s.estado()).regras).toHaveLength(1)
    expect((await s.estado()).regras[0]!.regra.nome).toBe('Outro nome')
    expect((await s.estado()).ligado).toBe(false)
    await s.apagar('regra-teste-01')
    expect((await s.estado()).regras).toHaveLength(0)
    await expect(s.apagar('../x')).rejects.toThrow()
    cfg.set(CHAVE_REGRAS, '{lixo')
    expect((await s.estado()).regras).toEqual([])
  })
  it('recusa a regra inválida sem gravar', async () => {
    const { s } = servico()
    const r = await s.guardar({ ...valida(), regra: { ...valida().regra, passos: [{ tipo: 'link', texto: 'x', botao: 'y', url: 'http://x' }] } })
    expect(r.ok).toBe(false)
    expect((await s.estado()).regras).toHaveLength(0)
  })
})

describe('ligação ao agendador', () => {
  const NUVEM = JSON.stringify({ url: 'https://agendador.exemplo.dev', segredo: 's'.repeat(32), prefixo: 'abc123' })
  function ligado() {
    const estado = { falhar: false }
    const cfg = new Map<string, string>()
    const cofre: Record<string, string> = {
      pub_agendador: NUVEM,
      pub_conta_instagram: JSON.stringify({ token: 'TOKEN-PAGINA', alvo: '17841400000000001', nome: '@eu' }),
      pub_app_meta: JSON.stringify({ clientId: '1', clientSecret: 'b'.repeat(32) }),
    }
    const pedidos: Array<{ url: string; metodo: string; corpo: string; auth: string }> = []
    const fetcher = async (url: string, i?: RequestInit) => {
      pedidos.push({ url, metodo: i?.method ?? 'GET', corpo: String(i?.body ?? ''), auth: String((i?.headers as Record<string, string>)?.['Authorization'] ?? '') })
      if (estado.falhar) return new Response(JSON.stringify({ erro: 'em baixo' }), { status: 500 })
      if (url.endsWith('/ig/regras') && (i?.method ?? 'GET') === 'GET') return new Response(JSON.stringify({ regras: [{ id: 'regra-teste-01', numeros: { comentarios: 3, dms: 2, cliques: 1, emails: 0, fila: 0 } }] }))
      return new Response(JSON.stringify({ ok: true }))
    }
    const s = criarAutomacoes({ lerConfig: (k) => cfg.get(k) ?? null, gravarConfig: (k, v) => void cfg.set(k, v), lerSegredo: async (k) => cofre[k] ?? null, fetcher })
    return { s, pedidos, cofre, estado }
  }
  it('sem ligar, a regra fica só no PC e não chama o agendador', async () => {
    const { s, pedidos } = ligado()
    expect((await s.guardar(valida())).ok).toBe(true)
    expect(pedidos).toHaveLength(0)
  })
  it('ligar envia App Secret, conta e regras; depois cada Guardar sobe', async () => {
    const { s, pedidos } = ligado()
    await s.guardar(valida())
    const l = await s.ligar(0)
    expect(l.conta.igId).toBe('17841400000000001')
    expect(pedidos.map((p) => `${p.metodo} ${new URL(p.url).pathname}`)).toEqual(['PUT /ig/app', 'PUT /ig/contas', 'PUT /ig/regras'])
    expect(pedidos.every((p) => p.auth === `Bearer ${'s'.repeat(32)}`)).toBe(true)
    expect(JSON.parse(pedidos[2]!.corpo).conta).toBe('17841400000000001')
    pedidos.length = 0
    const g = await s.guardar({ ...valida(), regra: { ...valida().regra, nome: 'Arroz 2' } })
    expect(g.ok && g.aviso).toBe(null)
    expect(pedidos.map((p) => p.metodo)).toEqual(['PUT'])
    const e = await s.estado()
    expect(e.ligado).toBe(true)
    expect(e.contas[0]?.nome).toBe('@eu')
    expect(e.numeros['regra-teste-01']?.comentarios).toBe(3)
    await s.apagar('regra-teste-01')
    expect(pedidos.at(-1)?.metodo).toBe('DELETE')
  })
  it('sem Instagram ligado no Publicar, ligar falha com instrução', async () => {
    const { s, cofre } = ligado()
    delete cofre['pub_conta_instagram']
    await expect(s.ligar(0)).rejects.toThrow(/Liga-o primeiro/)
  })
  it('agendador em baixo: a regra fica guardada no PC e vem um aviso', async () => {
    const { s, estado } = ligado()
    await s.ligar(0)
    estado.falhar = true
    const g = await s.guardar(valida())
    expect(g.ok && g.aviso).toMatch(/não subiu.*em baixo/)
    expect((await s.estado()).regras).toHaveLength(1)
    expect((await s.estado()).aviso).toMatch(/números/)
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
