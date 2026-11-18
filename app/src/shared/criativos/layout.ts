import type { CamposCriativo } from '../tipos'
import { esc, rico } from './rico'

// Camada do editor (Create): etiquetas data-campo no HTML do anuncio + deslocamento/escala por bloco (campos._layout).
// Aditivo: so acrescenta atributos e uma <style>; o HTML dos modelos nao muda.
export interface Disp {
  dx: number
  dy: number
  s: number
}
export type Layout = Record<string, Disp>

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d)

export function lerLayout(c: CamposCriativo): Layout {
  const bruto = c._layout
  if (typeof bruto !== 'string' || !bruto) return {}
  try {
    const o = JSON.parse(bruto) as Record<string, Partial<Disp>>
    const out: Layout = {}
    for (const [k, v] of Object.entries(o)) {
      if (!/^[\w#-]+$/.test(k) || typeof v !== 'object' || v === null) continue
      out[k] = { dx: num(v.dx, 0), dy: num(v.dy, 0), s: Math.min(Math.max(num(v.s, 1), 0.2), 4) }
    }
    return out
  } catch {
    return {}
  }
}

const identidade = (d: Disp): boolean => Math.abs(d.dx) < 0.5 && Math.abs(d.dy) < 0.5 && Math.abs(d.s - 1) < 0.005

export function escreverLayout(c: CamposCriativo, l: Layout): CamposCriativo {
  const r: CamposCriativo = { ...c }
  const ativos = Object.fromEntries(Object.entries(l).filter(([, d]) => !identidade(d)).map(([k, d]) => [k, { dx: Math.round(d.dx), dy: Math.round(d.dy), s: Math.round(d.s * 1000) / 1000 }]))
  if (Object.keys(ativos).length) r._layout = JSON.stringify(ativos)
  else delete r._layout
  return r
}

/** Div aberta (com data-box e sem data-campo) que contem directamente a posicao `idx`. */
function divDe(s: string, idx: number, de: number): { ini: number; tag: string; nome: string } | null {
  const re = /<(\/?)(div|span|p|small|li)\b[^>]*>/g
  re.lastIndex = de
  const pilha: Array<{ ini: number; tag: string; nome: string }> = []
  for (let m = re.exec(s); m && m.index < idx; m = re.exec(s)) {
    if (m[1]) pilha.pop()
    else pilha.push({ ini: m.index, tag: m[0], nome: m[2] as string })
  }
  return pilha[pilha.length - 1] ?? null
}
const colarFim = (t: string): string => t.replace(/\s+(\S+)\s+(\S+)$/, ' $1 $2')
const quebrarFim = (t: string): string => (t.includes('\n') ? t : t.replace(/ (\S+)$/, '\n$1'))

/**
 * Etiqueta com data-campo o bloco (div data-box) cujo texto e o valor de um campo (ou item de lista).
 * O valor pode vir sozinho no bloco ou ao lado de outros nos (icone, rotulo): conta o no de texto `>valor<`.
 */
export function marcarCampos(html: string, campos: CamposCriativo, defs: Array<{ id: string; tipo: string }>): string {
  let out = html
  const tenta = (valor: string, chave: string): void => {
    if (!valor.trim()) return
    const variantes = new Set<string>()
    for (const v of [valor, colarFim(valor), quebrarFim(valor)]) {
      variantes.add(rico(v))
      variantes.add(esc(v))
      variantes.add(esc(`@${v}`))
    }
    const paras = valor.split(/\n+/).filter(Boolean)
    if (paras.length > 1) variantes.add(paras.map((q) => `<p>${rico(q)}</p>`).join(''))
    for (const inner of variantes) {
      const alvo = `>${inner}<`
      let de = Math.max(0, out.indexOf('<body'))
      for (;;) {
        const i = out.indexOf(alvo, de)
        if (i < 0) break
        const d = divDe(out, i, Math.max(0, out.indexOf('<body')))
        if (d && !d.tag.includes('data-campo') && !/class="ad[ "]/.test(d.tag)) {
          out = `${out.slice(0, d.ini + 1 + d.nome.length)} data-campo="${chave}"${out.slice(d.ini + 1 + d.nome.length)}`
          return
        }
        de = i + 1
      }
    }
  }
  for (const d of defs) {
    const v = campos[d.id]
    if (d.tipo === 'texto' || d.tipo === 'texto-rico') {
      if (typeof v === 'string') tenta(v, d.id)
    } else if (d.tipo === 'lista') {
      const a = Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : []
      a.map((s) => s.trim()).filter(Boolean).forEach((s, i) => tenta(s, `${d.id}#${i}`))
    }
  }
  return out
}

export const cssLayout = (l: Layout): string =>
  Object.entries(l)
    .filter(([, d]) => !identidade(d))
    .map(([k, d]) => `[data-campo="${k}"]{transform:translate(${d.dx}px,${d.dy}px) scale(${d.s});transform-origin:50% 50%}`)
    .join('')

export function aplicarEditor(html: string, campos: CamposCriativo, defs: Array<{ id: string; tipo: string }>): string {
  const marcado = marcarCampos(html, campos, defs)
  const css = cssLayout(lerLayout(campos))
  return css ? marcado.replace('</head>', `<style>${css}</style></head>`) : marcado
}
