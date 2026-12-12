import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { Instinto } from '../../../shared/cerebro'
import { buildHumanBrain, samplerFrom } from './humano'

/**
 * Cérebro 3D do ecrã IAs > Cérebro (12/12/2026), na forma "Holograma" da Elite: córtex procedural com brilho
 * nas bordas e nos sulcos, um neurónio por instinto (maior quanto mais confiança) e faíscas a correr
 * quando o Cérebro está a pensar. Sem WebGL mostra só o fundo.
 */

const CVS = `
attribute float aCav;
varying vec3 vN; varying vec3 vV; varying float vCav;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal); vV = -mv.xyz; vCav = aCav;
  gl_Position = projectionMatrix * mv;
}`
const CFS = `
uniform float uA; uniform vec3 uRim;
varying vec3 vN; varying vec3 vV; varying float vCav;
void main() {
  vec3 N = normalize(vN), V = normalize(vV);
  if (!gl_FrontFacing) N = -N;
  float fr = pow(1.0 - max(dot(N, V), 0.0), 2.2);
  float cav = smoothstep(0.25, 0.95, vCav);
  float g = fr * 0.85 + cav * 0.6 * (0.35 + 0.65 * fr) + 0.04;
  gl_FragColor = vec4(uRim * g * 1.25, g * uA);
}`
const NVS = `
attribute float aSize; attribute float aSeed;
uniform float uT; uniform float uPix; uniform float uBusy;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float tw = 0.65 + 0.35 * sin(uT * (1.4 + uBusy * 3.0) + aSeed * 6.28);
  vA = tw;
  gl_PointSize = aSize * uPix * (1.0 + uBusy * 0.35 * tw) / -mv.z;
  gl_Position = projectionMatrix * mv;
}`
const NFS = `
uniform vec3 uCol; varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(uCol * (0.6 + a), a * vA);
}`

