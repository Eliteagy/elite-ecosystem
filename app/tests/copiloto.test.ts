import { beforeEach, describe, expect, it } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { NucleoCopiloto, DEFINICOES } from '../src/main/copiloto/nucleo'
import { criarPonte } from '../src/main/copiloto/ponte'
import { LeitorStream } from '../src/main/copiloto/stream'
import { argsCopiloto, configMcp, PERMITIDAS, SERVIDOR_MCP } from '../src/main/copiloto/claude-cop'
import { CLASSE, decidir, ehProibida, MODOS, NOMES_FERRAMENTAS, type ModoCopiloto } from '../src/shared/copiloto'
import { MODELOS } from '../src/shared/criativos/templates'

let repo: SqliteRepo
let modo: ModoCopiloto
let espacoId: number
let exportados: number[][]
let nucleo: NucleoCopiloto

beforeEach(() => {
  repo = new SqliteRepo(':memory:')
  repo.migrar()
  repo.semear()
  espacoId = repo.listarEspacos()[0]!.id
  modo = 'ask'
  exportados = []
  nucleo = new NucleoCopiloto({
    repo,
    modo: () => modo,
    contexto: () => ({ espacoId, espaco: 'x', tela: 'review', criativoId: null, criativoCodigo: null, modelo: null }),
    lerRegras: () => 'regras',
    listarFotos: () => [],
    exportarLote: (ids) => {
      exportados.push(ids)
      return Promise.resolve({ pasta: null, itens: ids.map((id) => ({ id, codigo: String(id), ok: true })) })
    },
    gravarRecomendacao: () => 'rec.json',
    emitir: () => undefined,
  })
})

const ARGS_CRIAR = (): Record<string, unknown> => ({ template: MODELOS[0]!.id, campos: {}, formato: 'feed', nicho: 'teste' })
const nCriativos = (): number => repo.listarCriativos(espacoId).length
const umCriativo = (): number => repo.listarCriativos(espacoId)[0]!.id

describe('modos: decidir()', () => {
  const esperado: Record<ModoCopiloto, Record<'read' | 'edit' | 'gated', string>> = {
    ask: { read: 'executar', edit: 'confirmar', gated: 'confirmar' },
    accept: { read: 'executar', edit: 'executar', gated: 'confirmar' },
    bypass: { read: 'executar', edit: 'executar', gated: 'executar' },
  }
  for (const m of MODOS)
    for (const n of NOMES_FERRAMENTAS)
      it(`${m} + ${n} = ${esperado[m][CLASSE[n]!]}`, () => {
        expect(decidir(m, n)).toBe(esperado[m][CLASSE[n]!])
      })
})

