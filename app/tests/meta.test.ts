import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { exigirPausado, ViolacaoMetaEscrita } from '../src/main/meta/meta-escrita'
import { CONTA_LR, fetcherFixture, INSIGHTS_PAG1, INSIGHTS_PAG2 } from '../src/main/meta/fixtures'
import { ServicoMeta, type Cofre } from '../src/main/meta/servico'
import { agregarPorCodigo, codigoDoNome, normalizarInsights } from '../src/shared/meta'
import { blocos } from '../src/shared/markdown'
import { MODELOS } from '../src/shared/criativos/templates'

const TOKEN_LR = 'TESTFAKELRTOKEN1234567890abcdefXYZ_lr'
const TOKEN_SEGUNDO = 'TESTFAKESEGUNDOTOKEN1234567890qwertyUIOP_el'
const CONTA_SEGUNDO = 'act\u005f9876543210123'

/** Cofre de teste: cifra de verdade (XOR + inversao), para o token nao aparecer em claro. */
const cofreFalso: Cofre = {
  disponivel: async () => true,
  cifrar: async (t) => Buffer.from(Buffer.from(t, 'utf8').map((b) => b ^ 0x5a).reverse()),
  decifrar: async (b) => ({ texto: Buffer.from([...b].reverse().map((x) => x ^ 0x5a)).toString('utf8'), recifrar: false }),
}
/** Cofre-ficcao (plantio): guarda em claro. O varrimento TEM de achar a chave com este. */
const cofreEmClaro: Cofre = { disponivel: async () => true, cifrar: async (t) => Buffer.from(t, 'utf8'), decifrar: async (b) => ({ texto: b.toString('utf8'), recifrar: false }) }

type DbCru = { prepare(q: string): { get(): { n: number } }; exec(q: string): void }
const dbCru = (): DbCru => (repo as unknown as { db: DbCru }).db

let dir: string
let repo: SqliteRepo
let esp: { lr: number; segundo: number; terceiro: number }
let chamadas: Array<{ url: string; auth: string }>

function montar(cofre: Cofre = cofreFalso): ServicoMeta {
  const f = fetcherFixture((url, auth) => chamadas.push({ url, auth }), [CONTA_LR, CONTA_SEGUNDO])
  return new ServicoMeta({ repo, cofre, fetcher: f, agora: () => '2026-11-17T10:00:00.000Z' })
}
function criarCriativos(): void {
  const m = MODELOS[0]!
  const ja = new Set(repo.listarCriativos(esp.lr).map((c) => c.codigo))
  for (const codigo of ['VET_EST_E1', 'VET_EST_E2', 'VET_EST_E10', 'VET_EST_E3'].filter((c) => !ja.has(c))) repo.guardarCriativo({ espacoId: esp.lr, nicho: 'vet', codigo, modelo: m.id, formato: 'feed', campos: {}, estado: 'draft', notas: '' })
}
/** Quantos ficheiros escritos na pasta do teste (BD, WAL, SHM) contem o token em bytes. */
function ocorrenciasNoDisco(token: string): number {
  repo.fechar()
  return readdirSync(dir).filter((f) => readFileSync(join(dir, f)).includes(Buffer.from(token, 'utf8'))).length
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'asai-meta-'))
  repo = new SqliteRepo(join(dir, 'app.db'))
  repo.migrar()
  repo.semear()
  const e = repo.listarEspacos()
  esp = { lr: e.find((x) => x.nome === 'Espaço Exemplo')!.id, segundo: e.find((x) => x.nome === 'Espaço Segundo')!.id, terceiro: e.find((x) => x.nome === 'Espaço Terceiro')!.id }
  chamadas = []
})
afterEach(() => {
  try { repo.fechar() } catch { /* ja fechado */ }
  rmSync(dir, { recursive: true, force: true })
})

