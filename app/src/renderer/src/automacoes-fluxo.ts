// Geometria do quadro das automações: que cartões existem, por que ordem, onde ficam por defeito e os fios.
import type { IdCartao, Posicoes, RegraIg } from '../../shared/ig-automacoes'

export const LARG = 236

/** Cadeia principal depois da 1.ª DM: seguir? → email? → passos → fim. */
export function cadeia(r: RegraIg): IdCartao[] {
  return [...(r.seguirObrigatorio ? (['seguir'] as IdCartao[]) : []), ...(r.pedirEmail ? (['email'] as IdCartao[]) : []), ...r.passos.map((_, i) => `passo-${i}` as IdCartao), 'fim']
}

export function cartoes(r: RegraIg): IdCartao[] {
  return ['gatilho', ...(r.respostaPublica.length ? (['publica'] as IdCartao[]) : []), 'abertura', ...cadeia(r)]
}

// lugares da cadeia em "serpente", como no mock aprovado
const LUGARES: Array<{ x: number; y: number }> = [
  { x: 610, y: 96 },
  { x: 610, y: 400 },
  { x: 610, y: 660 },
  { x: 318, y: 660 },
  { x: 26, y: 660 },
  { x: 26, y: 940 },
  { x: 318, y: 940 },
  { x: 610, y: 940 },
  { x: 902, y: 940 },
  { x: 902, y: 660 },
  { x: 902, y: 400 },
  { x: 902, y: 96 },
]
const FIXOS: Partial<Record<IdCartao, { x: number; y: number }>> = { gatilho: { x: 26, y: 96 }, publica: { x: 26, y: 400 }, abertura: { x: 318, y: 96 } }

export function posicaoPadrao(r: RegraIg, id: IdCartao): { x: number; y: number } {
  const f = FIXOS[id]
  if (f) return f
  const i = cadeia(r).indexOf(id)
  return LUGARES[i] ?? { x: 26 + (i % 4) * 292, y: 1220 + Math.floor(i / 4) * 280 }
}

export const posicaoDe = (r: RegraIg, p: Posicoes, id: IdCartao): { x: number; y: number } => p[id] ?? posicaoPadrao(r, id)

export type TipoFio = 'normal' | 'ouro' | 'sim' | 'nao' | 'tracejado'
export interface Fio {
  de: IdCartao
  para: IdCartao | 'pede-seguir'
  tipo: TipoFio
}

export function fios(r: RegraIg, sel: IdCartao | null): Fio[] {
  const out: Fio[] = []
  if (r.respostaPublica.length) out.push({ de: 'gatilho', para: 'publica', tipo: 'tracejado' })
  out.push({ de: 'gatilho', para: 'abertura', tipo: sel === 'gatilho' || sel === 'abertura' ? 'ouro' : 'normal' })
  const c = cadeia(r)
  let ant: IdCartao = 'abertura'
  for (const id of c) {
    out.push({ de: ant, para: id, tipo: ant === 'seguir' ? 'sim' : sel === ant || sel === id ? 'ouro' : 'normal' })
    ant = id
  }
  if (r.seguirObrigatorio) out.push({ de: 'seguir', para: 'pede-seguir', tipo: 'nao' })
  return out
}

type Caixa = { x: number; y: number; w: number; h: number }

/** Caminho em curva entre duas caixas, a sair pelo lado que faz sentido. */
export function caminho(a: Caixa, b: Caixa): string {
  const acx = a.x + a.w / 2
  const bcx = b.x + b.w / 2
  if (b.x >= a.x + a.w - 10) {
    const sx = a.x + a.w
    const sy = a.y + Math.min(a.h / 2, 80)
    const tx = b.x
    const ty = b.y + Math.min(b.h / 2, 80)
    const m = (sx + tx) / 2
    return `M${sx} ${sy} C ${m} ${sy}, ${m} ${ty}, ${tx} ${ty}`
  }
  if (b.x + b.w <= a.x + 10 && Math.abs(b.y - a.y) < 120) {
    const sx = a.x
    const sy = a.y + Math.min(a.h / 2, 80)
    const tx = b.x + b.w
    const ty = b.y + Math.min(b.h / 2, 80)
    const m = (sx + tx) / 2
    return `M${sx} ${sy} C ${m} ${sy}, ${m} ${ty}, ${tx} ${ty}`
  }
  const sy = b.y >= a.y ? a.y + a.h : a.y
  const ty = b.y >= a.y ? b.y : b.y + b.h
  const m = (sy + ty) / 2
  return `M${acx} ${sy} C ${acx} ${m}, ${bcx} ${m}, ${bcx} ${ty}`
}
