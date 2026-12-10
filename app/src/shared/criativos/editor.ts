import type { CamposCriativo, FormatoCriativo } from '../tipos'
import { camposPorOmissao, MODELOS, type Modelo } from './templates'
import type { Disp } from './layout'

// Logica pura do editor Create: encaixe no quadro, marcacao rica, variantes deterministicas, frases do dono.
export interface Caixa {
  cx: number
  cy: number
  w: number
  h: number
}
export const ESCALA_MIN = 0.4
export const ESCALA_MAX = 2.5

/** Mantem o bloco inteiro dentro do quadro: base = caixa sem deslocamento/escala. */
export function encaixar(base: Caixa, l: Disp, quadro: { w: number; h: number }): Disp {
  const smax = Math.min(ESCALA_MAX, quadro.w / base.w, quadro.h / base.h)
  const s = Math.min(Math.max(l.s, Math.min(ESCALA_MIN, smax)), smax)
  const mw = (base.w * s) / 2
  const mh = (base.h * s) / 2
  const cx = Math.min(Math.max(base.cx + l.dx, mw), quadro.w - mw)
  const cy = Math.min(Math.max(base.cy + l.dy, mh), quadro.h - mh)
  return { dx: cx - base.cx, dy: cy - base.cy, s }
}

/** Cola o centro ao eixo do quadro quando esta a menos de `tol` px. */
export const colarEixo = (centro: number, eixo: number, tol = 8): { v: number; colou: boolean } =>
  Math.abs(centro - eixo) <= tol ? { v: eixo, colou: true } : { v: centro, colou: false }

export type Marca = 'b' | 'mark' | 'chip' | 'ac'
const PAR: Record<Marca, [string, string]> = { b: ['**', '**'], mark: ['==', '=='], chip: ['[[', ']]'], ac: ['{{', '}}'] }

/** Envolve a seleccao [ini,fim) na marcacao; sem seleccao envolve tudo; se ja esta envolvida, desfaz. */
export function envolver(texto: string, ini: number, fim: number, tipo: Marca): { texto: string; ini: number; fim: number } {
  const [a, f] = PAR[tipo]
  let i = ini
  let j = fim
  if (i === j) {
    i = 0
    j = texto.length
  }
  if (i >= a.length && texto.slice(i - a.length, i) === a && texto.slice(j, j + f.length) === f) {
    return { texto: texto.slice(0, i - a.length) + texto.slice(i, j) + texto.slice(j + f.length), ini: i - a.length, fim: j - a.length }
  }
  return { texto: texto.slice(0, i) + a + texto.slice(i, j) + f + texto.slice(j), ini: i + a.length, fim: j + a.length }
}

export interface VarianteGerada {
  modelo: string
  formato: FormatoCriativo
  campos: CamposCriativo
}
const pasta = (f: string): string => f.split('/').slice(0, -1).join('/')

/** Variantes deterministicas (sem LLM): roda fundos/cores, fotos e modelos compativeis; o texto fica VERBATIM. */
export function gerarVariantes(m: Modelo, campos: CamposCriativo, formato: FormatoCriativo, fotos: string[], n = 5, modelos: Modelo[] = MODELOS): VarianteGerada[] {
  const estilo: VarianteGerada[] = []
  for (const d of m.campos.filter((c) => c.tipo === 'escolha' || c.tipo === 'cor'))
    for (const o of d.opcoes ?? []) if (o.v !== (campos[d.id] ?? d.padrao)) estilo.push({ modelo: m.id, formato, campos: { ...campos, [d.id]: o.v } })
  const imagens: VarianteGerada[] = []
  for (const d of m.campos.filter((c) => c.tipo === 'foto')) {
    const atual = typeof campos[d.id] === 'string' ? (campos[d.id] as string) : ''
    const pool = fotos.filter((f) => f !== atual).sort((a, b) => Number(pasta(b) === pasta(atual)) - Number(pasta(a) === pasta(atual)))
    for (const f of pool.slice(0, n)) imagens.push({ modelo: m.id, formato, campos: { ...campos, [d.id]: f } })
  }
  const textos = m.campos.filter((c) => (c.tipo === 'texto' || c.tipo === 'texto-rico' || c.tipo === 'lista') && campos[c.id])
  const outros: VarianteGerada[] = []
  for (const o of modelos) {
    if (o.id === m.id || !o.formatos.includes(formato)) continue
    if (!textos.every((t) => o.campos.some((c) => c.id === t.id && c.tipo === t.tipo))) continue
    const { _layout: _l, ...resto } = campos
    void _l
    outros.push({ modelo: o.id, formato, campos: { ...camposPorOmissao(o), ...resto } })
  }
  const vistos = new Set<string>([JSON.stringify([m.id, formato, campos])])
  const out: VarianteGerada[] = []
  const grupos = [imagens, estilo, outros]
  for (let r = 0; out.length < n && grupos.some((g) => r < g.length); r++) {
    for (const g of grupos) {
      const v = g[r]
      if (!v || out.length >= n) continue
      const k = JSON.stringify([v.modelo, v.formato, v.campos])
      if (vistos.has(k)) continue
      vistos.add(k)
      out.push(v)
    }
  }
  return out
}

