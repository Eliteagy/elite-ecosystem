import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({}))

import { blocoMemoria, contarUso, estadoVazio, juntarInstinto, lerEstado, MAX_INSTINTOS, sessaoDoDia, usoHoje } from '../src/main/cerebro/memoria'
import { argsCerebro, envLimpo, lerResposta, MCP_PERMITIDAS, separarMemorias } from '../src/main/cerebro/motor'
import { lerSelf, type PonteWhatsapp } from '../src/main/cerebro/whatsapp'
import { criarCerebro } from '../src/main/cerebro/servico'
import type { CorrerProcesso } from '../src/main/cerebro/motor'

const DIA = new Date(2026, 11, 12, 10).getTime()

describe('cérebro: memória', () => {
  it('repetir o mesmo instinto sobe a confiança em vez de duplicar', () => {
    const e = estadoVazio()
    juntarInstinto(e, 'O Gui prefere respostas curtas.', DIA)
    juntarInstinto(e, 'o gui prefere respostas curtas', DIA + 1)
    expect(e.instintos).toHaveLength(1)
    expect(e.instintos[0]?.confianca).toBe(0.65)
    juntarInstinto(e, 'ok', DIA)
    expect(e.instintos).toHaveLength(1)
  })

  it('nunca guarda mais do que o máximo de instintos', () => {
    const e = estadoVazio()
    for (let i = 0; i < MAX_INSTINTOS + 10; i++) juntarInstinto(e, `facto número ${i}`, DIA + i)
    expect(e.instintos.length).toBe(MAX_INSTINTOS)
  })

  it('mudar de dia fecha a sessão anterior com um resumo e começa outra', () => {
    const e = estadoVazio()
    expect(sessaoDoDia(e, DIA)).toBeNull()
    e.sessao.id = 'sess-1'
    e.conversa.push({ id: 'a', de: 'gui', origem: 'app', texto: 'Que leads entraram?', em: DIA })
    expect(sessaoDoDia(e, DIA + 3600_000)).toBe('sess-1')
    expect(sessaoDoDia(e, DIA + 86_400_000)).toBeNull()
    expect(e.resumos[0]?.texto).toContain('Que leads entraram?')
    expect(blocoMemoria(e)).toContain('Conversas de dias anteriores')
  })

  it('o uso reinicia no dia seguinte', () => {
    const e = estadoVazio()
    contarUso(e, DIA)
    contarUso(e, DIA)
    expect(usoHoje(e, DIA)).toBe(2)
    expect(usoHoje(e, DIA + 86_400_000)).toBe(0)
  })

  it('ficheiro estragado dá estado vazio e o teto fica dentro dos limites', () => {
    const d = mkdtempSync(join(tmpdir(), 'cb-'))
    writeFileSync(join(d, 'a.json'), '{nao json')
    expect(lerEstado(join(d, 'a.json')).instintos).toEqual([])
    writeFileSync(join(d, 'b.json'), JSON.stringify({ config: { teto: 99999, modelo: 'gpt' } }))
    const e = lerEstado(join(d, 'b.json'))
    expect(e.config.teto).toBe(500)
    expect(e.config.modelo).toBe('sonnet')
  })
})

