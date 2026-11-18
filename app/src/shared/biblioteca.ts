// Leitores puros dos ficheiros que alimentam Winners / Brand & learning. Sem fs: o processo principal le o texto e chama isto.

export interface Vencedor {
  rank: number
  formato: string
  anunciante: string
  evidencia: string
  /** Dias no ar (so evidencia AD-LEVEL); null quando so ha prova de formato. */
  dias: number | null
  aspecto: string
  pasta: string
  /** Prefixo numerico da pasta ("16"), liga a VET_VEN_16x. */
  nn: string
  /** ficha.json da pasta (so existe nas mais recentes); null/ausente = so ha os campos do INDEX. */
  ficha?: FichaVencedor | null
}

export interface FichaVencedor {
  estrutura: string
  idBiblioteca: string
  /** YYYY-MM-DD */
  inicio: string
  formato: string
  textoPrincipal: string
  titulo: string
  descricao: string
  cta: string
  destino: string
  objectivo: string
  impressoes: string
  notaMeta: string
  anunciante: { pagina: string; paginaId: string; fundador: string; programa: string; evento: string }
  vereditoDono: string
  fonte: string
}

export type VeredictoVencedor = 'sim' | 'nao'

export interface RegistoVeredicto {
  pasta: string
  veredicto: VeredictoVencedor
  nota: string
  atualizadoEm: string
}

const NOTA_MAX = 280

/** Valida a entrada do IPC (nao confiavel). Lanca em valor mau; devolve a forma limpa. */
export function validarVeredicto(pasta: unknown, veredicto: unknown, nota: unknown): { pasta: string; veredicto: VeredictoVencedor; nota: string } {
  if (typeof pasta !== 'string' || !/^\d{2}-[a-z0-9][a-z0-9._-]*$/i.test(pasta)) throw new Error('pasta invalida')
  if (veredicto !== 'sim' && veredicto !== 'nao') throw new Error('veredicto invalido')
  if (nota !== undefined && nota !== null && typeof nota !== 'string') throw new Error('nota invalida')
  const n = (nota ?? '').trim()
  if (n.length > NOTA_MAX) throw new Error('nota demasiado longa')
  return { pasta, veredicto, nota: n }
}

/** Le o texto de um ficheiro ficha.json; tolerante: vazio, JSON partido ou nao-objecto -> null. */
export function parseFichaVencedor(txt: string): FichaVencedor | null {
  let v: unknown
  try {
    v = JSON.parse(txt)
  } catch {
    return null
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const s = (x: unknown): string => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '')
  const a = o.anunciante && typeof o.anunciante === 'object' && !Array.isArray(o.anunciante) ? (o.anunciante as Record<string, unknown>) : {}
  return {
    estrutura: s(o.estrutura),
    idBiblioteca: s(o.id_biblioteca),
    inicio: s(o.inicio),
    formato: s(o.formato),
    textoPrincipal: s(o.texto_principal),
    titulo: s(o.titulo),
    descricao: s(o.descricao),
    cta: s(o.cta),
    destino: s(o.destino),
    objectivo: s(o.objectivo),
    impressoes: s(o.impressoes),
    notaMeta: s(o.nota_meta),
    anunciante: { pagina: s(a.pagina), paginaId: s(a.pagina_id), fundador: s(a.fundador_que_aparece), programa: s(a.programa), evento: s(a.evento) },
    vereditoDono: s(o.veredicto_dono),
    fonte: s(o.fonte),
  }
}

/** Dias inteiros entre `inicio` (YYYY-MM-DD) e `hoje` (data local); null se a data for invalida ou futura. */
export function diasNoAr(inicio: string, hoje: Date): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(inicio)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const ini = new Date(Date.UTC(y, mo - 1, d))
  if (ini.getUTCFullYear() !== y || ini.getUTCMonth() !== mo - 1 || ini.getUTCDate() !== d) return null
  const dias = Math.round((Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()) - ini.getTime()) / 86400000)
  return dias < 0 ? null : dias
}

export interface EstruturaCopy {
  id: string
  titulo: string
  passos: string[]
  nota: string
}

export interface Aprendizagem {
  data: string
  etiqueta: string
  texto: string
}