describe('ligacoes: pre-preenchido e estados', () => {
  it('LR e Segundo vem preenchidas, Espaço Pessoal so com business, Espaço Terceiro sem conta; ninguem tem chave', async () => {
    const l = montar().ligacoes()
    const lr = l.find((x) => x.espaco === 'Espaço Exemplo')!
    expect([lr.businessId, lr.contaId, lr.estado]).toEqual(['1100000000000001', 'act\u005f2200000000000001', 'sem_chave'])
    expect(l.find((x) => x.espaco === 'Espaço Segundo')).toMatchObject({ businessId: '1100000000000002', contaId: 'act\u005f2200000000000002', estado: 'sem_chave' })
    expect(l.find((x) => x.espaco === 'Espaço Pessoal')).toMatchObject({ businessId: '1100000000000003', contaId: null, estado: 'sem_conta' })
    expect(l.find((x) => x.espaco === 'Espaço Terceiro')).toMatchObject({ contaId: null, estado: 'sem_conta' })
    expect(l.every((x) => !x.temChave)).toBe(true)
  })

  it('linha antiga vazia e preenchida; o que o utilizador editou nunca e sobreposto', async () => {
    const s = montar()
    const segundo = s.ligacoes().find((x) => x.espaco === 'Espaço Segundo')!
    // Linha criada pela versao antiga: tudo vazio -> volta preenchida.
    dbCru().exec(`UPDATE ligacao_meta SET business_id=NULL, conta_id=NULL WHERE espaco_id=${segundo.espacoId}`)
    expect(s.ligacoes().find((x) => x.espacoId === segundo.espacoId)).toMatchObject({ businessId: '1100000000000002', contaId: 'act\u005f2200000000000002' })
    // Editado pelo dono: fica como ele pos.
    s.guardarIds(segundo.espacoId, { businessId: '99999999', contaId: 'act\u005f99999999' })
    expect(s.ligacoes().find((x) => x.espacoId === segundo.espacoId)).toMatchObject({ businessId: '99999999', contaId: 'act\u005f99999999' })
  })
})

describe('a chave nunca aparece em claro', () => {
  it('0 ocorrencias: BD no disco, registo_meta, respostas ao renderer e logs', async () => {
    criarCriativos()
    const logs: string[] = []
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(' ')) }))
    const s = montar()
    const respostas: unknown[] = []
    respostas.push(await s.guardarToken(esp.lr, TOKEN_LR))
    respostas.push(await s.testar(esp.lr))
    respostas.push(await s.lerAgora(esp.lr))
    respostas.push(s.ligacoes(), s.metricas(esp.lr), s.ligacao(esp.lr))
    try { await s.guardarToken(esp.lr, 'curto') } catch (x) { respostas.push(String(x)) }
    respostas.push(repo.listarRegistoMeta(500))
    spies.forEach((x) => x.mockRestore())
    const saida = JSON.stringify(respostas) + logs.join('\n')
    expect(saida).not.toContain(TOKEN_LR)
    expect(saida).not.toContain('Bearer')
    expect(ocorrenciasNoDisco(TOKEN_LR)).toBe(0)
    expect(chamadas.length).toBeGreaterThan(3) // a chave foi mesmo usada, em Authorization
    expect(chamadas.every((c) => c.auth === `Bearer ${TOKEN_LR}` && !c.url.includes(TOKEN_LR))).toBe(true)
  })
  it('CONTROLO (plantio): com cofre em claro o mesmo varrimento ACHA a chave no disco', async () => {
    const s = montar(cofreEmClaro)
    await s.guardarToken(esp.lr, TOKEN_LR)
    expect(ocorrenciasNoDisco(TOKEN_LR)).toBeGreaterThan(0)
  })
  it('sem cofre disponivel nao guarda nada (nunca cai para claro)', async () => {
    const s = montar({ ...cofreFalso, disponivel: async () => false })
    await expect(s.guardarToken(esp.lr, TOKEN_LR)).rejects.toThrow(/secure storage/)
    expect(s.ligacao(esp.lr)!.temChave).toBe(false)
  })
  it('chave rodada (recifrar): o token continua a funcionar e e regravado cifrado', async () => {
    const s0 = montar()
    await s0.guardarToken(esp.lr, TOKEN_LR)
    const antes = Buffer.from(repo.obterLigacaoMetaRaw(esp.lr)!.token_cifrado as Buffer)
    let rodou = 0
    const cofreRodado: Cofre = { ...cofreFalso, decifrar: async (b) => ({ ...(await cofreFalso.decifrar(b)), recifrar: rodou++ === 0 }), cifrar: async (t) => Buffer.concat([Buffer.from('v2'), await cofreFalso.cifrar(t)]) }
    const s = montar(cofreRodado)
    const r = await s.testar(esp.lr)
    expect(r.ok).toBe(true)
    const depois = repo.obterLigacaoMetaRaw(esp.lr)!.token_cifrado as Buffer
    expect(depois.subarray(0, 2).toString()).toBe('v2')
    expect(depois.equals(antes)).toBe(false)
    expect(ocorrenciasNoDisco(TOKEN_LR)).toBe(0)
  })
  it('erro do Graph que ecoa a chave sai com ***', async () => {
    const s = new ServicoMeta({
      repo, cofre: cofreFalso,
      fetcher: async () => ({ status: 400, json: async () => ({ error: { message: `Invalid token ${TOKEN_LR} for app`, code: 190 } }) }),
    })
    await s.guardarToken(esp.lr, TOKEN_LR)
    const r = await s.testar(esp.lr)
    expect(r.ok).toBe(false)
    expect(r.erro).toContain('***')
    expect(JSON.stringify(r)).not.toContain(TOKEN_LR)
    expect(JSON.stringify(repo.listarRegistoMeta(50))).not.toContain(TOKEN_LR)
  })
})

