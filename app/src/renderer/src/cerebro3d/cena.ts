import * as THREE from 'three'
import type { NeuronioMapa } from '../../../shared/cerebro'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { criarConstelacao } from './constelacao'
import { buildHumanBrain, samplerFrom } from './humano'
import { paletaDe, type Paleta } from './paleta'

/**
 * Cena three.js do cérebro 3D, portada da Elite (Apollo Super IA/brain/cerebro-view.js, 11/12/2026).
 * Córtex humano procedural desenhado de 3 formas (tecido real, holograma, só neurónios); cada skill, agente,
 * MCP, regra ou instinto é um neurónio no lobo do seu tema; sinapses ligam vizinhos do mesmo lobo e
 * impulsos de luz correm por elas (mais depressa quando o Cérebro está a pensar).
 */

export type Forma = 'constelacao' | 'humano' | 'holo' | 'neuro'
export const FORMAS: [Forma, string][] = [['constelacao', 'Constelação'], ['humano', 'Humano'], ['holo', 'Holograma'], ['neuro', 'Neurónios']]

/** Zona de cada lobo e cor no laranja Elite; a cor que se vê vem da paleta da página (paleta.ts). */
export const LOBOS: Record<string, { cor: string; zona: string }> = {
  negocio: { cor: '#ff7a1a', zona: 'frontal' },
  mente: { cor: '#ffd9b8', zona: 'frontal' },
  codigo: { cor: '#ffb347', zona: 'parietal' },
  video: { cor: '#ff4f5e', zona: 'temporal' },
  design: { cor: '#ffd24a', zona: 'occipital' },
  ferramentas: { cor: '#fff4e6', zona: 'cerebelo' },
  projetos: { cor: '#ff9a3c', zona: 'cerebelo' },
  licoes: { cor: '#ff6a9a', zona: 'tronco' },
  outros: { cor: '#a08a7a', zona: 'any' },
}
export const TIPO_NOME: Record<string, string> = { skill: 'Skill', agente: 'Agente', mcp: 'Servidor MCP', regra: 'Regra aprendida', licao: 'Lição', projeto: 'Projeto', instinto: 'Memória do Cérebro' }
const TIPO_TAM: Record<string, number> = { skill: 1, agente: 2.1, mcp: 2.4, regra: 1.3, licao: 1.8, projeto: 2.4, instinto: 2.8 }

const VS = `
attribute float aSize; attribute float aDelay; attribute vec3 aColor; attribute float aHl;
uniform float uT; uniform float uDim; uniform float uPix; uniform float uBoost;
varying vec3 vColor; varying float vA;
void main() {
  float e = clamp((uT - aDelay) / 1.8, 0.0, 1.0); e = 1.0 - pow(1.0 - e, 3.0);
  float ang = (1.0 - e) * 7.0;
  vec3 p = position * e;
  p.xz = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p.xz;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float boost = mix(1.0, uBoost, aHl);
  gl_PointSize = aSize * boost * uPix * (6.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
  vColor = aColor; vA = e * mix(uDim, 1.0, aHl);
}`
const FS = `
varying vec3 vColor; varying float vA;
void main() {
  vec2 c = gl_PointCoord - 0.5; float d = length(c);
  float core = smoothstep(0.5, 0.0, d); float glow = pow(core, 2.4);
  gl_FragColor = vec4(vColor * (0.55 + glow * 1.4), (core * 0.55 + glow) * vA);
}`
const CVS = `
attribute float aCav; uniform float uT;
varying vec3 vN; varying vec3 vV; varying float vCav;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal); vV = -mv.xyz; vCav = aCav;
  gl_Position = projectionMatrix * mv;
}`
const CFS = `
uniform int uMode; uniform float uA; uniform vec3 uBase; uniform vec3 uDeep; uniform vec3 uRim;
varying vec3 vN; varying vec3 vV; varying float vCav;
void main() {
  vec3 N = normalize(vN), V = normalize(vV);
  if (!gl_FrontFacing) N = -N;
  float fr = pow(1.0 - max(dot(N, V), 0.0), 2.2);
  float cav = smoothstep(0.25, 0.95, vCav);
  if (uMode == 0) {
    vec3 L1 = normalize(vec3(0.55, 0.75, 0.6)), L2 = normalize(vec3(-0.7, 0.1, -0.4));
    float d1 = max(dot(N, L1), 0.0), d2 = max(dot(N, L2), 0.0);
    float sp = pow(max(dot(N, normalize(L1 + V)), 0.0), 28.0) * (1.0 - cav) * 0.35;
    vec3 tis = mix(uBase, uDeep, cav * 0.85);
    vec3 col = tis * (0.16 + 0.84 * d1) + uRim * d2 * 0.22 + uRim * fr * 0.5 + vec3(1.0, 0.9, 0.8) * sp;
    gl_FragColor = vec4(col, uA);
  } else if (uMode == 2) {
    // constelação: casca quase preta que tapa os pontos de trás; só a crista dos giros brilha um pouco
    vec3 L = normalize(vec3(-0.35, 0.75, 0.55));
    float crista = (1.0 - cav) * (0.25 + 0.75 * max(dot(N, L), 0.0));
    gl_FragColor = vec4(vec3(1.0, 0.42, 0.1) * (crista * 0.018 + fr * 0.014), 1.0);
  } else {
    float g = fr * 0.85 + cav * 0.6 * (0.35 + 0.65 * fr) + 0.04;
    gl_FragColor = vec4(uRim * g * 1.25, g * uA);
  }
}`

