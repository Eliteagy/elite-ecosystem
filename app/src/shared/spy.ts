// Spy (Fase E): tipos e funcoes puras. Sem Electron, sem rede. O texto da pagina da Meta e NAO CONFIAVEL: so se le, nunca se executa.
export const ORIGENS = ['meta', 'tiktok', 'link', 'ficheiro', 'telegram'] as const
export type OrigemRec = (typeof ORIGENS)[number]
export const TIPOS_REC = ['estatico', 'video', 'carrossel'] as const
export type TipoRec = (typeof TIPOS_REC)[number]
export const ESTADOS_REC = ['novo', 'a_analisar', 'virou_template', 'virou_guiao', 'em_teste'] as const
export type EstadoRec = (typeof ESTADOS_REC)[number]

export const ESTILOS_PADRAO = ['Foto real + UI', 'Texto grande em cor', 'Nativo (chat, post)', 'Pergunta de dor', 'Antes/depois', 'Talking head', 'UGC', 'Split-screen', 'Legendas grandes']

export interface Recomendacao {
  id: string
  espacoId: number
  origem: OrigemRec
  url: string
  anunciante: string
  inicio: string | null
  dias: number | null
  tipo: TipoRec
  estilos: string[]
  nota: string
  estado: EstadoRec
  ficheiros: string[]
  criadoEm: string
}

export interface EntradaRec {
  espacoId: number
  origem: OrigemRec
  url?: string
  anunciante?: string
  inicio?: string | null
  dias?: number | null
  tipo?: TipoRec
  estilos?: string[]
  nota?: string
  /** Chave de dedupe (ex. telegram:<ficheiro>); repetir a mesma nao cria outra. */
  chave?: string
  ficheiros?: string[]
}

export interface Seguido {
  id: number
  espacoId: number
  nome: string
  url: string
  ultimaVisita: string | null
  ultimosNovos: number | null
}

export const SEGUIDOS_LR = ['Jobber', 'Housecall Pro', 'PetDesk']

export const urlBibliotecaMeta = (q: string, o: { pais?: string; midia?: 'all' | 'image' | 'video'; ativosHaDias?: number; hoje?: Date } = {}): string => {
  const p = new URLSearchParams({ active_status: 'active', ad_type: 'all', country: (o.pais ?? 'PT').toUpperCase(), media_type: o.midia ?? 'all', search_type: 'keyword_unordered', q })
  if (o.ativosHaDias && o.ativosHaDias > 0) {
    const d = new Date((o.hoje ?? new Date()).getTime() - o.ativosHaDias * 86400000)
    p.set('start_date[max]', d.toISOString().slice(0, 10))
  }
  return `https://www.facebook.com/ads/library/?${p.toString()}`
}

const MESES: Record<string, number> = {
  jan: 1, janeiro: 1, january: 1, fev: 2, feb: 2, fevereiro: 2, february: 2, mar: 3, marco: 3, march: 3, abr: 4, apr: 4, abril: 4, april: 4,
  mai: 5, may: 5, maio: 5, jun: 6, junho: 6, june: 6, jul: 7, julho: 7, july: 7, ago: 8, aug: 8, agosto: 8, august: 8,
  set: 9, sep: 9, sept: 9, setembro: 9, september: 9, out: 10, oct: 10, outubro: 10, october: 10, nov: 11, novembro: 11, november: 11, dez: 12, dec: 12, dezembro: 12, december: 12,
}
const semAcentos = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
const valida = (a: number, m: number, d: number): string | null => {
  if (a < 2000 || a > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null
  const dt = new Date(Date.UTC(a, m - 1, d))
  if (dt.getUTCMonth() !== m - 1) return null
  return dt.toISOString().slice(0, 10)
}
const MARCADOR = /(started running on|running since|come[cç]ou a ser (?:veiculado|publicado) (?:em|a)|em veicula[cç][aã]o desde|veiculado desde|ativo desde|active since)/i

/** Le uma data a PARTIR do inicio do texto dado (PT e EN). Devolve AAAA-MM-DD ou null. */
export function lerData(trecho: string): string | null {
  const t = semAcentos(trecho).toLowerCase().replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim()
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t)
  if (m) return valida(+m[1]!, +m[2]!, +m[3]!)
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(t)
  if (m) return valida(+m[3]!, +m[2]!, +m[1]!) // PT: dia/mes/ano
  m = /^(\d{1,2})(?: de)? ([a-z]{3,9})(?: de)? (\d{4})/.exec(t)
  if (m && MESES[m[2]!]) return valida(+m[3]!, MESES[m[2]!]!, +m[1]!)
  m = /^([a-z]{3,9}) (\d{1,2})(?:st|nd|rd|th)? (\d{4})/.exec(t)
  if (m && MESES[m[1]!]) return valida(+m[3]!, MESES[m[1]!]!, +m[2]!)
  return null
}

