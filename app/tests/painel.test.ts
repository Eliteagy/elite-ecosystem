import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { MIGRACOES } from '../src/main/db/migracoes'
import { CONTA_LR, fetcherFixture } from '../src/main/meta/fixtures'
import type { Fetcher } from '../src/main/meta/graph'
import { ServicoMeta, type Cofre } from '../src/main/meta/servico'
import { cliquesLinkDe, leadsDeAcoes, lerAcoes, TIPOS_LEAD } from '../src/shared/meta'
import { metricasDe, montarPainel, normalizarInsightsExtra, type EntradaPainel, type LinhaInsightExtra } from '../src/shared/painel'

const TOKEN_LR = 'TESTFAKELRTOKEN1234567890abcdefXYZ_lr'
const CONTA_SEGUNDO = 'act\u005f9876543210123'
const TOKEN_SEGUNDO = 'TESTFAKESEGUNDOTOKEN1234567890qwertyUIOP_el'
const cofre: Cofre = {
  disponivel: async () => true,
  cifrar: async (t) => Buffer.from(Buffer.from(t, 'utf8').map((b) => b ^ 0x5a).reverse()),
  decifrar: async (b) => ({ texto: Buffer.from([...b].reverse().map((x) => x ^ 0x5a)).toString('utf8'), recifrar: false }),
}
type DbCru = { prepare(q: string): { get(): { n: number }; all(): unknown[] }; exec(q: string): void }