describe('modos na ponte (repo real em memoria)', () => {
  it('Ask: create_creative NAO cria; so cria depois de aprovar; aprovar 2x nao duplica', async () => {
    const antes = nCriativos()
    const r = await nucleo.chamar('create_creative', ARGS_CRIAR())
    expect(r.status).toBe('needs_confirmation')
    expect(nCriativos()).toBe(antes)
    const id = (r as { id: string }).id
    const a = await nucleo.aprovar(id)
    expect(a.status).toBe('ok')
    expect(nCriativos()).toBe(antes + 1)
    const novo = repo.listarCriativos(espacoId).find((c) => c.codigo.startsWith('COP_'))!
    expect(novo.autor).toBe('claude')
    expect(novo.notas).toMatch(/rascunho/)
    expect((await nucleo.aprovar(id)).status).toBe('error')
    expect(nCriativos()).toBe(antes + 1)
  })
  it('Ask: recusar descarta o pendente', async () => {
    const r = (await nucleo.chamar('create_creative', ARGS_CRIAR())) as { id: string }
    expect(nucleo.recusar(r.id)).toBe(true)
    expect((await nucleo.aprovar(r.id)).status).toBe('error')
  })
  it('Ask: leitura corre sem pedir', async () => {
    expect((await nucleo.chamar('list_creatives', {})).status).toBe('ok')
    expect((await nucleo.chamar('read_copy_rules', {})).status).toBe('ok')
  })
  it('Accept: cria e edita sozinho; exportar e apagar pedem OK', async () => {
    modo = 'accept'
    const antes = nCriativos()
    expect((await nucleo.chamar('create_creative', ARGS_CRIAR())).status).toBe('ok')
    expect(nCriativos()).toBe(antes + 1)
    const id = repo.listarCriativos(espacoId).find((c) => c.codigo.startsWith('COP_'))!.id
    expect((await nucleo.chamar('update_creative_fields', { id, campos: {} })).status).toBe('ok')
    expect((await nucleo.chamar('export_creatives', { ids: [id] })).status).toBe('needs_confirmation')
    expect((await nucleo.chamar('delete_creative', { id })).status).toBe('needs_confirmation')
    expect((await nucleo.chamar('search_winners', { tipo: 'estatico', nota: 'x' })).status).toBe('needs_confirmation')
    expect(exportados).toEqual([])
    expect(repo.obterCriativo(id)!.estado).toBe('draft')
  })
  it('Bypass: exporta e arquiva sozinho (arquivar nunca apaga a linha)', async () => {
    modo = 'bypass'
    const id = umCriativo()
    expect((await nucleo.chamar('export_creatives', { ids: [id] })).status).toBe('ok')
    expect(exportados).toEqual([[id]])
    expect((await nucleo.chamar('delete_creative', { id })).status).toBe('ok')
    expect(repo.obterCriativo(id)!.estado).toBe('paused')
  })
  it('nao mexe em criativos de outro espaco', async () => {
    modo = 'bypass'
    const outro = repo.listarEspacos()[1]!.id
    const alheio = repo.listarCriativos(outro)[0]?.id ?? repo.guardarCriativo({ espacoId: outro, nicho: 'n', codigo: 'ALHEIO_1', modelo: MODELOS[0]!.id, formato: 'feed', campos: {}, estado: 'draft', notas: '' }).id
    expect((await nucleo.chamar('delete_creative', { id: alheio })).status).toBe('error')
    expect(repo.obterCriativo(alheio)!.estado).toBe('draft')
  })
})

describe('nunca publica, liga, orcamenta ou gasta', () => {
  const NOMES = ['publish_ad', 'publish_to_meta', 'publicar_anuncio', 'turn_on_ad', 'activate_campaign', 'set_budget', 'change_budget', 'update_budget', 'spend_money', 'boost_post', 'launch_campaign', 'go_live', 'meta_create_ad', 'set_status_active', 'resume_ad']
  for (const m of MODOS)
    it(`modo ${m}: todas as accoes proibidas sao recusadas e nada muda`, async () => {
      modo = m
      const antes = nCriativos()
      for (const n of NOMES) {
        expect(ehProibida(n), n).toBe(true)
        expect(decidir(m, n), n).toBe('recusar')
        const r = await nucleo.chamar(n, { id: 1 })
        expect(r.status, n).toBe('refused')
      }
      expect((await nucleo.chamar('nao_existe', {})).status).toBe('refused')
      expect(nCriativos()).toBe(antes)
    })
  it('nenhuma ferramenta registada tem nome proibido e todas as definicoes tem classe', () => {
    expect(NOMES_FERRAMENTAS.filter(ehProibida)).toEqual([])
    expect(DEFINICOES.map((d) => d.name).sort()).toEqual([...NOMES_FERRAMENTAS].sort())
    expect(PERMITIDAS.filter((p) => ehProibida(p))).toEqual([])
  })
})

