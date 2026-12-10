import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { TEMPLATES_CARROSSEL, type PedidoCarrossel, type Slide } from '../../shared/conteudo'
import { descricaoCliente, gerarJson, problemasPt, type DepsIA } from './ia'

const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function lerPedidoCarrossel(x: unknown): PedidoCarrossel {
  const o = (x ?? {}) as Record<string, unknown>
  const template = txt(o['template'], 40)
  if (!TEMPLATES_CARROSSEL.some((t) => t.id === template)) throw new Error('Template desconhecido.')
  const tema = txt(o['tema'], 300)
  if (tema.length < 3) throw new Error('Escreve o tema do carrossel.')
  return {
    template,
    tema,
    cliente: txt(o['cliente'], 80) || 'Elite Agency',
    nicho: txt(o['nicho'], 80),
    publico: txt(o['publico'], 400),
    oferta: txt(o['oferta'], 400),
    handle: txt(o['handle'], 40).replace(/[^@\w.]/g, ''),
  }
}

export interface SlideGerado extends Slide {
  /** Pesquisa de imagem em inglês, para o banco de imagens. */
  consulta: string
}

/** Openverse demora 10-20 s numa pesquisa nova e às vezes devolve 502/504: espera mais e tenta outra vez. */
async function pedirOpenverse(url: string, fetcher: typeof fetch): Promise<Response | null> {
  for (let t = 0; t < 2; t++) {
    try {
      const res = await fetcher(url, { headers: { 'User-Agent': 'EliteEcosystem/1.0' }, signal: AbortSignal.timeout(45_000) })
      if (res.ok) return res
      if (res.status < 500 && res.status !== 429) return null
    } catch {
      // timeout ou rede: tenta mais uma vez
    }
  }
  return null
}

export async function escreverCarrossel(p: PedidoCarrossel, d: DepsIA & { marca?: string; exemplos: string[] }): Promise<SlideGerado[]> {
  const t = TEMPLATES_CARROSSEL.find((x) => x.id === p.template)!
  const prompt = `${descricaoCliente(p)}
TEMA: ${p.tema}
TEMPLATE: ${t.nome} (${t.resumo}), ${t.funil === 'topo' ? 'topo de funil: alcance e partilhas' : t.funil === 'meio' ? 'meio de funil: confiança e método' : 'fundo de funil: oferta e decisão'}.
${d.exemplos.length ? `HOOKS QUE JÁ FUNCIONARAM: ${d.exemplos.map((e) => `"${e}"`).join(' · ')}\n` : ''}
Escreve ${t.slides} slides de um carrossel de Instagram (4:5).
- Slide 1 = capa: o hook (título até 9 palavras que faz parar o scroll), "texto" vazio ou subtítulo curto.
- Slides do meio: um ponto por slide. "titulo" até 8 palavras, "texto" até 28 palavras.
- Último slide: CTA concreto (comentar uma palavra, guardar, mandar mensagem).
- "consulta": 2-4 palavras EM INGLÊS para procurar uma fotografia real que ilustre o slide (sem texto, sem logótipos).`
  const { valor } = await gerarJson(d, {
    prompt,
    sistema: 'És o melhor criador de carrosséis de Instagram para negócios em Portugal. Cada slide tem de dar vontade de passar ao seguinte.',
    schema: {
      type: 'object',
      properties: {
        slides: { type: 'array', items: { type: 'object', properties: { titulo: { type: 'string' }, texto: { type: 'string' }, consulta: { type: 'string' } }, required: ['titulo', 'texto', 'consulta'] } },
      },
      required: ['slides'],
    },
    ler: (x): SlideGerado[] => {
      const ss = (x as { slides?: unknown }).slides
      if (!Array.isArray(ss) || ss.length < 3) throw new Error('carrossel incompleto')
      return ss.slice(0, 10).map((s) => {
        const o = (s ?? {}) as Record<string, unknown>
        return { titulo: txt(o['titulo'], 160), texto: txt(o['texto'], 400), consulta: txt(o['consulta'], 60), imagem: '' }
      })
    },
  })
  const f = d.filtro()
  const problemas = valor.flatMap((s) => problemasPt(f, `${s.titulo} ${s.texto}`, d.marca))
  if (problemas.length > 2) throw new Error(`O texto falhou o filtro de PT-PT (${problemas[0]}). Tenta outra vez.`)
  return valor
}

