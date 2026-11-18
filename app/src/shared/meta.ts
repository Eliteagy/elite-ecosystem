// Ligacao a Meta (Fase F): tipos partilhados + funcoes puras (sem rede, sem Electron).
// Regra: NADA aqui transporta a chave. O renderer so ve `temChave`.

export type EstadoLigacao = 'sem_conta' | 'sem_chave' | 'guardada' | 'ligada' | 'erro'

export interface IdsLigacao {
  businessId: string | null
  contaId: string | null
  paginaId: string | null
  instagramId: string | null
  pixelId: string | null
}

export interface LigacaoMeta extends IdsLigacao {
  espacoId: number
  espaco: string
  estado: EstadoLigacao
  temChave: boolean
  contaNome: string | null
  contaEstado: string | null
  moeda: string | null
  scopes: string[]
  erro: string | null
  testadaEm: string | null
  ultimaLeitura: string | null
}

export interface ResultadoTeste {
  ok: boolean
  erro?: string
  utilizador?: string
  conta?: { nome: string; estado: string; moeda: string }
  scopes: string[]
  /** false se /me/permissions falhou: os scopes ficam por saber. */
  scopesLidos: boolean
  faltam: string[]
  ligacao?: LigacaoMeta
}

export interface ResultadoLeitura {
  ok: boolean
  erro?: string
  anuncios: number
  ligados: number
  semCodigo: number
  ligacao?: LigacaoMeta
  /** Leitura completa para o painel (campanhas, conjuntos, anuncios, insights). Ausente se a leitura base falhou. Uma falha aqui NAO invalida `ok`. */
  extra?: ResultadoExtra
}

export interface ResultadoExtra {
  ok: boolean
  erro?: string
  campanhas: number
  conjuntos: number
  anuncios: number
  /** Linhas diarias (anuncio x dia) lidas nos ultimos 90 dias. */
  dias: number
}

/** Resultado do "Ligar com Facebook". NUNCA transporta a chave: so estados, nomes e a validade em segundos. */
export interface EspacoLogin {
  espacoId: number
  espaco: string
  /** 'ignorado' = espaco sem conta nem business (ex. Espaço Terceiro): nunca recebe chave. */
  estado: EstadoLigacao | 'ignorado'
  contaNome: string | null
  erro?: string
}
export interface ResultadoLogin {
  ok: boolean
  erro?: string
  /** "ligado como <nome>" (de /me?fields=name). */
  utilizador?: string
  /** Validade da chave em segundos, como a Meta a devolveu; null se nao veio. */
  expiraEm?: number | null
  espacos: EspacoLogin[]
}

export interface MetricaCriativo {
  codigo: string
  gasto: number
  impressoes: number
  cliques: number
  /** Percentagem (1.5 = 1,5 %). */
  ctr: number | null
  leads: number
  cpl: number | null
  moeda: string | null
  anuncios: number
  lidoEm: string
}

export interface LinhaInsight {
  anuncioId: string
  anuncioNome: string
  gasto: number
  impressoes: number
  cliques: number
  ctr: number | null
  leads: number
}

export const SCOPES_FASE1 = ['ads_read']

const ESTADO_CONTA: Record<number, string> = { 1: 'ACTIVE', 2: 'DISABLED', 3: 'UNSETTLED', 7: 'PENDING_RISK_REVIEW', 8: 'PENDING_SETTLEMENT', 9: 'IN_GRACE_PERIOD', 100: 'PENDING_CLOSURE', 101: 'CLOSED', 201: 'ANY_ACTIVE', 202: 'ANY_CLOSED' }
export const nomeEstadoConta = (n: unknown): string => (typeof n === 'number' ? (ESTADO_CONTA[n] ?? `STATUS_${n}`) : 'UNKNOWN')

/** act\u005f123 sempre; aceita so digitos ou com prefixo; vazio -> null; lixo -> null. */
export function normalizarContaId(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim() : ''
  const m = /^(?:act_)?(\d{5,20})$/.exec(s)
  return m ? `act_${m[1]}` : null
}
export function normalizarId(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim() : ''
  return /^\d{5,24}$/.test(s) ? s : null
}

const num = (v: unknown): number => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : 0
}