describe('config do claude -p', () => {
  it('mcp-config tem so o nosso servidor e corre com o Node do Electron', () => {
    const c = configMcp('C:/app/AdscaleAI.exe', 'C:/app/mcp.cjs', 'http://127.0.0.1:1', 'tok')
    expect(Object.keys(c.mcpServers)).toEqual([SERVIDOR_MCP])
    expect(c.mcpServers[SERVIDOR_MCP]!.env.ELECTRON_RUN_AS_NODE).toBe('1')
  })
  it('args: strict-mcp-config + mcp-config + so as nossas ferramentas, WebSearch e WebFetch; sem chave de API', () => {
    const a = argsCopiloto('mcp.json', 'sp')
    expect(a).toContain('--strict-mcp-config')
    expect(a[a.indexOf('--mcp-config') + 1]).toBe('mcp.json')
    expect(a[a.indexOf('--output-format') + 1]).toBe('stream-json')
    const permitidas = a[a.indexOf('--allowedTools') + 1]!.split(',')
    expect(permitidas.filter((p) => !p.startsWith(`mcp__${SERVIDOR_MCP}__`)).sort()).toEqual(['WebFetch', 'WebSearch'])
    expect(a.join(' ')).not.toMatch(/api[-_]?key/i)
  })
  it('com Obscura: entra o servidor e so as ferramentas de leitura do browser', () => {
    const ob = { command: 'C:/x/obscura.exe', args: ['mcp'], env: {} }
    expect(Object.keys(configMcp('n', 's', 'u', 't', ob).mcpServers).sort()).toEqual([SERVIDOR_MCP, 'obscura'].sort())
    const perm = argsCopiloto('mcp.json', 'sp', 'sonnet', true)
    const lista = perm[perm.indexOf('--allowedTools') + 1]!.split(',')
    expect(lista).toContain('mcp__obscura__browser_navigate')
    expect(lista.filter((p) => /browser_(fill|type|evaluate|set_cookie|get_cookies|storage_state)/.test(p))).toEqual([])
  })
})

describe('leitor do stream-json', () => {
  const linhas = [
    { type: 'system', subtype: 'init' },
    { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Ola ' } } },
    { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'o dono' } } },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'Ola o dono' }, { type: 'tool_use', name: 'mcp__adscale__list_creatives', input: {} }] } },
    { type: 'result', subtype: 'success', is_error: false, result: 'Ola o dono', total_cost_usd: 0.0123, usage: { input_tokens: 5, cache_creation_input_tokens: 100, cache_read_input_tokens: 20, output_tokens: 7 } },
  ].map((l) => JSON.stringify(l) + '\n')
  it('texto sem duplicar, ferramenta e linha de custo', () => {
    const l = new LeitorStream()
    const ev = [...linhas.flatMap((x) => l.push(x)), ...l.fim()]
    expect(ev.filter((e) => e.k === 'texto').map((e) => (e as { texto: string }).texto).join('')).toBe('Ola o dono')
    expect(ev.find((e) => e.k === 'ferramenta')).toMatchObject({ nome: 'mcp__adscale__list_creatives' })
    expect(ev.find((e) => e.k === 'resultado')).toMatchObject({ custoUsd: 0.0123, tokens: { total: 132, entrada: 5, saida: 7 }, erro: false })
  })
  it('aguenta linhas partidas a meio e lixo', () => {
    const l = new LeitorStream()
    const tudo = 'lixo\n' + linhas.join('')
    const ev = [...tudo.split(/(?<=.{17})/).flatMap((p) => l.push(p)), ...l.fim()]
    expect(ev.find((e) => e.k === 'resultado')).toMatchObject({ custoUsd: 0.0123 })
  })
  it('sem deltas usa o texto da mensagem; erro vem marcado', () => {
    const l = new LeitorStream()
    const ev = [
      ...l.push(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'so isto' }] } }) + '\n'),
      ...l.push(JSON.stringify({ type: 'result', is_error: true, result: 'boom' }) + '\n'),
    ]
    expect(ev[0]).toEqual({ k: 'texto', texto: 'so isto' })
    expect(ev[1]).toMatchObject({ k: 'resultado', erro: true, custoUsd: null })
  })
})