/** Frases citadas dos guioes E1/E2 de copy-dono.md (palavras do dono, verbatim). */
export function frasesDono(md: string): string[] {
  const i = md.indexOf('### E1')
  if (i < 0) return []
  const resto = md.slice(i)
  const fim = resto.search(/\n## |\nDiferença/)
  const bloco = fim > 0 ? resto.slice(0, fim) : resto
  const out: string[] = []
  for (const m of bloco.matchAll(/[“"]([^”"\n]{6,})[”"]/g)) {
    const f = (m[1] as string).trim()
    if (!out.includes(f)) out.push(f)
  }
  return out
}

/** Desfazer/refazer: pilha de estados; `grupo` junta edicoes seguidas (escrever) numa so entrada. */
export class Historico<T> {
  private passado: T[] = []
  private futuro: T[] = []
  private grupo = ''
  private em = 0
  constructor(public atual: T) {}
  empurrar(n: T, grupo = '', agora = Date.now()): void {
    if (!(grupo && grupo === this.grupo && agora - this.em < 1000)) this.passado.push(this.atual)
    if (this.passado.length > 100) this.passado.shift()
    this.futuro = []
    this.atual = n
    this.grupo = grupo
    this.em = agora
  }
  desfazer(): T | null {
    const p = this.passado.pop()
    if (p === undefined) return null
    this.futuro.push(this.atual)
    this.atual = p
    this.grupo = ''
    return p
  }
  refazer(): T | null {
    const f = this.futuro.pop()
    if (f === undefined) return null
    this.passado.push(this.atual)
    this.atual = f
    this.grupo = ''
    return f
  }
  get podeDesfazer(): boolean {
    return this.passado.length > 0
  }
  get podeRefazer(): boolean {
    return this.futuro.length > 0
  }
}

/** Primeiro codigo livre: prefixo + 1, 2, 3... */
export function codigoLivre(prefixo: string, existentes: ReadonlySet<string>): string {
  let n = 1
  while (existentes.has(`${prefixo}${n}`)) n++
  return `${prefixo}${n}`
}

/** Itens de um campo lista tal como o render os conta (aparados, sem vazios). */
export const itensLista = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : []).map((s) => String(s).trim()).filter(Boolean)

/**
 * HTML editado (contenteditable) -> marcacao rica. Inverso de rico(): b/strong -> **, mark -> ==, span.chip -> [[ ]], span.ac -> {{ }};
 * br e blocos viram quebra de linha; entidades decodificadas; sem aninhamento (a marca de fora ganha).
 */
export function htmlParaMarcacao(html: string): string {
  const PAR: Record<string, [string, string]> = { b: ['**', '**'], mark: ['==', '=='], chip: ['[[', ']]'], ac: ['{{', '}}'] }
  const pilha: Array<string | null> = []
  let dentro = ''
  let out = ''
  const dec = (t: string): string => t.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\u00a0/g, ' ')
  const quebra = (): void => {
    if (out && !out.endsWith('\n')) out += '\n'
  }
  const re = /<(\/?)([a-zA-Z0-9]+)([^>]*)>|([^<]+)/g
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[4] !== undefined) {
      out += dec(m[4])
      continue
    }
    const fecha = !!m[1]
    const tag = (m[2] as string).toLowerCase()
    const cls = /class="([^"]*)"/.exec(m[3] ?? '')?.[1] ?? ''
    const marca = tag === 'b' || tag === 'strong' ? 'b' : tag === 'mark' ? 'mark' : tag === 'span' && /\bchip\b/.test(cls) ? 'chip' : tag === 'span' && /\bac\b/.test(cls) ? 'ac' : null
    if (tag === 'br') {
      out += '\n'
    } else if (!fecha) {
      if (tag === 'div' || tag === 'p') quebra()
      if (marca && !dentro) {
        out += (PAR[marca] as [string, string])[0]
        dentro = marca
        pilha.push(marca)
      } else pilha.push(null)
    } else {
      const topo = pilha.pop()
      if (topo) {
        out += (PAR[topo] as [string, string])[1]
        dentro = ''
      }
      if (tag === 'div' || tag === 'p') quebra()
    }
  }
  return out.replace(/\n+$/, '')
}

