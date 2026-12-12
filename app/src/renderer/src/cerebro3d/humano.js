// Copiado da Elite (Apollo Super IA/brain/cerebro-humano.js, 11/12/2026). Só geometria.
// Cérebro humano procedural (Elite, 11/12/2026): dois hemisférios com fenda inter-hemisférica, giros e sulcos
// (ruído 3D "ridged" com distorção de domínio = pregas em forma de minhoca), cisura de Sylvius, lobos temporais,
// cerebelo com folhas e tronco cerebral. Só geometria: cerebro-view.js escolhe a forma de desenhar (Humano, Holograma, Neurónios).
// Cada malha traz o atributo aCav (0 = topo do giro, 1 = fundo do sulco) para escurecer/acender os sulcos.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ── ruído de Perlin melhorado (Ken Perlin, 2002), determinístico
const P = new Uint8Array(512);
(function () {
    const p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i;
    let s = 1337; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 512; i++) P[i] = p[i & 255];
})();
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + t * (b - a);
function grad(h, x, y, z) { const u = (h & 15) < 8 ? x : y, v = (h & 15) < 4 ? y : ((h & 15) === 12 || (h & 15) === 14) ? x : z; return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); }
export function noise3(x, y, z) {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
    x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
    const u = fade(x), v = fade(y), w = fade(z);
    const A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z, B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
    return lerp(lerp(lerp(grad(P[AA], x, y, z), grad(P[BA], x - 1, y, z), u), lerp(grad(P[AB], x, y - 1, z), grad(P[BB], x - 1, y - 1, z), u), v),
        lerp(lerp(grad(P[AA + 1], x, y, z - 1), grad(P[BA + 1], x - 1, y, z - 1), u), lerp(grad(P[AB + 1], x, y - 1, z - 1), grad(P[BB + 1], x - 1, y - 1, z - 1), u), v), w);
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Giros: |ruído| dá linhas finas (sulcos) onde o ruído passa por zero e cristas largas e redondas (giros) no resto.
// A distorção de domínio torce as linhas para parecerem as pregas meândricas do córtex.
function gyri(x, y, z, seed) {
    const k = 3.6;
    const wx = x + 0.32 * noise3(x * 1.7 + seed, y * 1.7, z * 1.7);
    const wy = y + 0.32 * noise3(x * 1.7, y * 1.7 + seed + 11, z * 1.7);
    const wz = z + 0.32 * noise3(x * 1.7, y * 1.7, z * 1.7 + seed + 23);
    const n1 = Math.abs(noise3(wx * k, wy * k, wz * k));
    const n2 = Math.abs(noise3(wx * k * 2.1 + 5, wy * k * 2.1, wz * k * 2.1));
    const v = sstep(0.0, 0.26, n1) * 0.78 + sstep(0.0, 0.3, n2) * 0.22;   // 0 = fundo do sulco, 1 = topo do giro
    return v;
}

// ── forma de um hemisfério a partir de um ponto da esfera unitária (side = -1 esquerdo, +1 direito)
function hemiPoint(ux, uy, uz, side, out) {
    // x local: lado de fora (lateral) redondo e largo, lado de dentro (medial) quase plano
    let lx = ux >= 0 ? ux * 0.74 : ux * 0.15;
    let y = uy >= 0 ? uy * 0.66 : uy * 0.5;
    let z = uz * 1.12;
    // frente (lobo frontal) mais estreita e baixa; trás (occipital) arredondada
    const front = sstep(0.2, 1, uz), back = sstep(-0.3, -1, uz);
    if (lx > 0) lx *= 1 - 0.18 * front - 0.12 * back;   // só o lado de fora estreita: a face medial fica junto à fenda
    y *= 1 - 0.1 * front;
    // lobo temporal: desce dos lados, a meio-frente
    const lat = sstep(0.25, 0.85, ux);
    const tz = Math.exp(-((uz - 0.12) ** 2) / 0.14);
    y -= 0.2 * lat * tz * sstep(0.2, -0.6, uy);
    // base achatada, mais funda atrás (por cima do cerebelo fica uma "tenda")
    if (y < -0.3) y = -0.3 + (y + 0.3) * 0.55;
    y += 0.1 * back * sstep(0, -0.8, uy);
    // cisura de Sylvius: sulco fundo na face lateral, a separar o temporal do frontal/parietal
    const sylY = -0.08 + 0.22 * (uz - 0.35) * -0.6;
    const sylv = lat * Math.exp(-((y - sylY) ** 2) / 0.0035) * sstep(0.75, 0.05, uz) * sstep(-0.55, -0.1, uz);
    // fissura central (Rolando): sulco do topo para o lado, um pouco atrás do meio
    const cent = Math.exp(-((uz - 0.05 - 0.12 * uy) ** 2) / 0.0025) * sstep(-0.1, 0.5, uy);
    // pregas
    const g = gyri(lx * side, y, z, side > 0 ? 0 : 31);
    const d = 0.05 * (g - 0.55) - 0.06 * sylv - 0.035 * cent;
    // empurra ao longo da normal aproximada (direção radial da elipse)
    const len = Math.hypot(lx / 0.74, y / 0.66, z / 1.12) || 1;
    const nx = (lx / 0.55) / len, ny = (y / 0.44) / len, nz = (z / 1.25) / len, nl = Math.hypot(nx, ny, nz) || 1;
    lx += d * nx / nl; y += d * ny / nl; z += d * nz / nl;
    out.x = side * (0.012 + 0.15 + lx); out.y = y; out.z = z;
    // cavidade: 1 no fundo dos sulcos/fissuras (para a cor e para o holograma)
    return Math.min(1, (1 - g) * 0.85 + sylv + cent * 0.7);
}

function weld(geo) {
    geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
    return mergeVertices(geo, 1e-5);
}

function buildHemisphere(side, seg) {
    const geo = weld(new THREE.SphereGeometry(1, seg, (seg * 0.75) | 0));
    const pos = geo.getAttribute('position'), cav = new Float32Array(pos.count), v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
        const c = hemiPoint(pos.getX(i), pos.getY(i), pos.getZ(i), side, v);
        pos.setXYZ(i, v.x, v.y, v.z); cav[i] = c;
    }
    geo.setAttribute('aCav', new THREE.BufferAttribute(cav, 1));
    geo.computeVertexNormals();
    return geo;
}

