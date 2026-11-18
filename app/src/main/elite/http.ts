/** Pedidos HTTP do Elite Ecosystem (processo main): timeout, cache em memória e um parser de RSS mínimo. */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) EliteEcosystem/1.0'

export async function obterTexto(url: string, init?: RequestInit, timeoutMs = 9000): Promise<string> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal, headers: { 'User-Agent': UA, ...(init?.headers ?? {}) } })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.text()
  } finally {
    clearTimeout(t)
  }
}

export async function obterJson<T>(url: string, init?: RequestInit, timeoutMs?: number): Promise<T> {
  return JSON.parse(await obterTexto(url, init, timeoutMs)) as T
}

const cache = new Map<string, { ate: number; valor: unknown }>()

/** Cache de 30 min por chave: protege quotas e deixa o ecrã rápido ao voltar. */
export async function emCache<T>(chave: string, fn: () => Promise<T>, ms = 30 * 60 * 1000): Promise<T> {
  const c = cache.get(chave)
  if (c && c.ate > Date.now()) return c.valor as T
  const valor = await fn()
  cache.set(chave, { ate: Date.now() + ms, valor })
  return valor
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" }
const desentidade = (s: string): string =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e: string) => ENT[e] ?? '')
    .trim()

/** Itens de um feed RSS: cada item vira um mapa tag -> texto (só a primeira ocorrência de cada tag). */
export function itensRss(xml: string): Array<Record<string, string>> {
  const itens: Array<Record<string, string>> = []
  for (const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)) {
    const campos: Record<string, string> = {}
    for (const t of m[1]!.matchAll(/<([\w:]+)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
      const nome = t[1]!
      if (!(nome in campos)) campos[nome] = desentidade(t[2]!)
    }
    itens.push(campos)
  }
  return itens
}

/** "20K+" / "2,000+" / "1M+" -> número. */
export function lerTrafego(s?: string): number | undefined {
  if (!s) return undefined
  const m = s.replace(/[,+\s]/g, '').match(/^([\d.]+)([KkMm]?)$/)
  if (!m) return undefined
  const n = parseFloat(m[1]!)
  const u = m[2]!.toLowerCase()
  return u === 'm' ? n * 1e6 : u === 'k' ? n * 1e3 : n
}

export const escaparRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