function mulberry32(a: number): () => number {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Neurónios: os instintos primeiro (tamanho pela confiança) e uma rede de fundo para o cérebro nunca estar vazio. */
export function tamanhosNeuronios(instintos: Pick<Instinto, 'confianca'>[], fundo = 160): number[] {
  return [...instintos.slice(0, 200).map((i) => 2.2 + Math.max(0, Math.min(1, i.confianca)) * 3.2), ...Array.from({ length: fundo }, () => 0.9)]
}

export function Cerebro3D({ instintos, aPensar }: { instintos: Instinto[]; aPensar: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const busy = useRef(aPensar)
  busy.current = aPensar
  const chave = instintos.map((i) => `${i.id}:${i.confianca}`).join('|')

  useEffect(() => {
    const host = ref.current
    if (!host) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.setClearColor(0x000000, 0)
    host.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 60)
    camera.position.set(0, 0.15, 4.6)
    const group = new THREE.Group()
    scene.add(group)
    const rnd = mulberry32(20261212)
    const laranja = new THREE.Color(0xff7a1a)

    const brain = buildHumanBrain(150)
    const mat = new THREE.ShaderMaterial({
      vertexShader: CVS,
      fragmentShader: CFS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uA: { value: 0.9 }, uRim: { value: laranja } },
    })
    for (const g of [brain.left, brain.right, brain.cerebellum, brain.stem]) group.add(new THREE.Mesh(g, mat))

    const ponto = samplerFrom(brain, rnd)
    const zonas = ['frontal', 'parietal', 'temporal', 'occipital', 'any']
    const tam = tamanhosNeuronios(instintos)
    const pos = new Float32Array(tam.length * 3)
    const size = new Float32Array(tam)
    const seed = new Float32Array(tam.length)
    tam.forEach((_, i) => {
      const p = ponto(zonas[i % zonas.length])
      pos.set([p.x, p.y, p.z], i * 3)
      seed[i] = rnd()
    })
    const ng = new THREE.BufferGeometry()
    ng.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    ng.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    ng.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
    const nmat = new THREE.ShaderMaterial({
      vertexShader: NVS,
      fragmentShader: NFS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 }, uPix: { value: renderer.getPixelRatio() * 9 }, uBusy: { value: 0 }, uCol: { value: new THREE.Color(0xffc38a) } },
    })
    group.add(new THREE.Points(ng, nmat))

    // sinapses: cada instinto liga ao vizinho mais perto; faíscas correm por elas quando está a pensar
    const n = tam.length
    const seg: number[] = []
    for (let i = 0; i < n; i++) {
      let best = -1
      let bd = 1e9
      for (let k = 0; k < 30; k++) {
        const j = (rnd() * n) | 0
        if (j === i) continue
        const dx = pos[i * 3]! - pos[j * 3]!, dy = pos[i * 3 + 1]! - pos[j * 3 + 1]!, dz = pos[i * 3 + 2]! - pos[j * 3 + 2]!
        const d = dx * dx + dy * dy + dz * dz
        if (d < bd) {
          bd = d
          best = j
        }
      }
      if (best >= 0 && bd < 0.12) seg.push(i, best)
    }
    const lp = new Float32Array(seg.length * 3)
    seg.forEach((idx, k) => lp.set([pos[idx * 3]!, pos[idx * 3 + 1]!, pos[idx * 3 + 2]!], k * 3))
    const lg = new THREE.BufferGeometry()
    lg.setAttribute('position', new THREE.BufferAttribute(lp, 3))
    const lmat = new THREE.LineBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending })
    group.add(new THREE.LineSegments(lg, lmat))
    const NP = 60
    const pp = new Float32Array(NP * 3)
    const pg = new THREE.BufferGeometry()
    pg.setAttribute('position', new THREE.BufferAttribute(pp, 3))
    const pmat = new THREE.PointsMaterial({ color: 0xffe0b8, size: 0.045, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
    group.add(new THREE.Points(pg, pmat))
    const est = Array.from({ length: NP }, () => ({ s: (rnd() * Math.max(1, seg.length / 2)) | 0, t: rnd(), v: 0.4 + rnd() * 0.8 }))

    const resize = (): void => {
      const w = host.clientWidth || 300
      const h = host.clientHeight || 260
      renderer.setSize(w, h, false)
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(host)

    let raf = 0
    let sway = 0
    let b = 0
    const t0 = performance.now()
    const tick = (): void => {
      raf = requestAnimationFrame(tick)
      if (document.hidden) return
      const t = (performance.now() - t0) / 1000
      b += ((busy.current ? 1 : 0) - b) * 0.05
      sway += 0.004 + b * 0.01
      group.rotation.set(-0.1, -1.15 + Math.sin(sway) * 0.75, 0)
      nmat.uniforms['uT']!.value = t
      nmat.uniforms['uBusy']!.value = b
      mat.uniforms['uA']!.value = 0.75 + b * 0.35
      lmat.opacity = 0.1 + b * 0.25
      pmat.opacity = b * 0.95
      if (seg.length && b > 0.02) {
        est.forEach((p, i) => {
          p.t += 0.012 * p.v * (0.5 + b)
          if (p.t > 1) {
            p.t = 0
            p.s = (Math.random() * (seg.length / 2)) | 0
          }
          const a = seg[p.s * 2]!, c = seg[p.s * 2 + 1]!
          for (let k = 0; k < 3; k++) pp[i * 3 + k] = pos[a * 3 + k]! + (pos[c * 3 + k]! - pos[a * 3 + k]!) * p.t
        })
        pg.attributes['position']!.needsUpdate = true
      }
      renderer.render(scene, camera)
    }
    tick()

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose()
        const mm = m.material as THREE.Material | THREE.Material[] | undefined
        if (Array.isArray(mm)) mm.forEach((x) => x.dispose())
        else mm?.dispose()
      })
      renderer.dispose()
      renderer.domElement.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])

  return <div ref={ref} className="cb-3d" role="img" aria-label={`Cérebro com ${instintos.length} memórias${aPensar ? ', a pensar' : ''}`} />
}
