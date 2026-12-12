import * as THREE from 'three'

/**
 * Paleta do cérebro 3D tirada da cor de destaque da página (12/12/2026, pedido do Gui: "de acordo com a
 * cor da página, o cérebro muda de cor também"). Uma só cor dá todas as outras: frente mais escura e
 * saturada, trás mais clara, cerebelo quase branco tingido, e os lobos em variações de tom e claridade
 * à volta do destaque, para se distinguirem sem saírem da família de cor.
 * Este ficheiro é copiado para a Elite (brain/paleta.js, gerado com esbuild): mudar aqui.
 */

export interface Paleta {
  frente: string
  meio: string
  tras: string
  cerebelo: string
  tronco: string
  /** Casca, teia e poeira. */
  brilho: string
  impulso: string
  lobos: Record<string, string>
}

/** Lobos: [desvio de tom, desvio de claridade, saturação mínima]. "outros" fica quase cinzento. */
const LOBO_DESVIO: Record<string, [number, number, number]> = {
  negocio: [0, 0, 0.75],
  mente: [0.02, 0.27, 0.6],
  codigo: [0.05, 0.08, 0.75],
  video: [-0.06, -0.03, 0.8],
  design: [0.1, 0.1, 0.75],
  ferramentas: [0.01, 0.36, 0.5],
  projetos: [0.03, 0.02, 0.8],
  licoes: [-0.11, 0.06, 0.7],
  outros: [0, -0.02, 0],
}

/** Aceita "#rrggbb", "r, g, b" (o --accent-rgb da Ecosystem) ou "rgb(r, g, b)". Cor inválida dá o laranja Elite. */
export function lerCor(cor: string): THREE.Color {
  const t = (cor || '').trim()
  const m = /^(?:rgba?\()?\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/.exec(t)
  if (m) return new THREE.Color(Math.min(255, +m[1]!) / 255, Math.min(255, +m[2]!) / 255, Math.min(255, +m[3]!) / 255)
  if (/^#[0-9a-f]{6}$/i.test(t) || /^#[0-9a-f]{3}$/i.test(t)) return new THREE.Color(t)
  return new THREE.Color('#ff7a1a')
}

const roda = (h: number): number => ((h % 1) + 1) % 1
const limitar = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v))

export function paletaDe(cor: string): Paleta {
  const hsl = { h: 0, s: 0, l: 0 }
  lerCor(cor).getHSL(hsl)
  // cores muito escuras ou cinzentas apagariam o cérebro: claridade e saturação com mínimo
  const h = hsl.h, s = limitar(hsl.s, 0.72, 1), l = limitar(hsl.l, 0.5, 0.62)
  const hex = (hh: number, ss: number, ll: number): string => '#' + new THREE.Color().setHSL(roda(hh), limitar(ss, 0, 1), limitar(ll, 0.08, 0.95)).getHexString()
  const lobos: Record<string, string> = {}
  for (const [k, [dh, dl, smin]] of Object.entries(LOBO_DESVIO)) lobos[k] = k === 'outros' ? hex(h, 0.12, 0.55) : hex(h + dh, Math.max(s, smin), l + dl)
  return {
    frente: hex(h - 0.035, Math.min(1, s + 0.15), l - 0.07),
    meio: hex(h, s, l),
    tras: hex(h + 0.04, s * 0.95, l + 0.13),
    cerebelo: hex(h + 0.02, 0.4, 0.88),
    tronco: hex(h + 0.02, 0.55, 0.78),
    brilho: hex(h, s, l + 0.05),
    impulso: hex(h + 0.02, 0.6, 0.9),
    lobos,
  }
}