export const diasEntre = (inicio: string, hoje: Date): number => Math.max(0, Math.floor((Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate()) - Date.parse(inicio + 'T00:00:00Z')) / 86400000))

/** "Started running on 12 Mar 2025" / "Comecou a ser veiculado em 12 de mar de 2025" -> inicio + dias no ar a `hoje`. */
export function lerInicio(texto: string, hoje: Date = new Date()): { inicio: string; dias: number } | null {
  const m = MARCADOR.exec(texto)
  if (!m) return null
  const inicio = lerData(texto.slice(m.index + m[0].length).replace(/^[\s:]+/, '').slice(0, 60))
  return inicio ? { inicio, dias: diasEntre(inicio, hoje) } : null
}

const RUIDO = /^(active|inactive|ativo|inativo|library id|id da biblioteca|identifica[cç][aã]o da biblioteca|started running|come[cç]ou|platforms|plataformas|identifica[cç][aã]o|transpar[eê]ncia|ver detalhes|ver resumo|estado online|sponsored|patrocinado|publicidade|see ad details|ver detalhes|open dropdown|abrir lista|this ad has multiple versions|este an[uú]ncio tem|\d+ ads use|\d+ an[uú]ncios)/i
/** Anunciante: a linha logo antes de "Sponsored/Patrocinado"; senao a 1.a linha que nao e boilerplate. Best effort: o utilizador pode corrigir no formulario. */
export function lerAnunciante(texto: string): string {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const i = linhas.findIndex((l) => /^(sponsored|patrocinado|publicidade)$/i.test(l))
  if (i > 0 && !RUIDO.test(linhas[i - 1]!)) return linhas[i - 1]!.slice(0, 80)
  const c = linhas.find((l) => !RUIDO.test(l) && l.length <= 80 && !/^\d+$/.test(l))
  return (c ?? '').slice(0, 80)
}

export const lerTipoDoTexto = (texto: string, temVideo: boolean): TipoRec => (temVideo ? 'video' : /carousel|carrossel|\b\d+ (?:ads|an[uú]ncios) (?:use|utilizam|usam)/i.test(texto) ? 'carrossel' : 'estatico')

/** Anuncios cujo "Started running" e posterior a ultimaVisita: e o que o ecra mostra como "N novos". So conta os ja carregados na pagina. */
export function contarNovos(textos: string[], ultimaVisita: string | null): { novos: number; lidos: number } {
  let lidos = 0
  let novos = 0
  for (const t of textos) {
    const r = lerInicio(t)
    if (!r) continue
    lidos++
    if (ultimaVisita && r.inicio > ultimaVisita.slice(0, 10)) novos++
  }
  return { novos, lidos }
}

/** INDEX.jsonl do Telegram: uma linha JSON por exemplo. Tolerante: aceita ficheiro|file|path, nota|text|caption. Linha invalida ou sem ficheiro e ignorada. */
export function lerIndexTelegram(jsonl: string): Array<{ ficheiro: string; nota: string; url: string; autor: string; data: string | null; espaco: string | null }> {
  const out: Array<{ ficheiro: string; nota: string; url: string; autor: string; data: string | null; espaco: string | null }> = []
  const vistos = new Set<string>()
  for (const l of jsonl.split(/\r?\n/)) {
    if (!l.trim()) continue
    let o: Record<string, unknown>
    try {
      o = JSON.parse(l) as Record<string, unknown>
    } catch {
      continue
    }
    const s = (...k: string[]): string => {
      for (const x of k) if (typeof o[x] === 'string' && (o[x] as string).trim()) return (o[x] as string).trim()
      return ''
    }
    const ficheiro = s('ficheiro', 'file', 'path', 'ficheiro_local').replace(/\\/g, '/')
    if (!ficheiro || vistos.has(ficheiro)) continue
    vistos.add(ficheiro)
    out.push({ ficheiro, nota: s('nota', 'text', 'caption', 'legenda'), url: s('url', 'link'), autor: s('anunciante', 'autor', 'from'), data: s('data', 'date', 'criado_em') || null, espaco: s('espaco', 'space') || null })
  }
  return out
}

export const slugPasta = (id: string): boolean => /^rec-[a-z0-9-]{6,40}$/.test(id)