let dir: string
let repo: SqliteRepo
let esp: { lr: number; segundo: number }
const db = (): DbCru => (repo as unknown as { db: DbCru }).db
const contar = (t: string, espacoId: number): number => (db().prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE espaco_id = ${espacoId}`).get() as { n: number }).n

function montar(f: Fetcher = fetcherFixture(undefined, [CONTA_LR, CONTA_SEGUNDO])): ServicoMeta {
  return new ServicoMeta({ repo, cofre, fetcher: f, agora: () => '2026-11-17T10:00:00.000Z' })
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'asai-painel-'))
  repo = new SqliteRepo(join(dir, 'app.db'))
  repo.migrar()
  repo.semear()
  const e = repo.listarEspacos()
  esp = { lr: e.find((x) => x.nome === 'Espaço Exemplo')!.id, segundo: e.find((x) => x.nome === 'Espaço Segundo')!.id }
})
afterEach(() => {
  try { repo.fechar() } catch { /* ja fechado */ }
  rmSync(dir, { recursive: true, force: true })
})

describe('regra de leads: o MAIOR dos tipos, nunca a soma', () => {
  it('tipos que se sobrepoem nao contam a dobrar', () => {
    const a = lerAcoes([{ action_type: 'lead', value: '12' }, { action_type: 'onsite_conversion.lead_grouped', value: '12' }, { action_type: 'offsite_conversion.fb_pixel_lead', value: '11' }, { action_type: 'link_click', value: '99' }])
    expect(leadsDeAcoes(a)).toBe(12) // nao 35
    expect(leadsDeAcoes(lerAcoes([{ action_type: 'onsite_web_lead', value: '4' }, { action_type: 'leadgen_grouped', value: '7' }, { action_type: 'onsite_conversion.lead', value: '5' }]))).toBe(7)
  })
  it('sem tipo de lead = 0; accoes que nao sao lead nao contam; lixo nao rebenta', () => {
    expect(leadsDeAcoes(lerAcoes([{ action_type: 'link_click', value: '50' }, { action_type: 'post_engagement', value: '80' }]))).toBe(0)
    expect(leadsDeAcoes(lerAcoes(undefined))).toBe(0)
    expect(lerAcoes([null, { value: '3' }, { action_type: 'lead', value: 'abc' }])).toEqual([{ tipo: 'lead', valor: 0 }])
  })
  it('a lista cobre os seis tipos pedidos', () => {
    expect([...TIPOS_LEAD].sort()).toEqual(['lead', 'leadgen_grouped', 'offsite_conversion.fb_pixel_lead', 'onsite_conversion.lead', 'onsite_conversion.lead_grouped', 'onsite_web_lead'])
  })
})

describe('cliques no link: inline_link_clicks, com a accao link_click como reserva', () => {
  const acoes = lerAcoes([{ action_type: 'link_click', value: '26' }])
  it('usa inline_link_clicks quando existe (mesmo 0)', () => {
    expect(cliquesLinkDe('150', acoes)).toBe(150)
    expect(cliquesLinkDe(0, acoes)).toBe(0)
  })
  it('cai para link_click quando inline_link_clicks falta; sem nada = 0', () => {
    expect(cliquesLinkDe(undefined, acoes)).toBe(26)
    expect(cliquesLinkDe(null, acoes)).toBe(26)
    expect(cliquesLinkDe('', acoes)).toBe(26)
    expect(cliquesLinkDe(undefined, [])).toBe(0)
  })
  it('normalizarInsightsExtra aplica as duas regras a uma linha crua', () => {
    const l = normalizarInsightsExtra({ data: [{ ad_id: '1', spend: '10', clicks: '9', actions: [{ action_type: 'link_click', value: '6' }, { action_type: 'lead', value: '2' }, { action_type: 'onsite_conversion.lead_grouped', value: '2' }] }, { nome: 'sem ad_id' }] })
    expect(l).toHaveLength(1)
    expect(l[0]).toMatchObject({ cliquesLink: 6, leads: 2, gasto: 10 })
    expect(l[0]!.acoes).toHaveLength(3) // o array cru fica
  })
})

describe('migracao v12: aditiva', () => {
  it('existe, e a seguir a v11', () => {
    expect(MIGRACOES.map((m) => m.versao).filter((v) => v === 11 || v === 12)).toEqual([11, 12])
  })
  it('reaplicar a v12 numa BD "antiga" cria as 5 tabelas e nao toca nos dados existentes', async () => {
    const s = montar()
    await s.guardarToken(esp.lr, TOKEN_LR)
    await s.lerAgora(esp.lr)
    const antes = { metricas: contar('metricas_anuncio', esp.lr), espacos: repo.listarEspacos().length }
    expect(antes.metricas).toBe(5)
    // volta a um estado pre-v12
    for (const t of ['meta_campanha', 'meta_conjunto', 'meta_anuncio', 'meta_insight_total', 'meta_insight_dia']) db().exec(`DROP TABLE ${t}`)
    db().exec('DELETE FROM _migracao WHERE versao = 12')
    repo.migrar()
    expect(db().prepare('SELECT COUNT(*) AS n FROM _migracao WHERE versao = 12').get().n).toBe(1)
    for (const t of ['meta_campanha', 'meta_conjunto', 'meta_anuncio', 'meta_insight_total', 'meta_insight_dia']) expect(contar(t, esp.lr)).toBe(0)
    expect(contar('metricas_anuncio', esp.lr)).toBe(antes.metricas) // dados da v9 intactos
    expect(repo.listarEspacos()).toHaveLength(antes.espacos)
    expect(repo.ultimasMetricasAnuncios(esp.lr)).toHaveLength(5)
  })
})

describe('lerAgora: leitura completa e snapshot por espaco', () => {
  it('grava estrutura e insights; o resultado base fica igual e traz `extra`', async () => {
    const s = montar()
    await s.guardarToken(esp.lr, TOKEN_LR)
    const r = await s.lerAgora(esp.lr)
    expect(r).toMatchObject({ ok: true, anuncios: 5, ligados: 2, semCodigo: 3 })
    expect(r.extra).toEqual({ ok: true, campanhas: 2, conjuntos: 3, anuncios: 5, dias: 7 })
    expect(contar('meta_campanha', esp.lr)).toBe(2)
    expect(contar('meta_conjunto', esp.lr)).toBe(3)
    expect(contar('meta_anuncio', esp.lr)).toBe(5)
    expect(contar('meta_insight_total', esp.lr)).toBe(5)
    expect(contar('meta_insight_dia', esp.lr)).toBe(7)
    const bruto = db().prepare('SELECT acoes FROM meta_insight_total WHERE espaco_id = ' + esp.lr + " AND anuncio_id = '120210000000001'").all() as Array<{ acoes: string }>
    expect(JSON.parse(bruto[0]!.acoes)).toContainEqual({ action_type: 'lead', value: '12' }) // accoes cruas guardadas
  })
  it('ler duas vezes nao duplica (substitui); a leitura de um espaco nao mexe nos outros', async () => {
    const s = montar()
    await s.guardarToken(esp.lr, TOKEN_LR)
    s.guardarIds(esp.segundo, { contaId: CONTA_SEGUNDO, businessId: '1111111111' })
    await s.guardarToken(esp.segundo, TOKEN_SEGUNDO)
    await s.lerAgora(esp.segundo)
    const segundo = { c: contar('meta_campanha', esp.segundo), a: contar('meta_anuncio', esp.segundo), t: contar('meta_insight_total', esp.segundo), d: contar('meta_insight_dia', esp.segundo) }
    expect(segundo).toEqual({ c: 2, a: 5, t: 5, d: 7 })
    await s.lerAgora(esp.lr)
    await s.lerAgora(esp.lr)
    expect(contar('meta_anuncio', esp.lr)).toBe(5)
    expect(contar('meta_insight_dia', esp.lr)).toBe(7)
    // substituir o snapshot da LR por outro menor: so a LR muda
    repo.substituirMetaPainel(esp.lr, '2026-11-18T00:00:00.000Z', { campanhas: [], conjuntos: [], anuncios: [], totais: [], dias: [] })
    for (const t of ['meta_campanha', 'meta_conjunto', 'meta_anuncio', 'meta_insight_total', 'meta_insight_dia']) expect(contar(t, esp.lr)).toBe(0)
    expect({ c: contar('meta_campanha', esp.segundo), a: contar('meta_anuncio', esp.segundo), t: contar('meta_insight_total', esp.segundo), d: contar('meta_insight_dia', esp.segundo) }).toEqual(segundo)
    expect(contar('metricas_anuncio', esp.lr)).toBe(10) // append-only da Fase 1 intacto (2 leituras x 5)
  })
  it('falha numa chamada extra: a leitura base continua ok, `extra` diz o que falhou, e o snapshot anterior fica', async () => {
    const boa = fetcherFixture(undefined, [CONTA_LR])
    let partir = false
    const f: Fetcher = async (url, init) => (partir && new URL(url).pathname.endsWith('/adsets') ? { status: 500, json: async () => ({ error: { message: '(#2) Service temporarily unavailable', code: 2 } }) } : boa(url, init))
    const s = montar(f)
    await s.guardarToken(esp.lr, TOKEN_LR)
    await s.lerAgora(esp.lr)
    expect(contar('meta_anuncio', esp.lr)).toBe(5)
    partir = true
    const r = await s.lerAgora(esp.lr)
    expect(r).toMatchObject({ ok: true, anuncios: 5 }) // base intacta (a Ads usa `metricas`)
    expect(r.extra).toMatchObject({ ok: false, campanhas: 0, conjuntos: 0, anuncios: 0, dias: 0 })
    expect(r.extra!.erro).toMatch(/adsets.*unavailable/)
    expect(contar('meta_anuncio', esp.lr)).toBe(5) // nao se grava a meio
    expect(s.metricas(esp.lr)).toBeDefined()
  })
  it('Meta recusa o filtro de estados ("Invalid parameter", medido 17-11): repete sem filtro e a leitura completa passa', async () => {
    const boa = fetcherFixture(undefined, [CONTA_LR])
    const pedidos: string[] = []
    const f: Fetcher = async (url, init) => {
      const u = new URL(url)
      const comFiltro = u.searchParams.has('effective_status') || u.searchParams.has('filtering')
      pedidos.push(`${u.pathname.split('/').pop()}:${comFiltro ? 'filtro' : 'sem'}`)
      if (comFiltro) return { status: 400, json: async () => ({ error: { message: 'Invalid parameter', code: 100 } }) }
      return boa(url, init)
    }
    const s = montar(f)
    await s.guardarToken(esp.lr, TOKEN_LR)
    const r = await s.lerAgora(esp.lr)
    expect(r.ok).toBe(true)
    expect(r.extra).toMatchObject({ ok: true })
    expect(contar('meta_anuncio', esp.lr)).toBe(5)
    expect(pedidos).toContain('campaigns:filtro')
    expect(pedidos).toContain('campaigns:sem')
  })
  it('outro erro (nao "Invalid parameter") NAO repete sem filtro', async () => {
    const boa = fetcherFixture(undefined, [CONTA_LR])
    let campanhas = 0
    const f: Fetcher = async (url, init) => {
      if (new URL(url).pathname.endsWith('/campaigns')) { campanhas++; return { status: 500, json: async () => ({ error: { message: 'Service temporarily unavailable', code: 2 } }) } }
      return boa(url, init)
    }
    const s = montar(f)
    await s.guardarToken(esp.lr, TOKEN_LR)
    const r = await s.lerAgora(esp.lr)
    expect(r.extra).toMatchObject({ ok: false })
    expect(campanhas).toBe(1)
  })
  it('falha logo na 1.a chamada extra tambem nao estraga a base', async () => {
    const boa = fetcherFixture(undefined, [CONTA_LR])
    const f: Fetcher = async (url, init) => (new URL(url).pathname.endsWith('/campaigns') ? { status: 403, json: async () => ({ error: { message: 'permission denied', code: 200 } }) } : boa(url, init))
    const s = montar(f)
    await s.guardarToken(esp.lr, TOKEN_LR)
    const r = await s.lerAgora(esp.lr)
    expect(r.ok).toBe(true)
    expect(r.extra).toMatchObject({ ok: false })
    expect(contar('meta_campanha', esp.lr)).toBe(0)
  })
  it('a leitura base a falhar continua a falhar sem `extra`', async () => {
    const s = montar(async () => ({ status: 401, json: async () => ({ error: { message: 'expired', code: 190 } }) }))
    await s.guardarToken(esp.lr, TOKEN_LR)
    const r = await s.lerAgora(esp.lr)
    expect(r.ok).toBe(false)
    expect(r.extra).toBeUndefined()
  })
})

const linha = (o: Partial<LinhaInsightExtra> & { anuncioId: string }): LinhaInsightExtra => ({ anuncioNome: '', conjuntoId: null, conjuntoNome: null, campanhaId: null, campanhaNome: null, dia: null, gasto: 0, impressoes: 0, alcance: 0, frequencia: null, cliques: 0, cliquesLink: 0, ctr: null, cpc: null, cpm: null, leads: 0, acoes: [], custosAcao: [], ...o })

describe('painel: agregacao pura', () => {
  it('CTR/CPC/CPM/CPL sao calculados das somas; divisao por zero = null', () => {
    expect(metricasDe({ gasto: 100, impressoes: 10000, alcance: 8000, cliquesLink: 150, cliques: 200, leads: 20 })).toMatchObject({ gasto: 100, ctr: 2, cpc: 0.5, cpm: 10, cpl: 5 })
    expect(metricasDe({ gasto: 50, impressoes: 0, alcance: 0, cliquesLink: 0, cliques: 0, leads: 0 })).toMatchObject({ ctr: null, cpc: null, cpm: null, cpl: null })
    expect(metricasDe({ gasto: 10, impressoes: 300, alcance: 0, cliquesLink: 0, cliques: 0, leads: 3 })).toMatchObject({ ctr: 0, cpc: null, cpl: 3.33 })
  })

  const entrada = (): EntradaPainel => ({
    conta: { nome: 'LR', moeda: 'EUR' },
    lidoEm: '2026-11-17T10:00:00.000Z',
    campanhas: [{ id: 'c1', nome: 'Camp 1', objetivo: 'OUTCOME_LEADS', estado: 'ACTIVE', estadoEfetivo: 'ACTIVE', orcamentoDiario: 1500, orcamentoTotal: null, inicio: null, fim: null, criadaEm: null }],
    conjuntos: [{ id: 's1', nome: 'Set 1', campanhaId: 'c1', estado: 'ACTIVE', estadoEfetivo: 'ACTIVE', metaOtimizacao: 'LEAD_GENERATION', tipoDestino: 'ON_AD', orcamentoDiario: null, orcamentoTotal: null, inicio: null, fim: null }],
    anuncios: [
      { id: 'a1', nome: 'Ad 1', conjuntoId: 's1', campanhaId: 'c1', estado: 'ACTIVE', estadoEfetivo: 'ACTIVE', criadaEm: null, criativo: { id: 'k1', titulo: 'T', texto: 'B', miniatura: 'http://x/t.jpg', tipo: 'SHARE', cta: 'SIGN_UP' } },
      { id: 'a2', nome: 'Ad 2', conjuntoId: 's1', campanhaId: 'c1', estado: 'PAUSED', estadoEfetivo: 'PAUSED', criadaEm: null, criativo: { id: null, titulo: null, texto: null, miniatura: null, tipo: null, cta: null } },
    ],
    totais: [
      linha({ anuncioId: 'a1', conjuntoId: 's1', campanhaId: 'c1', gasto: 60, impressoes: 6000, cliques: 120, cliquesLink: 90, leads: 6, acoes: lerAcoes([{ action_type: 'lead', value: '6' }, { action_type: 'onsite_conversion.lead_grouped', value: '6' }, { action_type: 'link_click', value: '90' }]) }),
      linha({ anuncioId: 'a2', conjuntoId: 's1', campanhaId: 'c1', gasto: 40, impressoes: 4000, cliques: 80, cliquesLink: 60, leads: 0 }),
      // anuncio que ja nao existe na estrutura: continua a contar na conta e na campanha
      linha({ anuncioId: 'a9', anuncioNome: 'Apagado', conjuntoId: 's9', conjuntoNome: 'Set apagado', campanhaId: 'c1', campanhaNome: 'Camp 1', gasto: 10, impressoes: 1000, cliques: 20, cliquesLink: 15, leads: 1 }),
    ],
    dias: [
      linha({ anuncioId: 'a1', campanhaId: 'c1', dia: '2026-11-16', gasto: 6, impressoes: 600, cliques: 12, leads: 2 }),
      linha({ anuncioId: 'a2', campanhaId: 'c1', dia: '2026-11-15', gasto: 4, impressoes: 400, cliques: 8, leads: 0 }),
      linha({ anuncioId: 'a2', campanhaId: 'c1', dia: '2026-11-16', gasto: 4, impressoes: 400, cliques: 8, leads: 0 }),
    ],
  })

  it('soma por anuncio, conjunto, campanha e conta; cada nivel recalcula as razoes', () => {
    const p = montarPainel(entrada())
    expect(p.lido).toBe(true)
    expect(p.conta).toEqual({ nome: 'LR', moeda: 'EUR', lidoEm: '2026-11-17T10:00:00.000Z' })
    expect(p.totais).toMatchObject({ gasto: 110, impressoes: 11000, cliques: 220, cliquesLink: 165, leads: 7, ctr: 2, cpc: 0.5, cpm: 10, cpl: 15.71 })
    const c = p.campanhas.find((x) => x.id === 'c1')!
    expect(c.totais).toMatchObject({ gasto: 110, leads: 7 })
    const s1 = c.conjuntos.find((x) => x.id === 's1')!
    expect(s1.metaOtimizacao).toBe('LEAD_GENERATION')
    const a1 = s1.anuncios.find((x) => x.id === 'a1')!
    expect(a1.totais).toMatchObject({ gasto: 60, ctr: 2, cpc: 0.5, cpl: 10 })
    expect(a1.criativo).toMatchObject({ titulo: 'T', miniatura: 'http://x/t.jpg', cta: 'SIGN_UP' })
    expect(s1.anuncios.find((x) => x.id === 'a2')!.totais).toMatchObject({ leads: 0, cpl: null }) // zero leads = null, nao 0 nem Infinity
    expect(c.conjuntos.find((x) => x.id === 's9')!.anuncios.map((x) => x.id)).toEqual(['a9'])
  })
  it('lista por anuncio os tipos de accao distintos com totais (para confirmar o que conta como lead)', () => {
    const a1 = montarPainel(entrada()).campanhas[0]!.conjuntos.find((x) => x.id === 's1')!.anuncios.find((x) => x.id === 'a1')!
    expect(a1.tiposAcao).toEqual([
      { tipo: 'link_click', valor: 90, contaComoLead: false },
      { tipo: 'lead', valor: 6, contaComoLead: true },
      { tipo: 'onsite_conversion.lead_grouped', valor: 6, contaComoLead: true },
    ])
  })
  it('series diarias: conta e cada campanha, por dia, ordenadas', () => {
    const p = montarPainel(entrada())
    expect(p.serie.conta.map((d) => d.dia)).toEqual(['2026-11-15', '2026-11-16'])
    expect(p.serie.conta[1]).toMatchObject({ gasto: 10, impressoes: 1000, cliques: 20, leads: 2, ctr: 2, cpl: 5 })
    expect(p.serie.campanhas['c1']).toEqual(p.serie.conta)
    expect(p.serie.conta[0]).toMatchObject({ leads: 0, cpl: null })
  })
  it('sem leitura: painel vazio e `lido: false`, tudo a zero/null', () => {
    const p = montarPainel({ conta: { nome: null, moeda: null }, lidoEm: null, campanhas: [], conjuntos: [], anuncios: [], totais: [], dias: [] })
    expect(p.lido).toBe(false)
    expect(p.campanhas).toEqual([])
    expect(p.totais).toMatchObject({ gasto: 0, ctr: null, cpl: null })
  })
  it('ponta a ponta com as fixtures: contas certas e lead nao duplicado', async () => {
    const s = montar()
    await s.guardarToken(esp.lr, TOKEN_LR)
    await s.testar(esp.lr)
    expect(s.painel(esp.lr).lido).toBe(false) // antes de ler
    await s.lerAgora(esp.lr)
    const p = s.painel(esp.lr)
    expect(p.lido).toBe(true)
    expect(p.conta.moeda).toBe('EUR')
    expect(p.totais).toMatchObject({ gasto: 174, impressoes: 19330, cliques: 299, cliquesLink: 265, leads: 19, ctr: 1.55, cpc: 0.58, cpl: 9.16 })
    expect(p.campanhas.map((c) => c.id)).toEqual(['120200000000001', '120200000000002']) // por gasto
    const e1 = p.campanhas[0]!.conjuntos.flatMap((j) => j.anuncios).find((a) => a.id === '120210000000001')!
    expect(e1.totais.leads).toBe(12) // lead=12, grouped=12, pixel=11: MAX, nao 35
    expect(p.campanhas[1]!.totais.leads).toBe(0)
    expect(p.campanhas[1]!.totais.cpl).toBeNull()
    expect(p.campanhas[1]!.estadoEfetivo).toBe('PAUSED') // pausados vem tambem
    expect(p.serie.conta).toHaveLength(4)
    const e4 = p.campanhas[0]!.conjuntos.flatMap((j) => j.anuncios).find((a) => a.id === '120210000000004')!
    expect(e4.totais.cliquesLink).toBe(26) // sem inline_link_clicks: reserva link_click
  })
})
