import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { nativeImage } from 'electron'
import { parseAprendizagens, parseEstruturas, parseFichaVencedor, parseIndexVencedores, parseJsonl, type DadosBiblioteca } from '../shared/biblioteca'

const lerTexto = (f: string): string => {
  try {
    return existsSync(f) ? readFileSync(f, 'utf8') : ''
  } catch {
    return ''
  }
}

/** Raiz do projecto de anuncios (referencias/, espacos/, cerebro/). ADS_ROOT manda; senao a pasta acima da app. */
export function raizAds(appPath: string): string {
  const candidatos = [process.env.ADS_ROOT, join(appPath, '..')]
  return candidatos.find((c): c is string => !!c && existsSync(join(c, 'referencias'))) ?? join(appPath, '..')
}

export function lerBiblioteca(raiz: string, cerebro: string): DadosBiblioteca {
  const vencedores = parseIndexVencedores(lerTexto(join(raiz, 'referencias', 'vencedores', 'INDEX.md'))).map((v) => ({
    ...v,
    ficha: parseFichaVencedor(lerTexto(join(raiz, 'referencias', 'vencedores', v.pasta, 'ficha.json'))),
  }))
  const telegram = parseJsonl(lerTexto(join(raiz, 'referencias', 'telegram', 'INDEX.jsonl')))
  const copy = lerTexto(join(cerebro, 'conhecimento', 'copy-dono.md'))
  const validacoes = lerTexto(join(cerebro, 'conhecimento', 'validacoes.md'))
  const doVal = validacoes ? parseAprendizagens(validacoes) : []
  const doCopy = parseAprendizagens(copy, /Correc/i)
  const fonte = doVal.length ? 'validacoes' : doCopy.length ? 'copy-dono' : 'nenhuma'
  return { vencedores, telegram, estruturas: parseEstruturas(copy), aprendizagens: doVal.length ? doVal : doCopy, fonteAprendizagem: fonte }
}

const cacheRefs = new Map<number, Record<string, string>>()

/** ref.jpg de cada vencedor como data URI (largura em px); chave = prefixo numerico da pasta. */
export function lerRefs(raiz: string, largura: number): Record<string, string> {
  const l = Math.min(Math.max(Math.round(largura), 60), 800)
  const hit = cacheRefs.get(l)
  if (hit) return hit
  const out: Record<string, string> = {}
  for (const v of parseIndexVencedores(lerTexto(join(raiz, 'referencias', 'vencedores', 'INDEX.md')))) {
    const f = join(raiz, 'referencias', 'vencedores', v.pasta, 'ref.jpg')
    if (!existsSync(f)) continue
    const img = nativeImage.createFromPath(f)
    const w = img.getSize().width
    const buf = (w > l ? img.resize({ width: l, quality: 'best' }) : img).toJPEG(82)
    out[v.nn] = `data:image/jpeg;base64,${buf.toString('base64')}`
  }
  cacheRefs.set(l, out)
  return out
}

/** espacos/<slug>/logo.png em 96 px; null se o espaco nao tem logo (usa monograma). */
export function lerLogo(raiz: string, nome: string): string | null {
  const slug = nome.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const f = join(raiz, 'espacos', slug, 'logo.png')
  if (!existsSync(f)) return null
  const img = nativeImage.createFromPath(f)
  if (img.isEmpty()) return null
  return `data:image/png;base64,${img.resize({ width: 96, quality: 'best' }).toPNG().toString('base64')}`
}

/** O criativo em grande (ref.jpg da pasta `nn`) como data URI; null se nao existe. Largura limitada a 400-1600 px. */
export function lerImagem(raiz: string, nn: string, largura: number): string | null {
  if (!/^\d{2}$/.test(nn)) return null
  const v = parseIndexVencedores(lerTexto(join(raiz, 'referencias', 'vencedores', 'INDEX.md'))).find((x) => x.nn === nn)
  if (!v) return null
  const f = join(raiz, 'referencias', 'vencedores', v.pasta, 'ref.jpg')
  if (!existsSync(f)) return null
  const l = Math.min(Math.max(Math.round(largura), 400), 1600)
  const img = nativeImage.createFromPath(f)
  if (img.isEmpty()) return null
  const buf = (img.getSize().width > l ? img.resize({ width: l, quality: 'best' }) : img).toJPEG(90)
  return `data:image/jpeg;base64,${buf.toString('base64')}`
}

/** A pasta existe no INDEX (impede gravar veredictos para pastas inventadas). */
export function pastaVencedorExiste(raiz: string, pasta: string): boolean {
  return parseIndexVencedores(lerTexto(join(raiz, 'referencias', 'vencedores', 'INDEX.md'))).some((v) => v.pasta === pasta)
}
