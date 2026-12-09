import { describe, expect, it } from 'vitest'
import { basesDaPagina, criarCliente, explicar, ErroNotion } from '../src/main/notion/api'
import { baseDe, colunasDe, pessoasDe, propriedadeDe, valorDe } from '../src/main/notion/mapa'
import { CHAVE_CACHE, CHAVE_PAGINA, CHAVE_TOKEN, registarNotion } from '../src/main/notion/servico'
import type { Fetcher } from '../src/main/publicar/oauth'
import { idDePagina, somar, type EstadoNotion, type EventoNotion } from '../src/shared/notion'

const j = (o: unknown, status = 200, headers: Record<string, string> = {}): Response => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...headers } })

// ---- dados com a forma real da página "Preparação da semana" ----
const PAG = '377900fb-b48f-80ad-afe8-f8b07baba43a'
const DB_T = 'db-tarefas-0000-0000-000000000001'
const DB_C = 'db-calls-00000-0000-000000000002'
const GONCALO = { object: 'user', id: '11111111-2222-3333-4444-555555555555', name: 'Gonçalo Ramos' }
const rt = (s: string) => [{ plain_text: s, text: { content: s } }]

const dbTarefas = {
  id: DB_T,
  title: rt('tarefas do dia a dia'),
  properties: {
    Status: { id: 'st', name: 'Status', type: 'status', status: { options: [{ id: 'o1', name: 'Não iniciada', color: 'default' }, { id: 'o2', name: 'Em andamento', color: 'blue' }, { id: 'o3', name: 'Concluído', color: 'green' }], groups: [{ name: 'Por fazer', option_ids: ['o1'] }, { name: 'Em curso', option_ids: ['o2'] }, { name: 'Concluído', option_ids: ['o3'] }] } },
    Prazo: { id: 'pz', name: 'Prazo', type: 'date', date: {} },
    Responsável: { id: 'rs', name: 'Responsável', type: 'people', people: {} },
    Prioridade: { id: 'pr', name: 'Prioridade', type: 'select', select: { options: [{ id: 'a', name: 'Alta', color: 'red' }, { id: 'm', name: 'Média', color: 'yellow' }] } },
    Tarefa: { id: 'title', name: 'Tarefa', type: 'title', title: {} },
  },
}
const tarefa = (id: string, nome: string, estado: string) => ({
  object: 'page', id, url: `https://www.notion.so/${id}`, last_edited_time: '2026-12-09T09:00:00.000Z', archived: false,
  properties: {
    Tarefa: { id: 'title', type: 'title', title: rt(nome) },
    Status: { id: 'st', type: 'status', status: { name: estado } },
    Prazo: { id: 'pz', type: 'date', date: { start: '2026-12-09', end: null } },
    Responsável: { id: 'rs', type: 'people', people: [GONCALO] },
    Prioridade: { id: 'pr', type: 'select', select: { name: 'Alta' } },
  },
})
const dbCalls = {
  id: DB_C,
  title: rt('contas das calls'),
  properties: {
    Dia: { id: 'title', name: 'Dia', type: 'title', title: {} },
    'Cold calls feitas': { id: 'cc', name: 'Cold calls feitas', type: 'number', number: {} },
    '% atendimento': { id: 'pa', name: '% atendimento', type: 'formula', formula: {} },
  },
}
const semana = (id: string, nome: string, calls: number | null, pct: number) => ({
  object: 'page', id, url: '', last_edited_time: '2026-12-01T00:00:00.000Z',
  properties: {
    Dia: { id: 'title', type: 'title', title: rt(nome) },
    'Cold calls feitas': { id: 'cc', type: 'number', number: calls },
    '% atendimento': { id: 'pa', type: 'formula', formula: { type: 'number', number: pct } },
  },
})