// ── Imagens (Openverse: fotografias com licença aberta, sem chave nem custo) ──────────────────

export interface Credito {
  ficheiro: string
  titulo: string
  autor: string
  licenca: string
  origem: string
}

const EXT_OK = /\.(jpe?g|png|webp)$/i

/** Só ficheiros dentro da pasta de imagens dos carrosséis (nunca um caminho arbitrário vindo do renderer). */
export function caminhoImagem(dir: string, nome: string): string | null {
  if (!nome || !EXT_OK.test(nome)) return null
  const raiz = resolve(dir)
  const p = resolve(raiz, nome)
  return p.startsWith(raiz + sep) && existsSync(p) ? p : null
}

export async function procurarImagem(consulta: string, dir: string, fetcher: typeof fetch = fetch): Promise<Credito | null> {
  const q = consulta.trim()
  if (!q) return null
  type Resultado = { id: string; url: string; title?: string; creator?: string; license?: string; license_version?: string; foreign_landing_url?: string }
  const pesquisar = async (termos: string, filtros: string): Promise<Resultado[]> => {
    const res = await pedirOpenverse(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(termos)}&license_type=commercial&category=photograph${filtros}&page_size=8&mature=false`, fetcher)
    if (!res) return []
    const j = (await res.json().catch(() => ({}))) as { results?: Resultado[] }
    return j.results ?? []
  }
  // Pesquisa exata primeiro; sem resultados, alarga (sem filtro de formato e só as 2 primeiras palavras).
  let resultados = await pesquisar(q, '&aspect_ratio=tall,square&size=large')
  if (!resultados.length) resultados = await pesquisar(q, '')
  const curta = q.split(/\s+/).slice(0, 2).join(' ')
  if (!resultados.length && curta !== q) resultados = await pesquisar(curta, '')
  mkdirSync(dir, { recursive: true })
  for (const r of resultados) {
    if (!/^https:\/\//.test(r.url)) continue
    try {
      const img = await fetcher(r.url, { signal: AbortSignal.timeout(20_000) })
      const tipo = img.headers.get('content-type') ?? ''
      if (!img.ok || !/^image\/(jpeg|png|webp)/.test(tipo)) continue
      const buf = Buffer.from(await img.arrayBuffer())
      if (buf.length < 20_000 || buf.length > 15_000_000) continue
      const ext = tipo.includes('png') ? 'png' : tipo.includes('webp') ? 'webp' : 'jpg'
      const ficheiro = `${r.id.replace(/[^\w-]/g, '')}.${ext}`
      writeFileSync(join(dir, ficheiro), buf)
      const c: Credito = { ficheiro, titulo: r.title ?? '', autor: r.creator ?? '', licenca: `${r.license ?? ''} ${r.license_version ?? ''}`.trim(), origem: r.foreign_landing_url ?? r.url }
      guardarCredito(dir, c)
      return c
    } catch {
      // tenta a seguinte
    }
  }
  return null
}

const CREDITOS = 'creditos.json'
export function lerCreditos(dir: string): Credito[] {
  try {
    return JSON.parse(readFileSync(join(dir, CREDITOS), 'utf8')) as Credito[]
  } catch {
    return []
  }
}
function guardarCredito(dir: string, c: Credito): void {
  const l = lerCreditos(dir).filter((x) => x.ficheiro !== c.ficheiro)
  l.push(c)
  writeFileSync(join(dir, CREDITOS), JSON.stringify(l, null, 2))
}

export const listarImagens = (dir: string): string[] => {
  try {
    return readdirSync(dir).filter((f) => EXT_OK.test(f))
  } catch {
    return []
  }
}



export const slugPasta = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50) || 'carrossel'
