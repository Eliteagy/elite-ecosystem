// Painel de desempenho (Meta): normalizacao das respostas cruas + agregacao pura. Sem rede, sem Electron, sem BD.
import { cliquesLinkDe, leadsDeAcoes, lerAcoes, TIPOS_LEAD, type AcaoMeta } from './meta'

// ---------- linhas guardadas (cache da Meta) ----------
export interface EntCampanha {
  id: string
  nome: string
  objetivo: string | null
  estado: string | null
  estadoEfetivo: string | null
  /** Unidades menores da moeda (cêntimos), como a Meta devolve. */
  orcamentoDiario: number | null
  orcamentoTotal: number | null
  inicio: string | null
  fim: string | null
  criadaEm: string | null
}
export interface EntConjunto {
  id: string
  nome: string
  campanhaId: string | null
  estado: string | null
  estadoEfetivo: string | null
  metaOtimizacao: string | null
  tipoDestino: string | null
  orcamentoDiario: number | null
  orcamentoTotal: number | null
  inicio: string | null
  fim: string | null
}
export interface Criativo {
  id: string | null
  titulo: string | null
  texto: string | null
  miniatura: string | null
  tipo: string | null
  cta: string | null
}
export interface EntAnuncio {
  id: string
  nome: string
  conjuntoId: string | null
  campanhaId: string | null
  estado: string | null
  estadoEfetivo: string | null
  criadaEm: string | null
  criativo: Criativo
}
/** Uma linha de insights ao nivel do anuncio (total desde sempre, ou um dia). `acoes` e o array cru da Meta, normalizado. */
export interface LinhaInsightExtra {
  anuncioId: string
  anuncioNome: string
  conjuntoId: string | null
  conjuntoNome: string | null
  campanhaId: string | null
  campanhaNome: string | null
  /** AAAA-MM-DD (date_start); so nas linhas diarias. */
  dia: string | null
  gasto: number
  impressoes: number
  alcance: number
  frequencia: number | null
  cliques: number
  cliquesLink: number
  ctr: number | null
  cpc: number | null
  cpm: number | null
  leads: number
  acoes: AcaoMeta[]
  custosAcao: AcaoMeta[]
}

