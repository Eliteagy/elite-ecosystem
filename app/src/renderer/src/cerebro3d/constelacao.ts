import * as THREE from 'three'
import type { Paleta } from './paleta'

/**
 * Forma "Constelação" do cérebro 3D (mock E aprovado pelo Gui a 12/12/2026, refs Pinterest 18 e 22):
 * dezenas de milhares de pontos de luz sobre a malha real do córtex, ligados por uma teia fina, do
 * vermelho-laranja à frente ao âmbar atrás e creme no cerebelo, com poeira de luz à volta.
 * Só geometria e materiais: a cena (cena.ts) decide quando se vê e passa o tempo e o "a pensar".
 */

const SUP_VS = `
attribute float aSize; attribute float aSeed; attribute vec3 aColor; attribute vec3 aNormal;
uniform float uT; uniform float uPix; uniform float uPensar;
varying vec3 vColor; varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // pontos virados para trás quase apagados: sem isto a frente e as costas somam-se e o cérebro vira uma mancha
  vec3 nv = normalize(normalMatrix * aNormal);
  float face = dot(nv, normalize(-mv.xyz));
  float frente = smoothstep(-0.1, 0.45, face);
  // luz rasante de cima à esquerda: acende o topo dos giros e apaga os sulcos, como no mock E
  float luz = 0.3 + 1.1 * pow(max(dot(nv, normalize(vec3(-0.2, 0.5, 0.85))), 0.0), 1.6);
  float tw = 0.7 + 0.3 * sin(uT * (0.8 + aSeed * 2.2 + uPensar * 3.0) + aSeed * 40.0);
  vA = tw * (0.25 + 0.75 * frente);
  vColor = aColor * luz;
  gl_PointSize = aSize * uPix * (1.0 + uPensar * 0.25) / -mv.z;
  gl_Position = projectionMatrix * mv;
}`
const SUP_FS = `
uniform float uA;
varying vec3 vColor; varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.05, d);
  gl_FragColor = vec4(vColor * (0.7 + a * 0.6), a * vA * uA);
}`

/** Cores da paleta já convertidas (paleta.ts), para pintar 200 mil pontos sem converter texto a cada um. */
interface CoresPintura { frente: THREE.Color; meio: THREE.Color; tras: THREE.Color; cerebelo: THREE.Color; tronco: THREE.Color }
const PARTE = { hemi: 0, cerebelo: 1, tronco: 2 } as const

/** Cor de um ponto: frente (z+) na cor "frente", meio, trás mais claro; cerebelo e tronco à parte. */
export function corDaPosicao(z: number, y: number, parte: number, k: CoresPintura, out = new THREE.Color()): THREE.Color {
  if (parte === PARTE.cerebelo) return out.copy(k.cerebelo)
  if (parte === PARTE.tronco) return out.copy(k.tronco)
  const s = Math.min(1, Math.max(0, (0.75 - z) / 1.5)) // 0 à frente, 1 atrás
  if (s < 0.5) out.copy(k.frente).lerp(k.meio, s * 2)
  else out.copy(k.meio).lerp(k.tras, (s - 0.5) * 2)
  if (y < -0.15) out.lerp(k.tras, 0.35) // lobo temporal um pouco mais claro
  return out
}

const coresDe = (p: Paleta): CoresPintura => ({ frente: new THREE.Color(p.frente), meio: new THREE.Color(p.meio), tras: new THREE.Color(p.tras), cerebelo: new THREE.Color(p.cerebelo), tronco: new THREE.Color(p.tronco) })

export interface Constelacao {
  grupo: THREE.Group
  atualizar(t: number, pensar: number, alpha: number): void
  pixelRatio(pr: number): void
  /** Volta a pintar pontos, teia e poeira com outra paleta (a cor da página mudou). */
  pintar(p: Paleta): void
}

