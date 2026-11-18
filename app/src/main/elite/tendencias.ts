import type { FonteTendencia, Geo, ResultadoFonte, Tendencia } from '../../shared/elite'
import { MODELO_RAPIDO, extrairJson, gerarGemini } from './gemini'
import { emCache, escaparRegex, itensRss, lerTrafego, obterJson, obterTexto } from './http'

/** Fontes das Tendências (portadas da app Next.js Elite Ecosystem). Cada uma falha sozinha, sem derrubar as outras. */

const NOME_GEO: Record<Geo, string> = { PT: 'Portugal', BR: 'Brasil', US: 'EUA', WORLD: 'Mundo' }
const LINGUA: Record<Geo, { hl: string; gl: string; ceid: string }> = {
  PT: { hl: 'pt-PT', gl: 'PT', ceid: 'PT:pt-150' },
  BR: { hl: 'pt-BR', gl: 'BR', ceid: 'BR:pt-419' },
  US: { hl: 'en-US', gl: 'US', ceid: 'US:en' },
  WORLD: { hl: 'en-US', gl: 'US', ceid: 'US:en' },
}
const regiao = (g: Geo): string => (g === 'WORLD' ? 'US' : g)
const iso = (d?: string): string | undefined => {
  if (!d) return undefined
  const t = new Date(d)
  return Number.isNaN(t.getTime()) ? undefined : t.toISOString()
}

async function google(geo: Geo): Promise<Tendencia[]> {
  const g = regiao(geo)
  const itens = itensRss(await obterTexto(`https://trends.google.com/trending/rss?geo=${g}`))
  return itens.slice(0, 20).map((it, i) => {
    const titulo = it['title'] ?? ''
    const trafego = it['ht:approx_traffic']
    return {
      id: `google-${geo}-${i}`,
      fonte: 'google' as const,
      titulo,
      // O título da notícia diz PORQUE está em alta: sem ele a IA inventava factos sobre pessoas.
      meta: [trafego && `${trafego} pesquisas`, it['ht:news_item_title'] && `“${it['ht:news_item_title']}”`, it['ht:news_item_source']].filter(Boolean).join(' · '),
      score: lerTrafego(trafego),
      url: it['ht:news_item_url'] || `https://trends.google.com/trends/explore?geo=${g}&q=${encodeURIComponent(titulo)}`,
      imagem: it['ht:picture'] || undefined,
      publicadoEm: iso(it['pubDate']),
      geo,
    }
  })
}

async function noticias(geo: Geo, nicho: string): Promise<Tendencia[]> {
  const { hl, gl, ceid } = LINGUA[geo]
  const qs = `hl=${hl}&gl=${gl}&ceid=${encodeURIComponent(ceid)}`
  const url = nicho && nicho !== 'geral' ? `https://news.google.com/rss/search?q=${encodeURIComponent(nicho + ' when:2d')}&${qs}` : `https://news.google.com/rss?${qs}`
  const itens = itensRss(await obterTexto(url))
  return itens.slice(0, 20).map((it, i) => {
    const jornal = it['source']
    let titulo = it['title'] ?? ''
    if (jornal) titulo = titulo.replace(new RegExp(`\\s+-\\s+${escaparRegex(jornal)}$`), '')
    return { id: `news-${geo}-${i}`, fonte: 'news' as const, titulo, meta: jornal, url: it['link'], publicadoEm: iso(it['pubDate']), geo }
  })
}

interface RespYoutube {
  items: Array<{ id: string; snippet: { title: string; channelTitle: string; publishedAt: string; thumbnails: Record<string, { url: string } | undefined> }; statistics?: { viewCount?: string } }>
}
async function youtube(geo: Geo, chave: string | null): Promise<Tendencia[]> {
  if (!chave) throw new Error('Falta a chave do YouTube (Ligações)')
  const json = await obterJson<RespYoutube>(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&chart=mostPopular&maxResults=20&regionCode=${regiao(geo)}&key=${encodeURIComponent(chave)}`)
  return json.items.map((v) => {
    const vistas = Number(v.statistics?.viewCount ?? 0)
    return {
      id: `youtube-${v.id}`,
      fonte: 'youtube' as const,
      titulo: v.snippet.title,
      meta: `${v.snippet.channelTitle} · ${vistas.toLocaleString('pt-PT')} visualizações`,
      score: vistas,
      url: `https://www.youtube.com/watch?v=${v.id}`,
      imagem: v.snippet.thumbnails['medium']?.url ?? v.snippet.thumbnails['default']?.url,
      publicadoEm: v.snippet.publishedAt,
      geo,
    }
  })
}

interface PostReddit { id: string; title: string; subreddit_name_prefixed: string; ups: number; num_comments: number; permalink: string; created_utc: number; over_18?: boolean; stickied?: boolean }
const SUBS: Record<Geo, string> = { PT: 'portugal+literaciafinanceira+portugueses', BR: 'brasil+investimentos+empreendedorismo', US: 'popular', WORLD: 'popular' }
/** O Reddit recusa pedidos anónimos a partir de muitos IPs (403); fica marcado como "em baixo" quando isso acontece. */
async function reddit(geo: Geo): Promise<Tendencia[]> {
  const json = await obterJson<{ data: { children: Array<{ data: PostReddit }> } }>(`https://www.reddit.com/r/${SUBS[geo]}/hot.json?limit=30&raw_json=1`)
  return json.data.children
    .map((c) => c.data)
    .filter((p) => !p.over_18 && !p.stickied)
    .slice(0, 20)
    .map((p) => ({
      id: `reddit-${p.id}`,
      fonte: 'reddit' as const,
      titulo: p.title,
      meta: `${p.subreddit_name_prefixed} · ${p.ups.toLocaleString('pt-PT')} votos · ${p.num_comments} comentários`,
      score: p.ups,
      url: `https://www.reddit.com${p.permalink}`,
      publicadoEm: new Date(p.created_utc * 1000).toISOString(),
      geo,
    }))
}