const NICHO_CHAVE: Record<string, string> = { vet: 'vet', fisio: 'fisio', ginasios: 'ginasio', oficinas: 'oficina', oticas: 'otic', seguros: 'segur' }
const slug = (n: string): string => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Fotos do anuncio do espaco activo: uploads/ do espaco, a pasta do espaco e as fotos do nicho em codex/. Nunca 1..15.jpeg. */
export function fotosDoEspaco(todas: string[], espacoNome: string, nicho: string): string[] {
  const e = slug(espacoNome)
  const chave = NICHO_CHAVE[nicho] ?? slug(nicho)
  return todas.filter((f) => {
    const [pasta, ...resto] = f.split('/')
    if (!resto.length) return false
    if (pasta === e) return true
    return pasta === 'codex' && !!chave && (resto[0] as string).toLowerCase().includes(chave)
  })
}

/** Nomes de demonstracao que vem nas seeds e nos defaults dos templates. */
const MARCA_DEMO = /Espa[çc]o (?:Exemplo|Pessoal|Segundo|Terceiro)|Neg[óo]cio Exemplo/g

/** Troca os nomes de demonstracao pelo nome do espaco activo, em todos os campos de texto e listas. */
export function comMarca(campos: CamposCriativo, marca: string | undefined): CamposCriativo {
  const nome = marca?.trim()
  if (!nome) return campos
  const troca = (v: string): string => v.replace(MARCA_DEMO, nome)
  return Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, typeof v === 'string' ? troca(v) : Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? troca(x) : x)) : v])) as CamposCriativo
}

/**
 * Melhor exemplo de um modelo: seed do nicho no espaco activo > seed do espaco > seed de outro espaco > defaults.
 * Com `marca`, os nomes de demonstracao passam a ser o nome do espaco; uma seed de outro espaco nao traz o nicho dele.
 */
export function exemploDe<C extends { modelo: string; nicho: string; formato: FormatoCriativo; campos: CamposCriativo }>(m: Modelo, ativos: C[], outros: C[], nicho: string, marca?: string): { campos: CamposCriativo; formato: FormatoCriativo; nicho: string } {
  const doEspaco = [...ativos.filter((c) => c.modelo === m.id && c.nicho === nicho), ...ativos.filter((c) => c.modelo === m.id)][0]
  const pick = doEspaco ?? outros.find((c) => c.modelo === m.id)
  if (pick) return { campos: comMarca({ ...camposPorOmissao(m), ...pick.campos }, marca), formato: pick.formato, nicho: doEspaco ? pick.nicho : nicho }
  return { campos: comMarca(camposPorOmissao(m), marca), formato: m.formatos[0] as FormatoCriativo, nicho }
}