// ---------- normalizacao ----------
const dados = (resp: unknown): Array<Record<string, unknown>> => {
  const d = (resp as { data?: unknown } | null)?.data
  return Array.isArray(d) ? (d as Array<Record<string, unknown>>).filter((r) => r && typeof r === 'object') : []
}
const txt = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const numOuNull = (v: unknown): number | null => {
  const n = typeof v === 'string' && v !== '' ? Number(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : null
}
const numOu0 = (v: unknown): number => numOuNull(v) ?? 0

export function normalizarCampanhas(resp: unknown): EntCampanha[] {
  return dados(resp).filter((r) => typeof r.id === 'string').map((r) => ({
    id: r.id as string,
    nome: typeof r.name === 'string' ? r.name : '',
    objetivo: txt(r.objective),
    estado: txt(r.status),
    estadoEfetivo: txt(r.effective_status),
    orcamentoDiario: numOuNull(r.daily_budget),
    orcamentoTotal: numOuNull(r.lifetime_budget),
    inicio: txt(r.start_time),
    fim: txt(r.stop_time),
    criadaEm: txt(r.created_time),
  }))
}
export function normalizarConjuntos(resp: unknown): EntConjunto[] {
  return dados(resp).filter((r) => typeof r.id === 'string').map((r) => ({
    id: r.id as string,
    nome: typeof r.name === 'string' ? r.name : '',
    campanhaId: txt(r.campaign_id),
    estado: txt(r.status),
    estadoEfetivo: txt(r.effective_status),
    metaOtimizacao: txt(r.optimization_goal),
    tipoDestino: txt(r.destination_type),
    orcamentoDiario: numOuNull(r.daily_budget),
    orcamentoTotal: numOuNull(r.lifetime_budget),
    inicio: txt(r.start_time),
    fim: txt(r.end_time),
  }))
}
export function normalizarAnuncios(resp: unknown): EntAnuncio[] {
  return dados(resp).filter((r) => typeof r.id === 'string').map((r) => {
    const c = (r.creative && typeof r.creative === 'object' ? r.creative : {}) as Record<string, unknown>
    return {
      id: r.id as string,
      nome: typeof r.name === 'string' ? r.name : '',
      conjuntoId: txt(r.adset_id),
      campanhaId: txt(r.campaign_id),
      estado: txt(r.status),
      estadoEfetivo: txt(r.effective_status),
      criadaEm: txt(r.created_time),
      criativo: { id: txt(c.id), titulo: txt(c.title), texto: txt(c.body), miniatura: txt(c.thumbnail_url), tipo: txt(c.object_type), cta: txt(c.call_to_action_type) },
    }
  })
}
/** Insights ao nivel do anuncio com a hierarquia (campanha/conjunto). Linhas sem ad_id saem. */
export function normalizarInsightsExtra(resp: unknown): LinhaInsightExtra[] {
  return dados(resp).filter((r) => typeof r.ad_id === 'string').map((r) => {
    const acoes = lerAcoes(r.actions)
    return {
      anuncioId: r.ad_id as string,
      anuncioNome: typeof r.ad_name === 'string' ? r.ad_name : '',
      conjuntoId: txt(r.adset_id),
      conjuntoNome: txt(r.adset_name),
      campanhaId: txt(r.campaign_id),
      campanhaNome: txt(r.campaign_name),
      dia: txt(r.date_start),
      gasto: numOu0(r.spend),
      impressoes: numOu0(r.impressions),
      alcance: numOu0(r.reach),
      frequencia: numOuNull(r.frequency),
      cliques: numOu0(r.clicks),
      cliquesLink: cliquesLinkDe(r.inline_link_clicks, acoes),
      ctr: numOuNull(r.ctr),
      cpc: numOuNull(r.cpc),
      cpm: numOuNull(r.cpm),
      leads: leadsDeAcoes(acoes),
      acoes,
      custosAcao: lerAcoes(r.cost_per_action_type),
    }
  })
}

// ---------- agregacao ----------
export interface Metricas {
  gasto: number
  impressoes: number
  /** Soma do alcance por anuncio: NAO e deduplicado entre anuncios (limite superior do alcance real). */
  alcance: number
  cliquesLink: number
  cliques: number
  leads: number
  /** Percentagem (1.5 = 1,5 %): cliques / impressoes. null se impressoes = 0. */
  ctr: number | null
  /** gasto / cliques. null se cliques = 0. */
  cpc: number | null
  /** gasto / impressoes * 1000. null se impressoes = 0. */
  cpm: number | null
  /** gasto / leads. null se leads = 0. */
  cpl: number | null
}
export interface PontoDia extends Metricas {
  dia: string
}
export interface TipoAcao {
  tipo: string
  valor: number
  /** true se este tipo entra na regra de leads (TIPOS_LEAD). */
  contaComoLead: boolean
}
export interface PainelAnuncio extends Omit<EntAnuncio, 'conjuntoId' | 'campanhaId'> {
  totais: Metricas
  tiposAcao: TipoAcao[]
}
export interface PainelConjunto extends Omit<EntConjunto, 'campanhaId'> {
  totais: Metricas
  anuncios: PainelAnuncio[]
}
export interface PainelCampanha extends EntCampanha {
  totais: Metricas
  conjuntos: PainelConjunto[]
}
export interface PainelMeta {
  conta: { nome: string | null; moeda: string | null; lidoEm: string | null }
  /** false = nunca houve leitura completa para este espaco. */
  lido: boolean
  totais: Metricas
  campanhas: PainelCampanha[]
  serie: { conta: PontoDia[]; campanhas: Record<string, PontoDia[]> }
}
export interface EntradaPainel {
  conta: { nome: string | null; moeda: string | null }
  lidoEm: string | null
  campanhas: EntCampanha[]
  conjuntos: EntConjunto[]
  anuncios: EntAnuncio[]
  totais: LinhaInsightExtra[]
  dias: LinhaInsightExtra[]
}

const r2 = (n: number): number => Math.round(n * 100) / 100
const razao = (a: number, b: number, f = 1): number | null => (b > 0 ? r2((a / b) * f) : null)

type Soma = { gasto: number; impressoes: number; alcance: number; cliquesLink: number; cliques: number; leads: number }
const zero = (): Soma => ({ gasto: 0, impressoes: 0, alcance: 0, cliquesLink: 0, cliques: 0, leads: 0 })
const somar = (s: Soma, l: LinhaInsightExtra): void => {
  s.gasto += l.gasto
  s.impressoes += l.impressoes
  s.alcance += l.alcance
  s.cliquesLink += l.cliquesLink
  s.cliques += l.cliques
  s.leads += l.leads
}
/** Soma bruta -> metricas. CTR/CPC/CPM/CPL sao SEMPRE recalculados a partir das somas (nunca medias de medias); divisao por zero = null. */
export function metricasDe(s: Soma): Metricas {
  return { gasto: r2(s.gasto), impressoes: s.impressoes, alcance: s.alcance, cliquesLink: s.cliquesLink, cliques: s.cliques, leads: s.leads, ctr: razao(s.cliques, s.impressoes, 100), cpc: razao(s.gasto, s.cliques), cpm: razao(s.gasto, s.impressoes, 1000), cpl: razao(s.gasto, s.leads) }
}
const somaDe = (ls: LinhaInsightExtra[]): Soma => {
  const s = zero()
  for (const l of ls) somar(s, l)
  return s
}

function serieDe(ls: LinhaInsightExtra[]): PontoDia[] {
  const m = new Map<string, Soma>()
  for (const l of ls) {
    if (!l.dia) continue
    const s = m.get(l.dia) ?? zero()
    somar(s, l)
    m.set(l.dia, s)
  }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([dia, s]) => ({ dia, ...metricasDe(s) }))
}