export function criarConstelacao(partes: { left: THREE.BufferGeometry; right: THREE.BufferGeometry; cerebellum: THREE.BufferGeometry; stem: THREE.BufferGeometry }, rnd: () => number, paleta: Paleta, total = 200000): Constelacao {
  const grupo = new THREE.Group()
  const fontes: [THREE.BufferAttribute, 'hemi' | 'cerebelo' | 'tronco', number][] = [
    [partes.left.getAttribute('position') as THREE.BufferAttribute, 'hemi', 0.41],
    [partes.right.getAttribute('position') as THREE.BufferAttribute, 'hemi', 0.41],
    [partes.cerebellum.getAttribute('position') as THREE.BufferAttribute, 'cerebelo', 0.14],
    [partes.stem.getAttribute('position') as THREE.BufferAttribute, 'tronco', 0.015],
  ]
  const nor = new Float32Array(total * 3), pos = new Float32Array(total * 3), col = new Float32Array(total * 3), size = new Float32Array(total), seed = new Float32Array(total)
  // o que define a cor de cada ponto fica guardado, para repintar quando a cor da página muda
  const zArr = new Float32Array(total), yArr = new Float32Array(total), parteArr = new Uint8Array(total), mulArr = new Float32Array(total)
  let i = 0
  for (const [a, parte, peso] of fontes) {
    const n = Math.round(total * peso)
    const geo = parte === 'hemi' ? (a === fontes[0]![0] ? partes.left : partes.right) : parte === 'cerebelo' ? partes.cerebellum : partes.stem
    const cav = geo.getAttribute('aCav') as THREE.BufferAttribute | undefined
    const normais = geo.getAttribute('normal') as THREE.BufferAttribute | undefined
    const ind = geo.index
    const tris = ind ? ind.count / 3 : Math.floor(a.count / 3)
    const vert = (t: number, k: number): number => (ind ? ind.getX(t * 3 + k) : t * 3 + k)
    const caixa = new THREE.Box3().setFromBufferAttribute(a)
    const centro = caixa.getCenter(new THREE.Vector3())
    const cx = centro.x, cy = centro.y, cz = centro.z
    const cavDe = (v: number): number => (cav && cav.count === a.count ? cav.getX(v) : 0)
    for (let k = 0; k < n && i < total; k++, i++) {
      // ponto ao acaso dentro de um triângulo (não nos vértices): sem isto a grelha da malha aparece em riscas
      let t = (rnd() * tris) | 0
      // os sulcos ficam com menos pontos e mais escuros: é isso que desenha os giros (mock E)
      const cavT = (q: number): number => (cavDe(vert(q, 0)) + cavDe(vert(q, 1)) + cavDe(vert(q, 2))) / 3
      for (let tent = 0; tent < 4 && cavT(t) > 0.4 && rnd() < 0.75; tent++) t = (rnd() * tris) | 0
      let u = rnd(), w = rnd()
      if (u + w > 1) { u = 1 - u; w = 1 - w }
      const v0 = vert(t, 0), v1 = vert(t, 1), v2 = vert(t, 2), r = 1 - u - w
      const mix = (at: THREE.BufferAttribute, f: 'getX' | 'getY' | 'getZ'): number => at[f](v0) * r + at[f](v1) * u + at[f](v2) * w
      const x = mix(a, 'getX'), y = mix(a, 'getY'), z = mix(a, 'getZ')
      // as normais do humano.js não têm todas o mesmo sentido (o hemisfério esquerdo é um espelho):
      // virar cada uma para fora do centro da sua parte
      let nx = normais ? mix(normais, 'getX') : 0, ny = normais ? mix(normais, 'getY') : 0, nz = normais ? mix(normais, 'getZ') : 0
      const nl = Math.hypot(nx, ny, nz) || 1
      nx /= nl; ny /= nl; nz /= nl
      if (nx * (x - cx) + ny * (y - cy) + nz * (z - cz) < 0) { nx = -nx; ny = -ny; nz = -nz }
      nor.set([nx, ny, nz], i * 3)
      // um pouco por fora da casca escura (cena.ts), senão ela tapa metade dos pontos
      const lev = 0.014 + rnd() * 0.01
      pos.set([x + nx * lev, y + ny * lev, z + nz * lev], i * 3)
      zArr[i] = z
      yArr[i] = y
      parteArr[i] = PARTE[parte]
      // topo do giro aceso, fundo do sulco quase apagado (aCav: 0 topo, 1 fundo)
      const cv = cavDe(v0) * r + cavDe(v1) * u + cavDe(v2) * w
      mulArr[i] = 1.7 - Math.min(1, cv * 2.2) * 1.55
      const estrela = rnd() < 0.035
      size[i] = estrela ? 2.2 + rnd() * 1.4 : 0.7 + rnd() * 0.7
      seed[i] = rnd()
    }
  }
  const n = i
  const pintarPontos = (k: CoresPintura): void => {
    const c = new THREE.Color()
    for (let q = 0; q < n; q++) {
      corDaPosicao(zArr[q]!, yArr[q]!, parteArr[q]!, k, c).multiplyScalar(mulArr[q]!)
      col[q * 3] = c.r
      col[q * 3 + 1] = c.g
      col[q * 3 + 2] = c.b
    }
  }
  pintarPontos(coresDe(paleta))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, n * 3), 3))
  g.setAttribute('aColor', new THREE.BufferAttribute(col.subarray(0, n * 3), 3))
  g.setAttribute('aSize', new THREE.BufferAttribute(size.subarray(0, n), 1))
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed.subarray(0, n), 1))
  g.setAttribute('aNormal', new THREE.BufferAttribute(nor.subarray(0, n * 3), 3))
  const mat = new THREE.ShaderMaterial({
    vertexShader: SUP_VS,
    fragmentShader: SUP_FS,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uPix: { value: 6 }, uPensar: { value: 0 }, uA: { value: 0 } },
  })
  grupo.add(new THREE.Points(g, mat))

  // teia: uma amostra dos pontos liga aos 2 vizinhos mais perto (grelha espacial para ser rápido)
  const M = Math.min(n, 9000), cel = 0.07
  const idx: number[] = []
  for (let k = 0; k < M; k++) idx.push((rnd() * n) | 0)
  const grelha = new Map<string, number[]>()
  const chave = (x: number, y: number, z: number): string => `${Math.floor(x / cel)},${Math.floor(y / cel)},${Math.floor(z / cel)}`
  for (const p of idx) {
    const kk = chave(pos[p * 3]!, pos[p * 3 + 1]!, pos[p * 3 + 2]!)
    const l = grelha.get(kk)
    if (l) l.push(p)
    else grelha.set(kk, [p])
  }
  const lp: number[] = [], pares: number[] = []
  for (const p of idx) {
    const x = pos[p * 3]!, y = pos[p * 3 + 1]!, z = pos[p * 3 + 2]!
    const cx = Math.floor(x / cel), cy = Math.floor(y / cel), cz = Math.floor(z / cel)
    const viz: [number, number][] = []
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) {
      for (const q of grelha.get(`${cx + a},${cy + b},${cz + d}`) ?? []) {
        if (q <= p) continue
        const dx = pos[q * 3]! - x, dy = pos[q * 3 + 1]! - y, dz = pos[q * 3 + 2]! - z
        const dd = dx * dx + dy * dy + dz * dz
        if (dd < cel * cel) viz.push([dd, q])
      }
    }
    viz.sort((u, v) => u[0] - v[0])
    for (const [, q] of viz.slice(0, 2)) {
      lp.push(x, y, z, pos[q * 3]!, pos[q * 3 + 1]!, pos[q * 3 + 2]!)
      pares.push(p, q)
    }
  }
  const lg = new THREE.BufferGeometry()
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3))
  const lc = new Float32Array(pares.length * 3)
  const pintarTeia = (): void => {
    pares.forEach((p, k) => lc.set([col[p * 3]!, col[p * 3 + 1]!, col[p * 3 + 2]!], k * 3))
  }
  pintarTeia()
  lg.setAttribute('color', new THREE.BufferAttribute(lc, 3))
  const lmat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
  grupo.add(new THREE.LineSegments(lg, lmat))

  // poeira de luz à volta (ref 18)
  const D = 1400, dp = new Float32Array(D * 3)
  for (let k = 0; k < D; k++) {
    const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u), r = 1.6 + rnd() * 3.5
    dp.set([s * Math.cos(th) * r, u * r * 0.7, s * Math.sin(th) * r], k * 3)
  }
  const dg = new THREE.BufferGeometry()
  dg.setAttribute('position', new THREE.BufferAttribute(dp, 3))
  const dmat = new THREE.PointsMaterial({ color: new THREE.Color(paleta.brilho), size: 0.012, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
  const poeira = new THREE.Points(dg, dmat)
  grupo.add(poeira)

  return {
    grupo,
    pixelRatio: (pr) => {
      mat.uniforms['uPix']!.value = pr * 6
    },
    pintar: (p) => {
      pintarPontos(coresDe(p))
      pintarTeia()
      ;(g.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true
      ;(lg.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true
      dmat.color.set(p.brilho)
    },
    atualizar: (t, pensar, alpha) => {
      mat.uniforms['uT']!.value = t
      mat.uniforms['uPensar']!.value = pensar
      mat.uniforms['uA']!.value = alpha * (1.35 + pensar * 0.2)
      lmat.opacity = alpha * (0.12 + pensar * 0.1)
      dmat.opacity = alpha * 0.45
      poeira.rotation.y = t * 0.01
    },
  }
}