describe('notion: mapa', () => {
  it('lê o esquema: título primeiro, opções de status com grupo, fórmula só de leitura', () => {
    const cols = colunasDe(dbTarefas)
    expect(cols[0]).toMatchObject({ id: 'title', nome: 'Tarefa', tipo: 'title', editavel: true })
    const st = cols.find((c) => c.id === 'st')!
    expect(st.opcoes?.map((o) => o.grupo)).toEqual(['to_do', 'in_progress', 'complete'])
    expect(colunasDe(dbCalls).find((c) => c.id === 'pa')).toMatchObject({ tipo: 'formula', editavel: false })
  })

  it('lê os valores de cada tipo', () => {
    const b = baseDe(dbTarefas, [tarefa('p1', '40 chamadas frias', 'Não iniciada')])
    expect(b.linhas[0]!.valores).toMatchObject({ title: '40 chamadas frias', st: 'Não iniciada', pz: { inicio: '2026-12-09', fim: null }, pr: 'Alta', rs: [{ id: GONCALO.id, nome: 'Gonçalo Ramos' }] })
    expect(valorDe({ type: 'formula', formula: { type: 'number', number: 0.08 } })).toBe(0.08)
    expect(valorDe({ type: 'rollup', rollup: { type: 'number', number: 12 } })).toBe(12)
    expect(valorDe({ type: 'checkbox', checkbox: true })).toBe(true)
    expect(valorDe({ type: 'select', select: null })).toBeNull()
  })

  it('não traz linhas arquivadas nem no lixo', () => {
    const b = baseDe(dbTarefas, [tarefa('p1', 'a', 'Concluído'), { ...tarefa('p2', 'b', 'Concluído'), archived: true }, { ...tarefa('p3', 'c', 'Concluído'), in_trash: true }])
    expect(b.linhas.map((l) => l.id)).toEqual(['p1'])
  })

  it('escreve cada tipo no formato da API', () => {
    const cols = colunasDe(dbTarefas)
    const c = (id: string) => cols.find((x) => x.id === id)!
    expect(propriedadeDe(c('title'), 'Ligar a 40 leads')).toEqual({ title: [{ type: 'text', text: { content: 'Ligar a 40 leads' } }] })
    expect(propriedadeDe(c('st'), 'Concluído')).toEqual({ status: { name: 'Concluído' } })
    expect(propriedadeDe(c('pr'), null)).toEqual({ select: null })
    expect(propriedadeDe(c('pz'), { inicio: '2026-12-10' })).toEqual({ date: { start: '2026-12-10', end: null } })
    expect(propriedadeDe(c('rs'), [{ id: GONCALO.id, nome: 'x' }])).toEqual({ people: [{ id: GONCALO.id }] })
    const n = colunasDe(dbCalls).find((x) => x.id === 'cc')!
    expect(propriedadeDe(n, '4,5')).toEqual({ number: 4.5 })
    expect(propriedadeDe(n, '')).toEqual({ number: null })
  })

  it('recusa fórmulas, opções inventadas e números inválidos', () => {
    const calls = colunasDe(dbCalls)
    expect(() => propriedadeDe(calls.find((x) => x.id === 'pa')!, 1)).toThrow(/calculada/)
    expect(() => propriedadeDe(calls.find((x) => x.id === 'cc')!, 'abc')).toThrow(/número/)
    expect(() => propriedadeDe(colunasDe(dbTarefas).find((x) => x.id === 'st')!, 'Cancelada')).toThrow(/não é uma opção/)
  })

  it('texto longo vai em blocos de 2000', () => {
    const t = propriedadeDe(colunasDe(dbTarefas)[0]!, 'x'.repeat(4500)) as { title: unknown[] }
    expect(t.title).toHaveLength(3)
  })

  it('pessoas únicas e somas', () => {
    const b = baseDe(dbTarefas, [tarefa('p1', 'a', 'Concluído'), tarefa('p2', 'b', 'Concluído')])
    expect(pessoasDe([b])).toEqual([{ id: GONCALO.id, nome: 'Gonçalo Ramos' }])
    const c = baseDe(dbCalls, [semana('s1', 'Semana 1', 73, 0.08), semana('s2', 'Semana 2', 47, 0.17), semana('s3', '9 dez', null, 0)])
    expect(somar(c.linhas, 'cc')).toBe(120)
  })

  it('id da página a partir do link', () => {
    expect(idDePagina('https://app.notion.com/p/Prepara-o-da-semana-377900fbb48f80adafe8f8b07baba43a')).toBe(PAG)
    expect(idDePagina('https://www.notion.so/x/377900fbb48f80adafe8f8b07baba43a?v=1&pvs=4')).toBe(PAG)
    expect(idDePagina(PAG)).toBe(PAG)
    expect(idDePagina('https://www.notion.so/sem-id')).toBeNull()
  })
})