describe('cérebro: motor', () => {
  it('só leitura: sem Bash/Edit/Write, sem hooks, só o MCP da Ecosystem e sem enviar a clientes', () => {
    const a = argsCerebro({ ficheiroMcp: 'm.json', sistema: 's', modelo: 'sonnet', sessao: 'abc', pastasLeitura: ['C:/x'] })
    const tools = a[a.indexOf('--tools') + 1] ?? ''
    expect(tools).not.toMatch(/Bash|Edit|Write/)
    expect(a).toContain('--strict-mcp-config')
    expect(a[a.indexOf('--settings') + 1]).toContain('disableAllHooks')
    expect(a.slice(a.indexOf('--resume'), a.indexOf('--resume') + 2)).toEqual(['--resume', 'abc'])
    expect(MCP_PERMITIDAS.join(',')).not.toContain('inbox_responder')
    expect(a[a.indexOf('--allowedTools') + 1]).not.toContain('obscura')
  })

  it('com Obscura: só as ferramentas de leitura do browser, nunca preencher formulários nem cookies', () => {
    const a = argsCerebro({ ficheiroMcp: 'm.json', sistema: 's', modelo: 'sonnet', sessao: null, pastasLeitura: [], obscura: true })
    const perm = a[a.indexOf('--allowedTools') + 1] ?? ''
    expect(perm).toContain('mcp__obscura__browser_navigate')
    expect(perm).toContain('mcp__obscura__browser_markdown')
    expect(perm).not.toMatch(/browser_(fill|type|evaluate|set_cookie|get_cookies|set_storage_state|storage_state)/)
  })

  it('lê a resposta, a sessão e os erros sem inventar texto', () => {
    expect(lerResposta(JSON.stringify({ result: 'Olá', session_id: 's1', num_turns: 3 }))).toEqual({ texto: 'Olá', sessao: 's1', turnos: 3 })
    expect(lerResposta('lixo').erro).toBeTruthy()
    expect(lerResposta(JSON.stringify({ is_error: true, result: 'usage limit reached' })).erro).toMatch(/limit/i)
    expect(lerResposta(JSON.stringify({ subtype: 'error_max_turns', session_id: 's' })).erro).toMatch(/passos a mais/)
  })

  it('separa as linhas MEMÓRIA da resposta', () => {
    const r = separarMemorias('Tens 2 leads.\nMEMÓRIA: O Gui quer leads às 9h\n- **Memória:** Prefere Sonnet')
    expect(r.resposta).toBe('Tens 2 leads.')
    expect(r.memorias).toEqual(['O Gui quer leads às 9h', 'Prefere Sonnet'])
  })

  it('o filho não herda chaves ANTHROPIC_*', () => {
    const env = envLimpo({ ANTHROPIC_API_KEY: 'x', ANTHROPIC_BASE_URL: 'y', PATH: 'p' })
    expect(env).toEqual({ PATH: 'p' })
  })
})