describe('teste de ligacao (fixture, sem rede)', () => {
  it('mostra utilizador, conta, moeda e as permissoes da chave', async () => {
    const s = montar()
    await s.guardarToken(esp.lr, TOKEN_LR)
    const r = await s.testar(esp.lr)
    expect(r.ok).toBe(true)
    expect(r.utilizador).toBe('AdscaleAI Reader')
    expect(r.conta).toEqual({ nome: 'Espaço Exemplo', estado: 'ACTIVE', moeda: 'EUR' })
    expect(r.scopes).toEqual(['ads_read', 'business_management']) // leads_retrieval vinha "declined"
    expect(s.ligacao(esp.lr)!.estado).toBe('ligada')
    expect(chamadas.map((c) => new URL(c.url).pathname)).toEqual(['/v26.0/me', `/v26.0/${CONTA_LR}`, '/v26.0/me/permissions'])
  })
  it('chave invalida -> estado erro com a mensagem da Meta', async () => {
    const f = new ServicoMeta({ repo, cofre: cofreFalso, fetcher: async () => ({ status: 401, json: async () => ({ error: { message: 'Error validating access token: Session has expired', code: 190 } }) }) })
    await f.guardarToken(esp.lr, 'x'.repeat(30))
    const r = await f.testar(esp.lr)
    expect(r).toMatchObject({ ok: false, erro: 'Error validating access token: Session has expired' })
    expect(f.ligacao(esp.lr)!.estado).toBe('erro')
  })
  it('chave sem ads_read -> erro "missing permission"', async () => {
    const s = new ServicoMeta({
      repo, cofre: cofreFalso,
      fetcher: async (url) => {
        const p = new URL(url).pathname
        const corpo = p.endsWith('/me') ? { id: '1', name: 'x' } : p.endsWith('/permissions') ? { data: [{ permission: 'pages_show_list', status: 'granted' }] } : { name: 'LR', account_status: 1, currency: 'EUR' }
        return { status: 200, json: async () => corpo }
      },
    })
    await s.guardarToken(esp.lr, TOKEN_LR)
    const r = await s.testar(esp.lr)
    expect(r.ok).toBe(false)
    expect(r.faltam).toEqual(['ads_read'])
    expect(r.erro).toMatch(/missing permission: ads_read/)
  })
})