export interface DadosBiblioteca {
  vencedores: Vencedor[]
  telegram: Array<Record<string, unknown>>
  estruturas: EstruturaCopy[]
  aprendizagens: Aprendizagem[]
  fonteAprendizagem: 'validacoes' | 'copy-dono' | 'nenhuma'
}

/** VET_VEN_161 / VET_VEN_091 -> "16" / "09" (os 2 primeiros digitos; o ultimo e a variante). */
export const winnerNn = (codigo: string): string | null => /^[A-Z]{3}_VEN_(\d{2})\d?$/.exec(codigo)?.[1] ?? null

/** Tira marcas de markdown e texto riscado, para mostrar na app. */
export const limparMd = (t: string): string =>
  t.replace(/~~[^~]*~~/g, '').replace(/\*\*/g, '').replace(/`/g, '').replace(/\s+/g, ' ').trim()

export function parseIndexVencedores(md: string): Vencedor[] {
  const out: Vencedor[] = []
  for (const linha of md.split(/\r?\n/)) {
    const c = linha.split('|').map((x) => x.trim())
    // | Rank | Format | Advertiser | Evidence | Aspect | Folder |
    if (c.length < 8 || !/^\d+$/.test(c[1] ?? '')) continue
    const pasta = c[6] ?? ''
    const nn = /^(\d{2})-/.exec(pasta)?.[1]
    if (!nn) continue
    const dias = /(\d+)\s+days running/.exec(c[4] ?? '')?.[1]
    out.push({ rank: Number(c[1]), formato: c[2] ?? '', anunciante: c[3] ?? '', evidencia: c[4] ?? '', dias: dias ? Number(dias) : null, aspecto: c[5] ?? '', pasta, nn })
  }
  return out
}

export function parseJsonl(txt: string): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = []
  for (const l of txt.split(/\r?\n/)) {
    if (!l.trim()) continue
    try {
      const v: unknown = JSON.parse(l)
      if (v && typeof v === 'object' && !Array.isArray(v)) out.push(v as Record<string, unknown>)
    } catch {
      // linha partida: ignora (nao inventa)
    }
  }
  return out
}

function secao(md: string, titulo: RegExp): string {
  const linhas = md.split(/\r?\n/)
  const i = linhas.findIndex((l) => /^##\s/.test(l) && titulo.test(l))
  if (i < 0) return ''
  const f = linhas.findIndex((l, k) => k > i && /^##\s/.test(l))
  return linhas.slice(i + 1, f < 0 ? undefined : f).join('\n')
}

export function parseEstruturas(md: string): EstruturaCopy[] {
  const corpo = secao(md, /Estruturas/i)
  const out: EstruturaCopy[] = []
  let atual: EstruturaCopy | null = null
  for (const l of corpo.split(/\r?\n/)) {
    const h = /^###\s+(E\d+)\.\s*(.+)$/.exec(l)
    if (h) {
      atual = { id: h[1] ?? '', titulo: limparMd(h[2] ?? ''), passos: [], nota: '' }
      out.push(atual)
      continue
    }
    if (!atual) continue
    const p = /^\d+\.\s+(.+)$/.exec(l)
    if (p) atual.passos.push(limparMd(p[1] ?? ''))
    else if (l.trim() && !atual.nota) atual.nota = limparMd(l)
  }
  return out
}

/** Linhas "- 16-11 · Etiqueta: texto" (copy-dono Correccoes ou validacoes.md). */
export function parseAprendizagens(md: string, so?: RegExp): Aprendizagem[] {
  const corpo = so ? secao(md, so) : md
  const out: Aprendizagem[] = []
  for (const l of corpo.split(/\r?\n/)) {
    const m = /^-\s+(\d{1,2}-\d{1,2})\s*·\s*(.+)$/.exec(l)
    if (!m) continue
    const resto = limparMd(m[2] ?? '')
    const dp = resto.indexOf(':')
    const etiqueta = dp > 0 && dp <= 16 ? resto.slice(0, dp) : ''
    const texto = (etiqueta ? resto.slice(dp + 1) : resto).trim()
    out.push({ data: m[1] ?? '', etiqueta, texto: texto.length > 240 ? `${texto.slice(0, 237)}...` : texto })
  }
  return out
}