/** Le a resposta de /act_X/insights?level=ad (uma pagina). Tolerante: linhas sem ad_id saem, nunca rebenta. */
export function normalizarInsights(resp: unknown): LinhaInsight[] {
  const dados = (resp as { data?: unknown } | null)?.data
  if (!Array.isArray(dados)) return []
  const out: LinhaInsight[] = []
  for (const r of dados as Array<Record<string, unknown>>) {
    if (!r || typeof r.ad_id !== 'string') continue
    const acoes = Array.isArray(r.actions) ? (r.actions as Array<{ action_type?: string; value?: string }>) : []
    const lead = acoes.find((a) => a.action_type === 'lead') ?? acoes.find((a) => a.action_type === 'onsite_conversion.lead_grouped')
    out.push({
      anuncioId: r.ad_id,
      anuncioNome: typeof r.ad_name === 'string' ? r.ad_name : '',
      gasto: num(r.spend),
      impressoes: num(r.impressions),
      cliques: num(r.clicks),
      ctr: r.ctr === undefined ? null : num(r.ctr),
      leads: lead ? num(lead.value) : 0,
    })
  }
  return out
}

/** Tipos de accao que a Meta usa para "lead". Sobrepoem-se (a mesma pessoa aparece em varios), por isso NUNCA se somam. */
export const TIPOS_LEAD = ['lead', 'onsite_conversion.lead_grouped', 'leadgen_grouped', 'onsite_web_lead', 'offsite_conversion.fb_pixel_lead', 'onsite_conversion.lead'] as const

export interface AcaoMeta {
  tipo: string
  valor: number
}

/** Le o array `actions` cru da Meta (valores em string). Tolerante: lixo sai, nunca rebenta. */
export function lerAcoes(v: unknown): AcaoMeta[] {
  if (!Array.isArray(v)) return []
  const out: AcaoMeta[] = []
  for (const a of v as Array<{ action_type?: unknown; value?: unknown }>) {
    if (a && typeof a.action_type === 'string') out.push({ tipo: a.action_type, valor: num(a.value) })
  }
  return out
}

/**
 * Leads de uma linha de insights = o MAIOR valor entre os tipos de lead conhecidos (TIPOS_LEAD), nao a soma:
 * `lead`, `onsite_conversion.lead_grouped`, etc. descrevem os MESMOS leads por caminhos diferentes, somar contava-os a dobrar.
 */
export function leadsDeAcoes(acoes: AcaoMeta[]): number {
  let max = 0
  for (const a of acoes) if ((TIPOS_LEAD as readonly string[]).includes(a.tipo) && a.valor > max) max = a.valor
  return max
}

/** Cliques no link: `inline_link_clicks` quando a Meta o devolve (mesmo 0); senao a accao `link_click`; senao 0. */
export function cliquesLinkDe(inlineLinkClicks: unknown, acoes: AcaoMeta[]): number {
  if (inlineLinkClicks !== undefined && inlineLinkClicks !== null && inlineLinkClicks !== '' && Number.isFinite(Number(inlineLinkClicks))) return Number(inlineLinkClicks)
  return acoes.find((a) => a.tipo === 'link_click')?.valor ?? 0
}

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** O nome do anuncio na Meta contem o nosso codigo (ex. "VET_EST_E1 | feed"). Fronteira: E1 nao casa em E10. Ganha o codigo mais longo. */
export function codigoDoNome(nome: string, codigos: string[]): string | null {
  let melhor: string | null = null
  for (const c of codigos) {
    if (!c) continue
    if (new RegExp(`(?<![A-Za-z0-9])${esc(c)}(?![A-Za-z0-9])`, 'i').test(nome) && (melhor === null || c.length > melhor.length)) melhor = c
  }
  return melhor
}

/** Soma os anuncios do mesmo criativo; CTR e CPL recalculados (nunca medias de medias). */
export function agregarPorCodigo(linhas: Array<{ codigo: string | null; gasto: number; impressoes: number; cliques: number; leads: number; moeda?: string | null; lidoEm?: string }>): MetricaCriativo[] {
  const m = new Map<string, MetricaCriativo>()
  for (const l of linhas) {
    if (!l.codigo) continue
    const a = m.get(l.codigo) ?? { codigo: l.codigo, gasto: 0, impressoes: 0, cliques: 0, ctr: null, leads: 0, cpl: null, moeda: l.moeda ?? null, anuncios: 0, lidoEm: l.lidoEm ?? '' }
    a.gasto += l.gasto
    a.impressoes += l.impressoes
    a.cliques += l.cliques
    a.leads += l.leads
    a.anuncios += 1
    m.set(l.codigo, a)
  }
  for (const a of m.values()) {
    a.gasto = Math.round(a.gasto * 100) / 100
    a.ctr = a.impressoes > 0 ? Math.round((a.cliques / a.impressoes) * 10000) / 100 : null
    a.cpl = a.leads > 0 ? Math.round((a.gasto / a.leads) * 100) / 100 : null
  }
  return [...m.values()].sort((x, y) => x.codigo.localeCompare(y.codigo))
}