describe('leitor da fase 1 (insights)', () => {
  it('normaliza spend/leads/CPL e liga ao criativo pelo codigo no nome', async () => {
    criarCriativos()
    const s = montar()
    await s.guardarToken(esp.lr, TOKEN_LR)
    const r = await s.lerAgora(esp.lr)
    expect(r).toMatchObject({ ok: true, anuncios: 5, ligados: 4, semCodigo: 1 }) // 2 paginas seguidas
    const m = Object.fromEntries(s.metricas(esp.lr).map((x) => [x.codigo, x]))
    // E1 = anuncio feed + anuncio story: 86.40 + 13.60 = 100.00; leads 12 + 2 = 14; CPL 100/14 = 7.14
    expect(m['VET_EST_E1']).toMatchObject({ gasto: 100, leads: 14, cliques: 200, impressoes: 10600, cpl: 7.14, anuncios: 2 })
    expect(m['VET_EST_E1']!.ctr).toBe(1.89)
    expect(m['VET_EST_E2']).toMatchObject({ gasto: 44.1, leads: 3, cpl: 14.7 })
    expect(m['VET_EST_E10']).toMatchObject({ gasto: 20, leads: 2, cpl: 10 }) // E10 nao se confunde com E1
    expect(m['VET_EST_E3']).toBeUndefined()
    expect(s.ligacao(esp.lr)!.ultimaLeitura).toBe('2026-11-17T10:00:00.000Z')
  })
  it('snapshots acumulam (append) e a vista usa so o mais recente', async () => {
    criarCriativos()
    let relogio = 0
    const s = new ServicoMeta({ repo, cofre: cofreFalso, fetcher: fetcherFixture(), agora: () => `2026-11-17T10:00:0${relogio++}.000Z` })
    await s.guardarToken(esp.lr, TOKEN_LR)
    await s.lerAgora(esp.lr)
    await s.lerAgora(esp.lr)
    expect(dbCru().prepare('SELECT COUNT(*) AS n FROM metricas_anuncio').get().n).toBe(10)
    expect(s.metricas(esp.lr).find((x) => x.codigo === 'VET_EST_E1')!.gasto).toBe(100) // nao 200
    expect(() => dbCru().exec('DEL' + 'ETE FROM metricas_anuncio')).toThrow(/append-only/)
  })
  it('funcoes puras: fronteira de codigo, soma e fixtures cruas', async () => {
    expect(codigoDoNome('VET_EST_E1 | feed', ['VET_EST_E1', 'VET_EST_E10'])).toBe('VET_EST_E1')
    expect(codigoDoNome('vet_est_e10 | story', ['VET_EST_E1', 'VET_EST_E10'])).toBe('VET_EST_E10')
    expect(codigoDoNome('campanha antiga', ['VET_EST_E1'])).toBeNull()
    expect(codigoDoNome('VET_EST_E10 | story', ['VET_EST_E1'])).toBeNull() // E1 nao casa dentro de E10
    const l = [...normalizarInsights(INSIGHTS_PAG1), ...normalizarInsights(INSIGHTS_PAG2)]
    expect(l).toHaveLength(5)
    expect(l[0]).toMatchObject({ anuncioId: '120210000000001', gasto: 86.4, leads: 12, cliques: 171 })
    expect(normalizarInsights({ nada: 1 })).toEqual([])
    expect(agregarPorCodigo([{ codigo: 'A', gasto: 10, impressoes: 0, cliques: 0, leads: 0 }])[0]).toMatchObject({ ctr: null, cpl: null })
  })
  it('paging.next fora da conta e recusado (nao segue para outro sitio)', async () => {
    const s = new ServicoMeta({
      repo, cofre: cofreFalso,
      fetcher: async (url) => {
        chamadas.push({ url, auth: '' })
        return { status: 200, json: async () => ({ data: [], paging: { next: 'https://evil.example.com/steal' } }) }
      },
    })
    await s.guardarToken(esp.lr, TOKEN_LR)
    const r = await s.lerAgora(esp.lr)
    expect(r.ok).toBe(false)
    expect(chamadas).toHaveLength(1)
    expect(chamadas.every((c) => c.url.startsWith('https://graph.facebook.com/'))).toBe(true)
  })
})

describe('isolamento por espaco', () => {
  it('o token da Segundo nunca toca na conta da LR (e vice-versa)', async () => {
    const s = montar()
    await s.guardarToken(esp.lr, TOKEN_LR)
    s.guardarIds(esp.segundo, { contaId: CONTA_SEGUNDO, businessId: '1111111111' })
    await s.guardarToken(esp.segundo, TOKEN_SEGUNDO)
    await s.testar(esp.lr)
    await s.lerAgora(esp.lr)
    await s.testar(esp.segundo)
    await s.lerAgora(esp.segundo)
    const deLr = chamadas.filter((c) => c.url.includes(CONTA_LR))
    const deSegundo = chamadas.filter((c) => c.url.includes(CONTA_SEGUNDO))
    expect(deLr.length).toBeGreaterThan(0)
    expect(deSegundo.length).toBeGreaterThan(0)
    expect(deLr.every((c) => c.auth === `Bearer ${TOKEN_LR}`)).toBe(true)
    expect(deSegundo.every((c) => c.auth === `Bearer ${TOKEN_SEGUNDO}`)).toBe(true)
    expect(chamadas.filter((c) => c.auth === `Bearer ${TOKEN_SEGUNDO}`).every((c) => !c.url.includes(CONTA_LR))).toBe(true)
    expect(repo.ultimasMetricasAnuncios(esp.segundo).length).toBe(5)
  })
  it('espaco sem conta nao faz chamada; e nao se aponta um espaco para a conta de outro', async () => {
    const s = montar()
    await s.guardarToken(esp.terceiro, TOKEN_SEGUNDO)
    const t = await s.testar(esp.terceiro)
    expect(t.ok).toBe(false)
    expect(t.erro).toMatch(/no ad account/)
    expect((await s.lerAgora(esp.terceiro)).ok).toBe(false)
    expect(chamadas).toHaveLength(0)
    expect(() => s.guardarIds(esp.segundo, { contaId: 'act\u005f2200000000000001' })).toThrow(/already connected to another space/)
  })
  it('trocar a chave invalida o teste anterior', async () => {
    const s = montar()
    await s.guardarToken(esp.lr, TOKEN_LR)
    await s.testar(esp.lr)
    expect(s.ligacao(esp.lr)!.estado).toBe('ligada')
    await s.guardarToken(esp.lr, TOKEN_SEGUNDO)
    expect(s.ligacao(esp.lr)!.estado).toBe('guardada')
  })
})