describe('notion: cliente da API', () => {
  it('manda token e versão; espera o Retry-After num 429', async () => {
    const pedidos: RequestInit[] = []
    const esperas: number[] = []
    let n = 0
    const f: Fetcher = async (_u, init) => {
      pedidos.push(init!)
      return ++n === 1 ? j({ code: 'rate_limited', message: 'slow' }, 429, { 'retry-after': '2' }) : j({ ok: 1 })
    }
    const c = criarCliente('ntn_TESTE', f, async (ms) => void esperas.push(ms), () => 0)
    expect(await c.pedir('GET', '/users/me')).toEqual({ ok: 1 })
    expect((pedidos[0]!.headers as Record<string, string>)['Authorization']).toBe('Bearer ntn_TESTE')
    expect((pedidos[0]!.headers as Record<string, string>)['Notion-Version']).toBe('2022-06-28')
    expect(esperas).toContain(2000)
  })

  it('erros em português', () => {
    expect(explicar(new ErroNotion(404, 'object_not_found', 'x'))).toMatch(/Connections/)
    expect(explicar(new ErroNotion(401, 'unauthorized', 'x'))).toMatch(/token/)
  })

  it('encontra bases dentro de colunas e pagina os blocos', async () => {
    const f: Fetcher = async (url) => {
      if (url.includes(`/blocks/${PAG}/children`) && !url.includes('start_cursor')) return j({ results: [{ id: 'b1', type: 'paragraph', has_children: false }, { id: 'cl', type: 'column_list', has_children: true }], has_more: true, next_cursor: 'c2' })
      if (url.includes(`/blocks/${PAG}/children`)) return j({ results: [{ id: DB_C, type: 'child_database', has_children: false }], has_more: false })
      if (url.includes('/blocks/cl/children')) return j({ results: [{ id: 'col', type: 'column', has_children: true }], has_more: false })
      if (url.includes('/blocks/col/children')) return j({ results: [{ id: DB_T, type: 'child_database' }], has_more: false })
      return j({}, 404)
    }
    expect(await basesDaPagina(criarCliente('ntn_x', f, async () => {}, () => 0), PAG)).toEqual([DB_T, DB_C])
  })
})

// ---- serviço com IPC e config falsos ----
function montar(extra: { token?: string } = {}) {
  const cfg = new Map<string, string>()
  if (extra.token) {
    cfg.set(CHAVE_TOKEN, Buffer.from(extra.token).toString('base64'))
    cfg.set(CHAVE_PAGINA, PAG)
  }
  const handlers = new Map<string, (...a: unknown[]) => unknown>()
  const eventos: EventoNotion[] = []
  const pedidos: Array<{ url: string; method: string; body: unknown }> = []
  const linhas = [tarefa('p1', '40 chamadas frias', 'Não iniciada')]
  const f: Fetcher = async (url, init) => {
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    pedidos.push({ url, method, body })
    if (url.endsWith(`/pages/${PAG}`)) return j({ id: PAG, url: 'https://www.notion.so/Prepara-o-da-semana', properties: { title: { type: 'title', title: rt('Preparação da semana') } } })
    if (url.includes(`/blocks/${PAG}/children`)) return j({ results: [{ id: DB_T, type: 'child_database' }], has_more: false })
    if (url.endsWith(`/databases/${DB_T}`)) return j(dbTarefas)
    if (url.endsWith(`/databases/${DB_T}/query`)) return j({ results: linhas, has_more: false })
    if (url.endsWith('/pages/p1') && method === 'PATCH') {
      if (body.archived) return j({ ...linhas[0], archived: true })
      const nova = tarefa('p1', '40 chamadas frias', body.properties.st.status.name)
      return j(nova)
    }
    if (url.endsWith('/pages') && method === 'POST') return j(tarefa('p9', body.properties.title.title[0].text.content, 'Não iniciada'))
    return j({ code: 'object_not_found', message: 'nope' }, 404)
  }
  const s = registarNotion({
    ipcMain: { handle: (c: string, h: (...a: unknown[]) => unknown) => void handlers.set(c, h) } as never,
    lerConfig: (c) => cfg.get(c) ?? null,
    gravarConfig: (c, v) => void cfg.set(c, v),
    cofre: { disponivel: async () => true, cifrar: async (t) => Buffer.from(t), decifrar: async (b) => b.toString() },
    fetcher: f,
    abrirBrowser: async () => {},
    emitir: (e) => void eventos.push(e),
    esperar: async () => {},
    agora: () => 0,
  })
  const chamar = (c: string, ...a: unknown[]) => handlers.get(c)!({}, ...a) as Promise<EstadoNotion>
  return { s, cfg, chamar, eventos, pedidos }
}