interface ItemIa { title?: unknown; why?: unknown; kind?: unknown; url?: unknown; heat?: unknown }
const lerItensIa = (texto: string): ItemIa[] => {
  const v = extrairJson<unknown>(texto)
  if (!Array.isArray(v)) throw new Error('Resposta da IA sem lista')
  return v.filter((x): x is ItemIa => !!x && typeof x === 'object' && typeof (x as ItemIa).title === 'string')
}
const urlValido = (u: unknown): string | undefined => (typeof u === 'string' && /^https?:\/\//.test(u) ? u : undefined)

/** TikTok não tem API pública grátis: o Gemini com pesquisa Google lê quem reporta o que está em alta. */
async function tiktok(geo: Geo, chave: string | null): Promise<Tendencia[]> {
  if (!chave) throw new Error('Falta a chave do Gemini (Ligações)')
  const onde = geo === 'WORLD' ? 'a nível mundial' : `em ${NOME_GEO[geo]}`
  const texto = await gerarGemini({
    chave,
    modelo: MODELO_RAPIDO,
    pesquisaGoogle: true,
    temperatura: 0.3,
    prompt: `Pesquisa o que está em alta no TikTok esta semana ${onde}: hashtags, sons e formatos de vídeo.\nDevolve APENAS um array JSON com 10 itens:\n[{"title": "#hashtag ou nome do som/formato", "kind": "hashtag|som|formato", "why": "1 frase com o contexto", "url": "fonte"}]\nNada de texto fora do JSON.`,
  })
  const agora = new Date().toISOString()
  return lerItensIa(texto).slice(0, 10).map((it, i) => ({
    id: `tiktok-${geo}-${i}`,
    fonte: 'tiktok' as const,
    titulo: String(it.title),
    meta: [it.kind, it.why].filter((x) => typeof x === 'string' && x).join(' · '),
    url: urlValido(it.url) ?? `https://www.tiktok.com/search?q=${encodeURIComponent(String(it.title))}`,
    publicadoEm: agora,
    geo,
  }))
}

/** "Toda a internet": o Gemini com pesquisa Google resume o que está a explodir hoje no nicho. */
async function web(geo: Geo, nicho: string, chave: string | null): Promise<Tendencia[]> {
  if (!chave) throw new Error('Falta a chave do Gemini (Ligações)')
  const onde = geo === 'WORLD' ? 'no mundo' : `em ${NOME_GEO[geo]}`
  const texto = await gerarGemini({
    chave,
    modelo: MODELO_RAPIDO,
    pesquisaGoogle: true,
    temperatura: 0.4,
    prompt: `Pesquisa na web o que está a explodir HOJE ${onde} relacionado com o nicho "${nicho}" (redes sociais, notícias, pesquisas, memes, sons, formatos virais).\nDevolve APENAS um array JSON com 10 itens, do mais quente para o menos quente:\n[{"title": "tema curto", "why": "porque está a crescer, 1 frase", "url": "fonte principal", "heat": 0-100}]\nNada de texto fora do JSON.`,
  })
  const agora = new Date().toISOString()
  return lerItensIa(texto).slice(0, 10).map((it, i) => ({
    id: `web-${geo}-${i}`,
    fonte: 'web' as const,
    titulo: String(it.title),
    meta: typeof it.why === 'string' ? it.why : undefined,
    score: typeof it.heat === 'number' ? it.heat : undefined,
    url: urlValido(it.url),
    publicadoEm: agora,
    geo,
  }))
}

export interface ChavesTendencias {
  gemini: () => Promise<string | null>
  youtube: () => Promise<string | null>
}

export async function recolherTendencias(geo: Geo, fontes: FonteTendencia[], nicho: string, chaves: ChavesTendencias): Promise<ResultadoFonte[]> {
  const correr = (f: FonteTendencia): Promise<Tendencia[]> => {
    switch (f) {
      case 'google': return emCache(`google:${geo}`, () => google(geo))
      case 'news': return emCache(`news:${geo}:${nicho}`, () => noticias(geo, nicho))
      case 'reddit': return emCache(`reddit:${geo}`, () => reddit(geo))
      case 'youtube': return chaves.youtube().then((k) => emCache(`youtube:${geo}`, () => youtube(geo, k)))
      case 'tiktok': return chaves.gemini().then((k) => emCache(`tiktok:${geo}`, () => tiktok(geo, k)))
      case 'web': return chaves.gemini().then((k) => emCache(`web:${geo}:${nicho}`, () => web(geo, nicho, k)))
    }
  }
  return Promise.all(
    fontes.map(async (fonte): Promise<ResultadoFonte> => {
      try {
        return { fonte, ok: true, itens: await correr(fonte) }
      } catch (e) {
        return { fonte, ok: false, erro: String((e as Error)?.message ?? e).slice(0, 160), itens: [] }
      }
    }),
  )
}