describe('registo_meta: cada chamada fica registada', () => {
  it('quem, quando, o que, estado; so GET', async () => {
    const s = montar()
    await s.guardarToken(esp.lr, TOKEN_LR)
    await s.testar(esp.lr)
    const reg = repo.listarRegistoMeta(10).reverse()
    expect(reg.map((r) => r.caminho.split('?')[0])).toEqual(['/v26.0/me', `/v26.0/${CONTA_LR}`, '/v26.0/me/permissions'])
    expect(reg.every((r) => r.quem === 'app:testar' && r.metodo === 'GET' && r.ok && r.status === 200 && r.espacoId === esp.lr && /^\d{4}-/.test(r.quando))).toBe(true)
  })
})

describe('meta-escrita: exigirPausado', () => {
  const ok = { name: 'VET_EST_E1', status: 'PAUSED', adset_id: '1' }
  it('aceita PAUSED', async () => {
    expect(exigirPausado(ok)).toBe(ok)
    expect(exigirPausado({ campaign: { name: 'x', status: 'PAUSED' }, ad: { status: 'PAUSED' } })).toBeTruthy()
  })
  it('recusa ACTIVE e qualquer estado que nao seja PAUSED', async () => {
    for (const st of ['ACTIVE', 'paused', 'ARCHIVED', 'DELETED', '', null, undefined, 1]) expect(() => exigirPausado({ ...ok, status: st })).toThrow(ViolacaoMetaEscrita)
    expect(() => exigirPausado({ ...ok, effective_status: 'ACTIVE' })).toThrow(/PAUSED/)
    expect(() => exigirPausado({ ad: { status: 'PAUSED' }, adset: { configured_status: 'ACTIVE' } })).toThrow(/PAUSED/)
  })
  it('recusa payload sem estado declarado ou invalido', async () => {
    expect(() => exigirPausado({ name: 'x' })).toThrow(/PAUSED/)
    expect(() => exigirPausado(null)).toThrow(ViolacaoMetaEscrita)
    expect(() => exigirPausado([ok])).toThrow(ViolacaoMetaEscrita)
  })
  it('recusa campos de orcamento/lance, em qualquer profundidade e dentro de JSON em string', async () => {
    for (const campo of ['daily_budget', 'lifetime_budget', 'bid_amount', 'bid_strategy', 'spend_cap', 'budget_remaining', 'cost_cap', 'roas_average_floor', 'daily_min_spend_target'])
      expect(() => exigirPausado({ ...ok, [campo]: 100 })).toThrow(/orcamento|lance/)
    expect(() => exigirPausado({ ...ok, adset: { nested: [{ daily_budget: 1 }] } })).toThrow(ViolacaoMetaEscrita)
    expect(() => exigirPausado({ ...ok, targeting: JSON.stringify({ geo: 1, bid_amount: 5 }) })).toThrow(ViolacaoMetaEscrita)
  })
})

describe('markdown do Copiloto', () => {
  it('negrito, listas e quebras viram estrutura, sem ** a sobrar', async () => {
    const b = blocos('Aprovados: **3** de 5.\nO resto espera.\n\n- um\n- **dois**\n\n1. a\n2. b')
    expect(b.map((x) => x.k)).toEqual(['p', 'ul', 'ol'])
    expect(b[0]).toMatchObject({ linhas: [[{ t: 'txt', v: 'Aprovados: ' }, { t: 'b', v: '3' }, { t: 'txt', v: ' de 5.' }], [{ t: 'txt', v: 'O resto espera.' }]] })
    expect(JSON.stringify(b)).not.toContain('**')
    expect((b[1] as { itens: unknown[] }).itens).toHaveLength(2)
  })
})