export function mulberry32(a: number): () => number {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface CenaCerebro {
  setForma(f: Forma): void
  /** Acende só estes neurónios (null apaga o destaque). */
  destacar(fn: ((it: NeuronioMapa, i: number) => boolean) | null): void
  setPensar(v: boolean): void
  /** Cor de destaque da página ("r, g, b" ou #hex): o cérebro inteiro passa para essa família de cor. */
  setCor(cor: string): void
  destruir(): void
}

export interface OpcoesCena {
  forma: Forma
  aoEscolher: (i: number) => void
  /** Neurónio debaixo do rato (-1 = nenhum). */
  aoPairar?: (i: number) => void
  /** Elemento posicionado pela cena em cima do neurónio debaixo do rato (variáveis --x/--y em px). */
  marcador?: HTMLElement | null
  /** Cor de destaque da página no arranque. */
  cor?: string
}

export function criarCena(canvas: HTMLCanvasElement, itens: NeuronioMapa[], opcoes: OpcoesCena): CenaCerebro | null {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  } catch {
    return null
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.setClearColor(0x000000, 1) // fundo preto opaco: o bloom precisa dele
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 60)
  const group = new THREE.Group()
  scene.add(group)
  const rnd = mulberry32(20261108)
  let paleta: Paleta = paletaDe(opcoes.cor ?? '#ff7a1a')

  // córtex: a mesma malha em tecido real (uMode 0) ou holograma (uMode 1)
  const brain = buildHumanBrain()
  const pointAt = samplerFrom(brain, rnd)
  const cmat = new THREE.ShaderMaterial({
    vertexShader: CVS,
    fragmentShader: CFS,
    transparent: true,
    uniforms: { uT: { value: 0 }, uMode: { value: 0 }, uA: { value: 0 }, uBase: { value: new THREE.Color(0xe2a596) }, uDeep: { value: new THREE.Color(0x6e2a22) }, uRim: { value: new THREE.Color(paleta.brilho) } },
  })
  const cortex = new THREE.Group()
  const partes = [brain.left, brain.right, brain.cerebellum, brain.stem]
  for (const g of partes) cortex.add(new THREE.Mesh(g, cmat))
  group.add(cortex)

  // casca de pontos ténues (forma "Neurónios")
  const SH = 16000
  const sp = new Float32Array(SH * 3)
  for (let i = 0; i < SH; i++) {
    const a = partes[i % 5 === 0 ? 2 : i & 1]!.getAttribute('position')
    const k = (rnd() * a.count) | 0
    sp.set([a.getX(k), a.getY(k), a.getZ(k)], i * 3)
  }
  const sg = new THREE.BufferGeometry()
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3))
  const shell = new THREE.Points(sg, new THREE.PointsMaterial({ color: new THREE.Color(paleta.brilho), size: 0.008, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
  group.add(shell)

  const constelacao = criarConstelacao(brain, rnd, paleta)
  constelacao.pixelRatio(renderer.getPixelRatio())
  group.add(constelacao.grupo)

  // neurónios
  const n = itens.length
  const P: THREE.Vector3[] = []
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), delay = new Float32Array(n), hla = new Float32Array(n)
  const c = new THREE.Color()
  itens.forEach((it, i) => {
    const p = pointAt((LOBOS[it.l] ?? LOBOS['outros']!).zona)
    P.push(p)
    pos.set([p.x, p.y, p.z], i * 3)
    size[i] = (TIPO_TAM[it.t] ?? 1) * (0.8 + rnd() * 0.5)
    delay[i] = 0.25 + p.length() * 0.9 + rnd() * 0.5 // o centro acende primeiro
  })
  const pintarNeuronios = (): void => {
    itens.forEach((it, i) => {
      c.set(paleta.lobos[it.l] ?? paleta.lobos['outros']!)
      col.set([c.r, c.g, c.b], i * 3)
    })
  }
  pintarNeuronios()
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  g.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1))
  g.setAttribute('aHl', new THREE.BufferAttribute(hla, 1))
  const nmat = new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uDim: { value: 1 }, uBoost: { value: 2.2 }, uPix: { value: renderer.getPixelRatio() * 3.2 } },
  })
  const neurons = new THREE.Points(g, nmat)
  neurons.renderOrder = 2
  group.add(neurons)

  // sinapses: cada neurónio liga ao vizinho mais perto do mesmo lobo (amostra, para ser rápido)
  const seg: number[] = []
  const porLobo: Record<string, number[]> = {}
  itens.forEach((it, i) => (porLobo[it.l] ??= []).push(i))
  for (const ids of Object.values(porLobo)) {
    for (const i of ids) {
      let best = -1
      let bd = 1e9
      for (let k = 0; k < 40; k++) {
        const j = ids[(rnd() * ids.length) | 0]!
        if (j === i) continue
        const d = P[i]!.distanceToSquared(P[j]!)
        if (d < bd) {
          bd = d
          best = j
        }
      }
      if (best >= 0 && bd < 0.09) seg.push(i, best)
    }
  }
  const lp = new Float32Array(seg.length * 3)
  seg.forEach((idx, k) => lp.set([P[idx]!.x, P[idx]!.y, P[idx]!.z], k * 3))
  const lg = new THREE.BufferGeometry()
  lg.setAttribute('position', new THREE.BufferAttribute(lp, 3))
  const lmat = new THREE.LineBasicMaterial({ color: new THREE.Color(paleta.meio), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
  const synapses = new THREE.LineSegments(lg, lmat)
  group.add(synapses)

  // impulsos de luz pelas sinapses
  const NP = 90
  const pp = new Float32Array(NP * 3)
  const pg = new THREE.BufferGeometry()
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3))
  const pmat = new THREE.PointsMaterial({ color: new THREE.Color(paleta.impulso), size: 0.03, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
  const pulses = new THREE.Points(pg, pmat)
  pulses.renderOrder = 3
  group.add(pulses)
  const st = Array.from({ length: NP }, () => ({ s: (rnd() * Math.max(1, seg.length / 2)) | 0, t: rnd(), v: 0.4 + rnd() * 0.8 }))

  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.3, 0.4)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())

  let forma: Forma = opcoes.forma
  let distAlvo = 6.2
  let amp = 0.75
  let dimBase = 1
  let destaque = false
  let pensar = 0
  let alvoPensar = 0
  const setForma = (f: Forma): void => {
    forma = f
    const real = f === 'humano'
    const constel = f === 'constelacao'
    constelacao.grupo.visible = constel
    cortex.visible = f !== 'neuro'
    // na constelação a casca fica um pouco atrás em profundidade, para não cortar os pontos da superfície
    cmat.polygonOffset = constel
    // a casca tem de ser desenhada antes dos pontos (são todos transparentes e a ordem não é garantida)
    for (const m of cortex.children) m.renderOrder = constel ? -1 : 0
    cmat.polygonOffsetFactor = constel ? 2 : 0
    cmat.polygonOffsetUnits = constel ? 40 : 0
    cmat.uniforms['uMode']!.value = real ? 0 : constel ? 2 : 1
    cmat.blending = real || constel ? THREE.NormalBlending : THREE.AdditiveBlending
    cmat.depthWrite = real || constel
    cmat.side = real ? THREE.FrontSide : THREE.DoubleSide
    cmat.needsUpdate = true
    shell.visible = f === 'neuro'
    synapses.visible = !real && !constel // na constelação a teia da superfície já faz esse papel
    // no tecido real os neurónios brilham através dele, ténues; a procura acende os certos
    nmat.depthTest = !real // na constelação a casca tapa os neurónios de trás
    pmat.depthTest = !real
    nmat.needsUpdate = true
    pmat.needsUpdate = true
    nmat.uniforms['uBoost']!.value = real ? 3.4 : 2.2
    nmat.uniforms['uPix']!.value = renderer.getPixelRatio() * (constel ? 1.9 : 3.2)
    dimBase = real ? 0.07 : constel ? 0.75 : 1
    bloom.strength = constel ? 0.75 : f === 'humano' ? 0.2 : 0.55
    distAlvo = constel ? 3.6 : 6.2
    amp = constel ? 0.32 : 0.75
    if (!destaque) nmat.uniforms['uDim']!.value = dimBase
  }
  setForma(forma)

  const destacar = (fn: ((it: NeuronioMapa, i: number) => boolean) | null): void => {
    const a = g.getAttribute('aHl') as THREE.BufferAttribute
    let algum = false
    for (let i = 0; i < n; i++) {
      const v = fn ? (fn(itens[i]!, i) ? 1 : 0) : 0
      a.array[i] = v
      algum ||= v > 0
    }
    a.needsUpdate = true
    destaque = algum
    nmat.uniforms['uDim']!.value = algum ? 0.12 : dimBase
  }

  // interação: arrastar roda, roda do rato aproxima, clique escolhe um neurónio
  // constelação: vista de lado, como o mock E; as outras formas mantêm os 3/4 da Elite
  let rotY = -1.15, sway = 0, rotX = -0.12, dist = distAlvo, autoSpin = true
  let drag: { x: number; y: number; moved: boolean } | null = null
  const ray = new THREE.Raycaster()
  ray.params.Points = { threshold: 0.025 }
  const down = (e: PointerEvent): void => {
    drag = { x: e.clientX, y: e.clientY, moved: false }
    canvas.setPointerCapture(e.pointerId)
  }
  let pairado = -1
  let ultimoPairar = 0
  const projetado = new THREE.Vector3()
  const pairar = (e: PointerEvent): void => {
    const agora = performance.now()
    if (agora - ultimoPairar < 60) return
    ultimoPairar = agora
    const r = canvas.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera)
    const hit = ray.intersectObject(neurons)[0]
    const i = hit?.index ?? -1
    if (i !== pairado) {
      pairado = i
      opcoes.aoPairar?.(i)
    }
  }
  const sair = (): void => {
    if (pairado !== -1) {
      pairado = -1
      opcoes.aoPairar?.(-1)
    }
  }
  const move = (e: PointerEvent): void => {
    if (!drag) {
      pairar(e)
      return
    }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 3) {
      drag.moved = true
      rotY += Math.sin(sway) * amp
      sway = 0
    }
    rotY += dx * 0.005
    rotX = Math.max(-1.2, Math.min(1.2, rotX + dy * 0.004))
    drag.x = e.clientX
    drag.y = e.clientY
  }
  const up = (e: PointerEvent): void => {
    const was = drag
    drag = null
    if (was?.moved) {
      autoSpin = false
      return
    }
    const r = canvas.getBoundingClientRect()
    const m = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(m, camera)
    const hit = ray.intersectObject(neurons)[0]
    if (hit?.index !== undefined) opcoes.aoEscolher(hit.index)
  }
  const wheel = (e: WheelEvent): void => {
    dist = distAlvo = Math.max(1.8, Math.min(11, dist + e.deltaY * 0.002))
  }
  const dbl = (): void => {
    autoSpin = true
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('wheel', wheel, { passive: true })
  canvas.addEventListener('dblclick', dbl)
  canvas.addEventListener('pointerleave', sair)

  const resize = (): void => {
    const w = canvas.clientWidth || 800, h = canvas.clientHeight || 600
    renderer.setSize(w, h, false)
    composer.setSize(w, h)
    camera.aspect = w / h
    // a coluna da esquerda tem os lobos e a procura: o cérebro fica centrado no espaço livre à direita
    if (w > 500) camera.setViewOffset(w, h, -Math.min(forma === 'constelacao' ? 150 : 110, w * 0.1), 0, w, h)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)

  let raf = 0
  const t0 = performance.now()
  const frame = (now: number): void => {
    raf = requestAnimationFrame(frame)
    if (document.hidden) return
    const t = (now - t0) / 1000
    pensar += (alvoPensar - pensar) * 0.04
    nmat.uniforms['uT']!.value = t
    const fadeIn = Math.min(1, Math.max(0, (t - 0.2) / 2))
    ;(shell.material as THREE.PointsMaterial).opacity = 0.32 * fadeIn
    cmat.uniforms['uA']!.value = (forma === 'humano' ? 1 : 0.5 + pensar * 0.25) * fadeIn
    lmat.opacity = (0.16 + pensar * 0.2) * Math.min(1, Math.max(0, (t - 2.2) / 1.5))
    pmat.opacity = 0.9 * Math.min(1, Math.max(0, (t - 3) / 1))
    if (!destaque) nmat.uniforms['uDim']!.value = dimBase + (Math.max(dimBase, 0.45) - dimBase) * pensar
    // baloiça à volta da vista de lado (a mais reconhecível) em vez de dar a volta toda
    if (autoSpin && !drag) sway += 0.005 + pensar * 0.006
    group.rotation.set(rotX, rotY + Math.sin(sway) * amp, 0)
    dist += (distAlvo - dist) * 0.06
    camera.position.set(0, 0.05, dist + (1 - Math.min(1, t / 3)) * 1.5) // aproxima-se ao abrir
    camera.lookAt(0, -0.1, 0)
    if (seg.length) {
      const a = pg.getAttribute('position') as THREE.BufferAttribute
      st.forEach((q, k) => {
        q.t += 0.012 * q.v * (1 + pensar * 3)
        if (q.t > 1) {
          q.t = 0
          q.s = (Math.random() * (seg.length / 2)) | 0
        }
        const A = P[seg[q.s * 2]!]!, B = P[seg[q.s * 2 + 1]!]!
        a.setXYZ(k, A.x + (B.x - A.x) * q.t, A.y + (B.y - A.y) * q.t, A.z + (B.z - A.z) * q.t)
      })
      a.needsUpdate = true
    }
    constelacao.atualizar(t, pensar, fadeIn)
    const m = opcoes.marcador
    if (m) {
      if (pairado >= 0) {
        // o marcador segue o neurónio enquanto o cérebro roda
        projetado.copy(P[pairado]!).applyMatrix4(group.matrixWorld).project(camera)
        m.style.setProperty('--x', `${((projetado.x + 1) / 2) * canvas.clientWidth}px`)
        m.style.setProperty('--y', `${((1 - projetado.y) / 2) * canvas.clientHeight}px`)
        m.hidden = false
      } else m.hidden = true
    }
    composer.render()
  }
  raf = requestAnimationFrame(frame)

  return {
    setForma,
    destacar,
    setPensar: (v) => {
      alvoPensar = v ? 1 : 0
    },
    setCor: (cor) => {
      paleta = paletaDe(cor)
      pintarNeuronios()
      ;(g.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true
      constelacao.pintar(paleta)
      cmat.uniforms['uRim']!.value.set(paleta.brilho)
      ;(shell.material as THREE.PointsMaterial).color.set(paleta.brilho)
      lmat.color.set(paleta.meio)
      pmat.color.set(paleta.impulso)
    },
    destruir: () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('wheel', wheel)
      canvas.removeEventListener('dblclick', dbl)
      canvas.removeEventListener('pointerleave', sair)
      composer.dispose()
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose()
        const mm = m.material as THREE.Material | THREE.Material[] | undefined
        if (Array.isArray(mm)) mm.forEach((x) => x.dispose())
        else mm?.dispose()
      })
      renderer.dispose()
    },
  }
}

/** Procura por palavras no nome (vale 3) e na descrição (vale 1); devolve índices por relevância. */
export function procurar(itens: Pick<NeuronioMapa, 'n' | 'd'>[], q: string): number[] {
  const palavras = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1)
  if (!palavras.length) return []
  const r: [number, number][] = []
  itens.forEach((it, i) => {
    const n = it.n.toLowerCase(), d = it.d.toLowerCase()
    const s = palavras.reduce((a, w) => a + 3 * Number(n.includes(w)) + Number(d.includes(w)), 0)
    if (s) r.push([s, i])
  })
  return r.sort((a, b) => b[0] - a[0]).map((x) => x[1])
}