describe('cérebro: WhatsApp e serviço', () => {
  it('valida o que vem do Agent Floor', () => {
    expect(lerSelf(null).ligado).toBe(false)
    const r = lerSelf({ ligado: true, mensagens: [{ at: 2, text: 'b' }, { at: 'x' }, { at: 1, text: 'a' }] })
    expect(r.mensagens.map((m) => m.texto)).toEqual(['a', 'b'])
  })

  function montar(correr: CorrerProcesso, ponte: PonteWhatsapp) {
    const pasta = mkdtempSync(join(tmpdir(), 'cbs-'))
    let t = DIA
    const c = criarCerebro({ pasta, claudeBin: () => 'claude', pastaApp: 'C:/app', pastasLeitura: [], emitir: () => undefined, correr, ponte, agora: () => (t += 1000), intervaloWhatsappMs: 3_600_000 })
    return { c, pasta }
  }

  it('responde, guarda a memória e continua a sessão do dia', async () => {
    const chamadas: string[][] = []
    const correr: CorrerProcesso = async (_b, args) => {
      chamadas.push(args)
      return { stdout: JSON.stringify({ result: 'Feito.\nMEMÓRIA: O Gui trabalha de manhã', session_id: 'S1', num_turns: 2 }), stderr: '', code: 0, expirou: false }
    }
    const { c, pasta } = montar(correr, { ler: async () => ({ ligado: true, erro: null, mensagens: [] }), enviar: async () => undefined })
    const r1 = await c.perguntar('olá', 'app')
    expect(r1.texto).toBe('Feito.')
    await c.perguntar('outra', 'app')
    expect(chamadas[0]).not.toContain('--resume')
    expect(chamadas[1]).toContain('S1')
    expect(c.estadoUI().instintos[0]?.confianca).toBe(0.65)
    expect(JSON.parse(readFileSync(join(pasta, 'estado.json'), 'utf8')).sessao.id).toBe('S1')
    c.parar()
  })

  it('respeita o teto diário sem chamar o Claude', async () => {
    const correr = vi.fn<CorrerProcesso>()
    const { c } = montar(correr, { ler: async () => ({ ligado: true, erro: null, mensagens: [] }), enviar: async () => undefined })
    c.config({ teto: 5 })
    for (let i = 0; i < 5; i++) correr.mockResolvedValueOnce({ stdout: JSON.stringify({ result: 'ok', session_id: 's' }), stderr: '', code: 0, expirou: false })
    for (let i = 0; i < 5; i++) await c.perguntar(`p${i}`, 'app')
    const r = await c.perguntar('mais uma', 'app')
    expect(r.erro).toBe(true)
    expect(r.texto).toMatch(/teto/)
    expect(correr).toHaveBeenCalledTimes(5)
    c.parar()
  })

  it('WhatsApp: ignora o que já lá estava e responde às mensagens novas com o prefixo', async () => {
    const enviadas: string[] = []
    let depois = -1
    const ponte: PonteWhatsapp = {
      ler: async (d) => {
        depois = d
        return { ligado: true, erro: null, mensagens: [{ id: '1', at: d + 10, texto: 'leads?' }, { id: '2', at: d + 20, texto: '' }] }
      },
      enviar: async (t) => void enviadas.push(t),
    }
    const correr: CorrerProcesso = async () => ({ stdout: JSON.stringify({ result: 'Tens 3.', session_id: 's' }), stderr: '', code: 0, expirou: false })
    const { c } = montar(correr, ponte)
    await c.verificarWhatsapp()
    expect(depois).toBeGreaterThan(DIA)
    expect(enviadas).toEqual(['Cérebro: Tens 3.', 'Cérebro: por agora só leio mensagens de texto.'])
    expect(c.estadoUI().whatsapp.ligado).toBe(true)
    c.config({ whatsapp: false })
    enviadas.length = 0
    await c.verificarWhatsapp()
    expect(enviadas).toEqual([])
    c.parar()
  })

  it('erro do Claude aparece como erro, não como resposta', async () => {
    const correr: CorrerProcesso = async () => ({ stdout: '', stderr: '', code: null, erroSpawn: 'ENOENT', expirou: false })
    const { c } = montar(correr, { ler: async () => ({ ligado: false, erro: 'x', mensagens: [] }), enviar: async () => undefined })
    const r = await c.perguntar('olá', 'app')
    expect(r.erro).toBe(true)
    expect(r.texto).toMatch(/Claude Code/)
    await expect(c.perguntar('   ', 'app')).rejects.toThrow(/pergunta/)
    c.parar()
  })
})