describe('notion: serviço', () => {
  it('ligar valida o token, lê a página e guarda tudo cifrado', async () => {
    const m = montar()
    await expect(m.chamar('notion:ligar', 'abc', PAG)).rejects.toThrow(/token/)
    const e = await m.chamar('notion:ligar', 'ntn_12345678901234567890abcd', `https://app.notion.com/p/Prepara-o-da-semana-${PAG.replace(/-/g, '')}`)
    expect(e).toMatchObject({ ligado: true, paginaTitulo: 'Preparação da semana', erro: null })
    expect(e.bases[0]!.linhas[0]!.valores['title']).toBe('40 chamadas frias')
    expect(m.cfg.get(CHAVE_PAGINA)).toBe(PAG)
    expect(m.cfg.get(CHAVE_TOKEN)).not.toContain('ntn_')
    expect(JSON.stringify(e)).not.toContain('ntn_')
    m.s.parar()
  })

  it('mudar o estado de uma tarefa manda só esse campo ao Notion', async () => {
    const m = montar({ token: 'ntn_x' })
    await m.s.sincronizar()
    const e = await m.chamar('notion:atualizar', DB_T, 'p1', 'st', 'Concluído')
    const patch = m.pedidos.find((p) => p.method === 'PATCH')!
    expect(patch.body).toEqual({ properties: { st: { status: { name: 'Concluído' } } } })
    expect(e.bases[0]!.linhas[0]!.valores['st']).toBe('Concluído')
    expect(JSON.parse(m.cfg.get(CHAVE_CACHE)!).bases[0].linhas[0].valores.st).toBe('Concluído')
    m.s.parar()
  })

  it('criar e arquivar', async () => {
    const m = montar({ token: 'ntn_x' })
    await m.s.sincronizar()
    let e = await m.chamar('notion:criar', DB_T, { title: 'Confirmar meets', pr: 'Alta' })
    const post = m.pedidos.find((p) => p.method === 'POST' && p.url.endsWith('/pages'))!
    expect(post.body).toMatchObject({ parent: { database_id: DB_T }, properties: { title: { title: [{ text: { content: 'Confirmar meets' } }] }, pr: { select: { name: 'Alta' } } } })
    expect(e.bases[0]!.linhas).toHaveLength(2)
    e = await m.chamar('notion:arquivar', DB_T, 'p1')
    expect(e.bases[0]!.linhas.map((l) => l.id)).toEqual(['p9'])
    m.s.parar()
  })

  it('falha de rede fica no estado como aviso e mantém a cópia local', async () => {
    const m = montar({ token: 'ntn_x' })
    await m.s.sincronizar()
    m.cfg.set(CHAVE_PAGINA, 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')
    const e = await m.s.sincronizar()
    expect(e.erro).toMatch(/Connections/)
    expect(e.bases).toHaveLength(1)
    m.s.parar()
  })

  it('desligar apaga token, página e cópia', async () => {
    const m = montar({ token: 'ntn_x' })
    await m.s.sincronizar()
    const e = await m.chamar('notion:desligar')
    expect(e).toMatchObject({ ligado: false, bases: [] })
    expect(m.cfg.get(CHAVE_TOKEN)).toBe('')
    m.s.parar()
  })

  it('abrir só aceita links do Notion', async () => {
    const m = montar()
    await expect(m.chamar('notion:abrir', 'https://evil.example/x')).rejects.toThrow(/inválido/)
    m.s.parar()
  })
})