/** Totais de accoes por tipo (soma dos anuncios do mesmo tipo), para um humano confirmar o que conta como lead. */
function tiposAcaoDe(l: LinhaInsightExtra | undefined): TipoAcao[] {
  const m = new Map<string, number>()
  for (const a of l?.acoes ?? []) m.set(a.tipo, (m.get(a.tipo) ?? 0) + a.valor)
  return [...m.entries()].map(([tipo, valor]) => ({ tipo, valor, contaComoLead: (TIPOS_LEAD as readonly string[]).includes(tipo) })).sort((a, b) => b.valor - a.valor || a.tipo.localeCompare(b.tipo))
}

/**
 * Monta o painel a partir da cache: conta -> campanhas -> conjuntos -> anuncios, com totais "desde sempre" a cada nivel
 * e series diarias da conta e de cada campanha. Insights de anuncios que ja nao existem na estrutura (apagados) continuam
 * a contar: aparecem sob um conjunto/campanha reconstruido a partir dos nomes que a propria linha traz.
 */
export function montarPainel(e: EntradaPainel): PainelMeta {
  const campanhas = new Map<string, EntCampanha>(e.campanhas.map((c) => [c.id, c]))
  const conjuntos = new Map<string, EntConjunto>(e.conjuntos.map((c) => [c.id, c]))
  const anuncios = new Map<string, EntAnuncio>(e.anuncios.map((a) => [a.id, a]))
  const vazia = (id: string, nome: string): { estado: null; estadoEfetivo: null } & { id: string; nome: string } => ({ id, nome, estado: null, estadoEfetivo: null })
  for (const l of [...e.totais, ...e.dias]) {
    if (l.campanhaId && !campanhas.has(l.campanhaId)) campanhas.set(l.campanhaId, { ...vazia(l.campanhaId, l.campanhaNome ?? ''), objetivo: null, orcamentoDiario: null, orcamentoTotal: null, inicio: null, fim: null, criadaEm: null })
    if (l.conjuntoId && !conjuntos.has(l.conjuntoId)) conjuntos.set(l.conjuntoId, { ...vazia(l.conjuntoId, l.conjuntoNome ?? ''), campanhaId: l.campanhaId, metaOtimizacao: null, tipoDestino: null, orcamentoDiario: null, orcamentoTotal: null, inicio: null, fim: null })
    if (!anuncios.has(l.anuncioId)) anuncios.set(l.anuncioId, { ...vazia(l.anuncioId, l.anuncioNome), conjuntoId: l.conjuntoId, campanhaId: l.campanhaId, criadaEm: null, criativo: { id: null, titulo: null, texto: null, miniatura: null, tipo: null, cta: null } })
  }
  // um anuncio sem campanha_id proprio herda a do conjunto
  const campanhaDoAnuncio = (a: EntAnuncio): string | null => a.campanhaId ?? (a.conjuntoId ? (conjuntos.get(a.conjuntoId)?.campanhaId ?? null) : null)

  const totalPorAnuncio = new Map<string, LinhaInsightExtra[]>()
  for (const l of e.totais) totalPorAnuncio.set(l.anuncioId, [...(totalPorAnuncio.get(l.anuncioId) ?? []), l])
  // a campanha de um dia vem do anuncio (a linha pode nao a trazer)
  const campanhaDeLinha = (l: LinhaInsightExtra): string | null => l.campanhaId ?? (anuncios.has(l.anuncioId) ? campanhaDoAnuncio(anuncios.get(l.anuncioId)!) : null)

  const listaAnuncios = (conjuntoId: string): PainelAnuncio[] =>
    [...anuncios.values()].filter((a) => a.conjuntoId === conjuntoId).map((a) => {
      const ls = totalPorAnuncio.get(a.id) ?? []
      const { conjuntoId: _c, campanhaId: _k, ...resto } = a
      return { ...resto, totais: metricasDe(somaDe(ls)), tiposAcao: tiposAcaoDe(ls[0]) }
    })
  const listaConjuntos = (campanhaId: string): PainelConjunto[] =>
    [...conjuntos.values()].filter((j) => j.campanhaId === campanhaId).map((j) => {
      const ans = listaAnuncios(j.id)
      const { campanhaId: _k, ...resto } = j
      return { ...resto, totais: metricasDe(somaDe(e.totais.filter((l) => l.conjuntoId === j.id || (!l.conjuntoId && anuncios.get(l.anuncioId)?.conjuntoId === j.id)))), anuncios: ans }
    })

  const lista: PainelCampanha[] = [...campanhas.values()].map((c) => ({
    ...c,
    totais: metricasDe(somaDe(e.totais.filter((l) => campanhaDeLinha(l) === c.id))),
    conjuntos: listaConjuntos(c.id),
  }))
  lista.sort((a, b) => b.totais.gasto - a.totais.gasto || a.nome.localeCompare(b.nome))

  const porCampanha: Record<string, PontoDia[]> = {}
  for (const c of lista) porCampanha[c.id] = serieDe(e.dias.filter((l) => campanhaDeLinha(l) === c.id))

  const lido = e.lidoEm !== null
  return { conta: { nome: e.conta.nome, moeda: e.conta.moeda, lidoEm: e.lidoEm }, lido, totais: metricasDe(somaDe(e.totais)), campanhas: lista, serie: { conta: serieDe(e.dias), campanhas: porCampanha } }
}