describe('Cérebro 3D — mapa e procura', () => {
  const inst = [{ id: 'i1', texto: 'O Gui prefere respostas curtas.', confianca: 0.65, criadoEm: 0, vistoEm: 0 }]

  it('lê o ficheiro da Elite, valida cada neurónio e junta os instintos', async () => {
    const { lerMapa } = await import('../src/main/cerebro/mapa')
    const dir = mkdtempSync(join(tmpdir(), 'mapa-'))
    const f = join(dir, 'cerebro.json')
    writeFileSync(f, JSON.stringify({
      gerado: '12/12 15:56',
      itens: [
        { t: 'skill', n: 'legendas', d: 'faz legendas', l: 'video', p: 'C:/x/SKILL.md', f: 'Claude' },
        { t: 'skill', n: 'sem lobo', d: '', l: 'inventado', f: 'Claude' },
        { t: 'virus', n: 'tipo errado', l: 'video' },
        { t: 'skill', n: '', l: 'video' },
        { t: 'agente', n: 'x'.repeat(500), d: 'y'.repeat(2000), l: 'negocio', f: 'Claude' },
        'lixo',
      ],
    }))
    const m = lerMapa(f, inst)
    expect(m.gerado).toBe('12/12 15:56')
    expect(m.itens.map((x) => x.n.slice(0, 10))).toEqual(['legendas', 'sem lobo', 'xxxxxxxxxx', 'O Gui pref'])
    expect(m.itens[1]!.l).toBe('outros')
    expect(m.itens[2]!.n).toHaveLength(140)
    expect(m.itens[2]!.d).toHaveLength(400)
    expect(m.itens[3]).toMatchObject({ t: 'instinto', l: 'mente', f: 'Cérebro' })
    expect(m.totais).toEqual({ skill: 2, agente: 1, instinto: 1 })
  })

  it('sem ficheiro, ou com ficheiro estragado, mostra só os instintos', async () => {
    const { lerMapa } = await import('../src/main/cerebro/mapa')
    expect(lerMapa(null, inst).itens).toHaveLength(1)
    const f = join(mkdtempSync(join(tmpdir(), 'mapa-')), 'cerebro.json')
    writeFileSync(f, '{isto não é json')
    expect(lerMapa(f, inst)).toMatchObject({ gerado: '—', totais: { instinto: 1 } })
    expect(lerMapa(join(tmpdir(), 'nao-existe-123.json'), []).itens).toEqual([])
  })

  it('procura dá mais peso ao nome do que à descrição', async () => {
    const { procurar } = await import('../src/renderer/src/cerebro3d/cena')
    const itens = [{ n: 'proposta-elite', d: 'faz propostas' }, { n: 'seo', d: 'escreve uma proposta' }, { n: 'video', d: 'cortes' }]
    expect(procurar(itens, 'Proposta')).toEqual([0, 1])
    expect(procurar(itens, '  ')).toEqual([])
    expect(procurar(itens, 'nada')).toEqual([])
  })
})

describe('Cérebro 3D — paleta da cor da página', () => {
  it('tira todas as cores da cor de destaque, em #hex, e os lobos distinguem-se', async () => {
    const { paletaDe } = await import('../src/renderer/src/cerebro3d/paleta')
    const THREE = await import('three')
    for (const cor of ['214, 163, 105', '43, 114, 230', '#30be6e']) {
      const p = paletaDe(cor)
      for (const v of [p.frente, p.meio, p.tras, p.cerebelo, p.tronco, ...Object.values(p.lobos)]) expect(v).toMatch(/^#[0-9a-f]{6}$/)
      expect(new Set(Object.values(p.lobos)).size).toBe(Object.keys(p.lobos).length)
      // o tom do meio é o da página (azul fica azul, verde fica verde)
      const a = { h: 0, s: 0, l: 0 }, b = { h: 0, s: 0, l: 0 }
      new THREE.Color(p.meio).getHSL(a)
      const { lerCor } = await import('../src/renderer/src/cerebro3d/paleta')
      lerCor(cor).getHSL(b)
      expect(Math.abs(a.h - b.h)).toBeLessThan(0.01)
    }
  })

  it('cor escura ou inválida não apaga o cérebro', async () => {
    const { paletaDe } = await import('../src/renderer/src/cerebro3d/paleta')
    const THREE = await import('three')
    const l = (hex: string): number => { const o = { h: 0, s: 0, l: 0 }; new THREE.Color(hex).getHSL(o); return o.l }
    expect(l(paletaDe('10, 10, 20').meio)).toBeGreaterThanOrEqual(0.49)
    expect(paletaDe('lixo').meio).toBe(paletaDe('#ff7a1a').meio)
  })
})

describe('obscura: versão', () => {
  it('usa a versão mais recente que existe e cai para a anterior', async () => {
    const { escolherObscura } = await import('../src/main/agente/ferramentas')
    expect(escolherObscura('C:/o', () => true)).toMatch(/v0\.2\.9[\\/]obscura\.exe$/)
    expect(escolherObscura('C:/o', (p) => p.includes('v0.2.8'))).toMatch(/v0\.2\.8[\\/]obscura\.exe$/)
  })
})