describe('conversa por espaco e custos', () => {
  it('mensagens de um espaco nao aparecem noutro', () => {
    const [a, b] = repo.listarEspacos()
    repo.guardarMensagemCopiloto(a!.id, 'user', 'so do A')
    repo.guardarMensagemCopiloto(b!.id, 'user', 'so do B')
    expect(repo.listarMensagensCopiloto(a!.id).map((m) => m.conteudo)).toEqual(['so do A'])
    expect(repo.listarMensagensCopiloto(b!.id).map((m) => m.conteudo)).toEqual(['so do B'])
  })
  it('confirmacoes por decidir expiram no arranque seguinte', () => {
    const id = repo.guardarMensagemCopiloto(espacoId, 'confirm', 'x', JSON.stringify({ id: 'c1', estado: 'pending' }))
    repo.expirarConfirmacoes()
    const m = repo.listarMensagensCopiloto(espacoId).find((x) => x.id === id)!
    expect(JSON.parse(m.extra!).estado).toBe('expirado')
  })
  it('registo_motor grava espaco e tipo copiloto; resumo soma por espaco/tipo/motor e dia', () => {
    const base = { ms: 1, tokensIn: 0, tokensCacheCreate: 0, tokensCacheRead: 0, tokensOut: 0, ok: true, erro: null, alarmeCusto: false }
    repo.registarMotor({ ...base, motor: 'claude', papel: 'copiloto', tokensTotal: 100, custoUsd: 0.02, espacoId })
    repo.registarMotor({ ...base, motor: 'claude', papel: 'copiloto', tokensTotal: 50, custoUsd: 0.01, espacoId })
    repo.registarMotor({ ...base, motor: 'codex', papel: 'ganchos', tokensTotal: 0, custoUsd: null })
    const r = repo.resumoCustos()
    expect(r.hoje).toBeCloseTo(0.03, 6)
    expect(r.d7).toBeCloseTo(0.03, 6)
    expect(r.porTipo.find((x) => x.tipo === 'copiloto')).toMatchObject({ n: 2 })
    expect(r.porTipo.find((x) => x.tipo === 'copiloto')!.usd).toBeCloseTo(0.03, 6)
    expect(r.porMotor.map((x) => x.motor).sort()).toEqual(['claude', 'codex'])
    expect(r.porEspaco.find((x) => x.espaco === repo.listarEspacos()[0]!.nome)!.n).toBe(2)
    expect(r.ultimas[0]!.tipo).toBe('ganchos')
    expect(r.limiteDiario).toBeNull()
    repo.gravarConfig('limite_diario_usd', '0.02')
    expect(repo.resumoCustos().limiteDiario).toBe(0.02)
  })
})

describe('ponte loopback', () => {
  it('recusa sem credencial; com ela lista e chama; a recusa de accao proibida chega ao cliente', async () => {
    const p = await criarPonte(nucleo, (n, a) => nucleo.chamar(n, a))
    try {
      expect(p.url.startsWith('http://127.0.0.1:')).toBe(true)
      expect((await fetch(`${p.url}/tools`)).status).toBe(401)
      expect((await fetch(`${p.url}/tools`, { headers: { authorization: 'Bearer errado' } })).status).toBe(401)
      const h = { authorization: `Bearer ${p.token}`, 'content-type': 'application/json' }
      const t = (await (await fetch(`${p.url}/tools`, { headers: h })).json()) as { tools: Array<{ name: string }> }
      expect(t.tools.map((x) => x.name).sort()).toEqual([...NOMES_FERRAMENTAS].sort())
      const r = (await (await fetch(`${p.url}/call`, { method: 'POST', headers: h, body: JSON.stringify({ nome: 'publish_ad', args: {} }) })).json()) as { status: string }
      expect(r.status).toBe('refused')
      const l = (await (await fetch(`${p.url}/call`, { method: 'POST', headers: h, body: JSON.stringify({ nome: 'list_creatives', args: { limit: 2 } }) })).json()) as { status: string }
      expect(l.status).toBe('ok')
    } finally {
      await p.fechar()
    }
  })
})