// cerebelo: dois lóbulos por baixo do occipital, com folhas horizontais finas
function buildCerebellum(seg) {
    const geo = weld(new THREE.SphereGeometry(1, seg, (seg * 0.6) | 0));
    const pos = geo.getAttribute('position'), cav = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const notch = 1 - 0.28 * Math.exp(-(x * x) / 0.02) * sstep(-0.2, 0.6, -z);   // vale ao meio, atrás
        const folia = Math.sin(y * 34 + 2.2 * noise3(x * 3, y * 3, z * 3)) ;
        const f = 0.5 + 0.5 * folia;
        const r = 1 + 0.025 * (f - 0.5);
        pos.setXYZ(i, x * 0.62 * r * notch, -0.52 + y * 0.27 * r, -0.62 + z * 0.4 * r);
        cav[i] = 1 - f;
    }
    geo.setAttribute('aCav', new THREE.BufferAttribute(cav, 1));
    geo.computeVertexNormals();
    return geo;
}

// tronco cerebral: cilindro afunilado que desce por baixo, entre os temporais
function buildStem() {
    const geo = new THREE.CylinderGeometry(0.1, 0.07, 0.5, 40, 12, true);
    geo.deleteAttribute('uv');
    const pos = geo.getAttribute('position'), cav = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i), bulge = 1 + 0.35 * Math.exp(-((y - 0.12) ** 2) / 0.01);   // ponte (pons)
        pos.setXYZ(i, pos.getX(i) * bulge, -0.55 + y, -0.22 + pos.getZ(i) * bulge * 0.9 + (0.25 - y) * 0.18);
        cav[i] = 0.25;
    }
    geo.setAttribute('aCav', new THREE.BufferAttribute(cav, 1));
    geo.computeVertexNormals();
    return geo;
}

export function buildHumanBrain(seg = 220) {
    return { left: buildHemisphere(-1, seg), right: buildHemisphere(1, seg), cerebellum: buildCerebellum((seg * 0.5) | 0), stem: buildStem() };
}

// pontos para os neurónios: vértices da malha, empurrados um pouco para dentro (ficam por baixo do córtex)
export function samplerFrom(brain, rnd) {
    const hemi = [], cer = [], stem = [];
    for (const g of [brain.left, brain.right]) { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i += 2) hemi.push(p.getX(i), p.getY(i), p.getZ(i)); }
    { const p = brain.cerebellum.getAttribute('position'); for (let i = 0; i < p.count; i++) cer.push(p.getX(i), p.getY(i), p.getZ(i)); }
    { const p = brain.stem.getAttribute('position'); for (let i = 0; i < p.count; i++) stem.push(p.getX(i), p.getY(i), p.getZ(i)); }
    const pick = (arr, ok) => {
        for (let k = 0; k < 300; k++) {
            const i = ((rnd() * (arr.length / 3)) | 0) * 3, x = arr[i], y = arr[i + 1], z = arr[i + 2];
            if (!ok || ok(x, y, z)) return [x, y, z];
        }
        const i = ((rnd() * (arr.length / 3)) | 0) * 3; return [arr[i], arr[i + 1], arr[i + 2]];
    };
    const zones = {
        frontal: (x, y, z) => z > 0.35 && y > -0.3,
        parietal: (x, y, z) => y > 0.25 && z > -0.45 && z < 0.35,
        temporal: (x, y, z) => y < 0.0 && Math.abs(x) > 0.5 && z > -0.45 && z < 0.6,
        occipital: (x, y, z) => z < -0.5 && y > -0.25,
        any: null,
    };
    return function point(zone) {
        let p, inward;
        if (zone === 'cerebelo') { p = pick(cer); inward = 0.86 + rnd() * 0.1; return new THREE.Vector3(p[0] * inward, -0.52 + (p[1] + 0.52) * inward, -0.62 + (p[2] + 0.62) * inward); }
        if (zone === 'tronco') { p = pick(stem); inward = 0.4 + rnd() * 0.5; return new THREE.Vector3(p[0] * inward, p[1], -0.24 + (p[2] + 0.24) * inward); }
        p = pick(hemi, zones[zone] || null);
        inward = 0.83 + rnd() * 0.12;
        const cx = Math.sign(p[0]) * 0.5;   // encolhe para o centro do próprio hemisfério (não atravessa a fenda)
        return new THREE.Vector3(cx + (p[0] - cx) * inward, p[1] * inward, p[2] * inward);
    };
}
