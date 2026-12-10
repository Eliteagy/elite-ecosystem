import type { CamposCriativo, FormatoCriativo, ValorCampo } from '../tipos'
import { INTER_CSS } from './inter-fonts'
import { esc, rico, semMarcacao } from './rico'
import { aplicarEditor } from './layout'

export type TipoCampo = 'texto' | 'texto-rico' | 'cor' | 'foto' | 'lista' | 'escolha'
export interface Campo {
  id: string
  tipo: TipoCampo
  rotulo: string
  max: number
  opcoes?: Array<{ v: string; rotulo: string }>
  padrao?: ValorCampo
  /** lista: maximo de itens */
  itens?: number
  linhas?: number
}
export interface Contexto {
  formato: FormatoCriativo
  /** nome da foto (caminho relativo a imgs/) -> data URI */
  fotos: Record<string, string>
}
export interface Modelo {
  id: string
  nome: string
  formatos: FormatoCriativo[]
  campos: Campo[]
  render(c: CamposCriativo, x: Contexto): string
}

export const DIMENSOES: Record<FormatoCriativo, { w: number; h: number }> = { feed: { w: 1080, h: 1350 }, story: { w: 1080, h: 1920 } }

// Paleta dos vencedores: vermelho, branco, preto, verde e amarelo de destaque. Sem roxo.
export const PALETA = { preto: '#0E0E0E', vermelho: '#E3312B', verde: '#12B76A', amarelo: '#FFE14D', branco: '#FFFFFF' }
const ACENTOS = { vermelho: PALETA.vermelho, verde: PALETA.verde, amarelo: PALETA.amarelo, branco: PALETA.branco } as const
const OP_ACENTO = [
  { v: 'vermelho', rotulo: 'Vermelho' },
  { v: 'verde', rotulo: 'Verde' },
  { v: 'amarelo', rotulo: 'Amarelo' },
  { v: 'branco', rotulo: 'Branco' },
]
const OP_POS = [
  { v: 'topo', rotulo: 'Topo' },
  { v: 'centro', rotulo: 'Centro' },
  { v: 'baixo', rotulo: 'Baixo' },
]
const POS: Record<string, string> = { topo: '50% 12%', centro: '50% 50%', baixo: '50% 88%' }

// ---- helpers de leitura ----
const txt = (c: CamposCriativo, id: string): string => {
  const v = c[id]
  return typeof v === 'string' ? v : Array.isArray(v) ? v.join('\n') : ''
}
const lst = (c: CamposCriativo, id: string): string[] => {
  const v = c[id]
  const a = Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : []
  return a.map((s) => s.trim()).filter(Boolean)
}
const acento = (c: CamposCriativo, id = 'acento'): string => ACENTOS[txt(c, id) as keyof typeof ACENTOS] ?? PALETA.vermelho
const D = (cls: string, html: string, extra = ''): string => (html ? `<div class="${cls}" data-box ${extra}>${html}</div>` : '')
const R = (c: CamposCriativo, id: string, cls: string, extra = ''): string => D(cls, rico(txt(c, id)), extra)
const fotoImg = (c: CamposCriativo, id: string, x: Contexto, cls: string): string => {
  const nome = txt(c, id)
  const src = x.fotos[nome]
  if (!nome || !src) return ''
  return `<img class="${cls}" data-bleed src="${src}" style="object-position:${POS[txt(c, id + '_pos')] ?? POS.centro}" alt="">`
}
const campoFoto = (id: string, rotulo: string, extra: Partial<Campo> = {}): Campo[] => [
  { id, tipo: 'foto', rotulo, max: 120, ...extra },
  { id: `${id}_pos`, tipo: 'escolha', rotulo: `${rotulo}: recorte`, max: 10, opcoes: OP_POS, padrao: 'centro' },
]
const campoAcento = (padrao = 'vermelho'): Campo => ({ id: 'acento', tipo: 'cor', rotulo: 'Cor de acento', max: 10, opcoes: OP_ACENTO, padrao })

/** Cola as ultimas duas palavras com espaco duro: sem orfas ("1 ano" nunca fica sozinho). */
/** Quebra de linha antes da ultima palavra ("A agenda com / buracos?"), salvo se o texto ja tem quebra. */
const quebrarUltima = (t: string): string => (t.includes('\n') ? t : t.replace(/ (\S+)$/, '\n$1'))
const colar = (t: string): string => t.replace(/\s+(\S+)\s+(\S+)$/, '\u00a0$1\u00a0$2')

const ICO = {
  chain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  ticks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12.5l4.5 4.5L15 7.5"/><path d="M10 15l2 2L21 7.5"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
}

// 1u = 1% da largura (10.8px a 1080): medida, nunca cqw.
const U = (css: string): string => css.replace(/(-?\d*\.?\d+)u\b/g, 'calc(var(--u)*$1)')

const BASE = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#000}
body{font-family:'Inter',system-ui,sans-serif;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.ad{--u:10.8px;--red:${PALETA.vermelho};--green:${PALETA.verde};--yel:${PALETA.amarelo};--blk:${PALETA.preto};position:relative;overflow:hidden;display:flex;flex-direction:column;width:1080px}
.ad>*{flex:none}
.ad b{font-weight:800}
mark.hy{background:var(--yel);color:#111;padding:0 .2em;border-radius:.12em;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.chip{background:var(--blk);color:#fff;padding:0 .26em;border-radius:.14em;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.ac{color:var(--ac)}
svg{display:block}
.ad div,.ad p{text-wrap:pretty}
.ad .barra,.ad .perg,.ad .a,.ad .q,.ad .h,.ad .s1,.ad .s2,.ad .ct,.ad .fr,.ad .t,.ad .fe,.ad .lg,.ad .r,.ad .lk,.ad .sol,.ad .btn,.ad .cta,.ad .pl,.ad .pill,.ad .m,.ad .hoje,.ad .lt,.ad .ls{text-wrap:balance}
img.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
`

function pagina(m: string, x: Contexto, css: string, corpo: string, attrs = '', estilo = ''): string {
  const { h } = DIMENSOES[x.formato]
  const story = x.formato === 'story'
  return `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><style>${INTER_CSS}${BASE}html,body{width:1080px;height:${h}px;overflow:hidden}.ad{height:${h}px;--zt:${story ? 250 : 64}px;--zb:${story ? 350 : 72}px}${U(css)}</style></head><body><div class="ad m-${m}" data-story="${story ? 1 : 0}" ${attrs} style="${estilo}">${corpo}</div></body></html>`
}

// ---------------------------------------------------------------- 1 vencedor-cor (estatico denso)
const TEAL = 'radial-gradient(120% 70% at 50% 0%,#0F8077 0%,#0B6B63 55%,#06433E 100%)'
const vencedorCor: Modelo = {
  id: 'vencedor-cor',
  nome: 'Vencedor (texto em cor)',
  formatos: ['feed', 'story'],
  campos: [
    { id: 'pre', tipo: 'texto', rotulo: 'Linha de abertura ("Tens uma")', max: 30 },
    { id: 'nicho', tipo: 'texto', rotulo: 'Faixa-titulo (nicho, CAPS)', max: 40 },
    { id: 'pergunta', tipo: 'texto-rico', rotulo: 'Pergunta-subtitulo', max: 140 },
    { id: 'dor', tipo: 'texto-rico', rotulo: 'Linha de dor (com chips)', max: 220 },
    { id: 'rotulo', tipo: 'texto', rotulo: 'Etiqueta amarela', max: 20, padrao: 'O problema?' },
    { id: 'prova', tipo: 'texto-rico', rotulo: 'Mecanismo ou prova', max: 240 },
    { id: 'desde', tipo: 'texto-rico', rotulo: 'Desde X ate Y', max: 200 },
    { id: 'sem', tipo: 'texto-rico', rotulo: 'Frase "Sem..."', max: 90 },
    { id: 'lead', tipo: 'texto', rotulo: 'Convite (acima da barra)', max: 170 },
    { id: 'cta', tipo: 'texto', rotulo: 'Barra de CTA', max: 40 },
    { id: 'fundo', tipo: 'escolha', rotulo: 'Fundo', max: 10, opcoes: [{ v: 'branco', rotulo: 'Branco' }, { v: 'vermelho', rotulo: 'Vermelho' }, { v: 'teal', rotulo: 'Verde-azulado' }], padrao: 'branco' },
  ],
  render(c, x) {
    const fundo = ['vermelho', 'teal'].includes(txt(c, 'fundo')) ? txt(c, 'fundo') : 'branco'
    const css = `
.m-vencedor-cor{background:var(--bg);color:var(--fg);align-items:center;text-align:center;padding:var(--pt) 56px var(--pb)}
.m-vencedor-cor .pre{font-size:40px;font-weight:500;opacity:.92}
.m-vencedor-cor .nicho{font-size:92px;font-weight:900;line-height:.94;letter-spacing:-.02em;text-transform:uppercase;margin-top:4px;text-wrap:balance}
.m-vencedor-cor .perg{font-size:42px;font-weight:600;line-height:1.21;margin-top:16px}
.m-vencedor-cor mark.hy{background:none;color:inherit;padding:0;border-radius:0;text-decoration:underline;text-decoration-color:var(--yel);text-decoration-thickness:8px;text-underline-offset:10px}
.m-vencedor-cor .dor{margin-top:38px;font-size:39px;font-weight:600;line-height:1.36;max-width:940px}
.m-vencedor-cor .dor mark.hy{text-decoration-thickness:4px;text-underline-offset:7px}
.m-vencedor-cor .chip{background:var(--blk);color:#fff;font-weight:800;padding:2px 12px}
.m-vencedor-cor .ac{white-space:nowrap;background:var(--red);color:#fff;font-weight:900;padding:2px 12px}
.m-vencedor-cor[data-fundo=vermelho] .chip{background:#fff;color:var(--red)}
.m-vencedor-cor[data-fundo=vermelho] .ac{background:var(--blk)}
.m-vencedor-cor .prob{margin-top:36px;font-size:35px;font-weight:500;line-height:1.38;max-width:900px}
.m-vencedor-cor .rot{display:inline-block;background:var(--yel);color:var(--blk);font-weight:900;padding:0 12px;margin-right:6px;transform:rotate(-1.5deg)}
.m-vencedor-cor .desde{margin-top:34px;font-size:35px;font-weight:500;line-height:1.38;max-width:920px}
.m-vencedor-cor .desde b{font-weight:800}
.m-vencedor-cor .sem{margin-top:24px;margin-bottom:22px;max-width:900px;font-size:40px;font-weight:800;line-height:1.25;text-wrap:balance}
.m-vencedor-cor .lead{margin-top:auto;font-size:28px;font-weight:500;line-height:1.35;max-width:880px;opacity:.95;padding-bottom:22px}
.m-vencedor-cor .cta{margin:0 -56px;align-self:stretch;background:var(--yel);color:var(--blk);padding:30px 0 32px;font-size:50px;font-weight:900;letter-spacing:.01em;white-space:nowrap;display:flex;align-items:center;justify-content:center;gap:20px}
.m-vencedor-cor .cta svg{width:50px;height:50px}
`
    const S = 'data-safe'
    const rot = txt(c, 'rotulo') ? `<span class="rot">${esc(txt(c, 'rotulo'))}</span> ` : ''
    const prova = txt(c, 'prova') ? D('prob', rot + rico(txt(c, 'prova')), S) : ''
    const cta = txt(c, 'cta') ? D('cta', esc(txt(c, 'cta')) + ICO.arrow, S) : ''
    const corpo = `${D('pre', esc(txt(c, 'pre')), S)}${D('nicho', esc(txt(c, 'nicho')), S)}${R(c, 'pergunta', 'perg', S)}${R(c, 'dor', 'dor', S)}${prova}${R(c, 'desde', 'desde', S)}${R(c, 'sem', 'sem', S)}${D('lead', esc(txt(c, 'lead')), S)}${cta}`
    const bg = fundo === 'teal' ? TEAL : fundo === 'vermelho' ? PALETA.vermelho : '#fff'
    const fg = fundo === 'branco' ? PALETA.preto : '#fff'
    const story = x.formato === 'story'
    return pagina('vencedor-cor', x, css, corpo, `data-fundo="${fundo}"`, `--bg:${bg};--fg:${fg};--pt:${story ? 250 : 52}px;--pb:${story ? 350 : 0}px`)
  },
}

// ---------------------------------------------------------------- kit dos estaticos densos (mesma linguagem do vencedor-cor)
/** Marcas do texto rico no estilo dos vencedores: ==x== sublinhado amarelo, [[x]] chip preto, {{x}} caixa de acento. */
const marcas = (m: string): string => `
.m-${m} mark.hy{background:none;color:inherit;padding:0;border-radius:0;text-decoration:underline;text-decoration-color:var(--yel);text-decoration-thickness:.7u;text-underline-offset:.9u}
.m-${m} .chip{background:var(--blk);color:#fff;font-weight:800;padding:.08em .3em}
.m-${m} .ac{background:var(--red);color:#fff;font-weight:900;padding:.05em .3em;-webkit-box-decoration-break:clone;box-decoration-break:clone}
`
/** Tamanho (em u) de um titulo em CAPS: a palavra mais longa tem de caber nos 88u uteis. */
const tamCaps = (t: string, max: number): string => `style="font-size:calc(var(--u)*${Math.round(Math.min(max, 88 / (Math.max(1, ...semMarcacao(t).split(/\s+/).map((w) => w.length)) * 0.76)) * 100) / 100})"`
const medidas = (x: Contexto): string => (x.formato === 'story' ? '--pt:250px;--pb:350px' : '--pt:56px;--pb:0px')
const kit = (m: string, pad: number): string => `${marcas(m)}
.m-${m}{padding:var(--pt) ${pad}u var(--pb);align-items:center;text-align:center}
.m-${m} .mid{flex:1 1 auto;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;gap:1.6u;padding:1.6u 0}
.m-${m} .mid>*{flex:none}
.m-${m} .cta{margin:0 -${pad}u;align-self:stretch;background:var(--yel);color:var(--blk);padding:2.9u 0 3u;font-size:4.6u;font-weight:900;text-transform:uppercase;letter-spacing:.01em;white-space:nowrap;display:flex;align-items:center;justify-content:center;gap:1.8u}
.m-${m} .cta svg{width:4.6u;height:4.6u}
`
const S = 'data-safe'
const barraCta = (t: string): string => (t ? D('cta', esc(t) + ICO.arrow, S) : '')

// ---------------------------------------------------------------- 2 pergunta-seca (E2 "Para aqui", denso)
const perguntaSeca: Modelo = {
  id: 'pergunta-seca',
  nome: 'Pergunta seca (A)',
  formatos: ['feed', 'story'],
  campos: [
    { id: 'nicho', tipo: 'texto', rotulo: 'Titulo (nicho, CAPS)', max: 40 },
    { id: 'pergunta', tipo: 'texto-rico', rotulo: 'Pergunta', max: 140 },
    { id: 'apoio', tipo: 'lista', rotulo: 'Linhas de apoio (problema, solucao)', max: 160, itens: 2 },
    { id: 'frase', tipo: 'texto-rico', rotulo: 'Frase em caixa (Entao para aqui)', max: 80 },
    { id: 'sem', tipo: 'texto-rico', rotulo: 'Frase "Sem..." (alivio)', max: 90 },
    { id: 'cta', tipo: 'texto', rotulo: 'Barra de CTA', max: 40 },
    campoAcento('verde'),
  ],
  render(c, x) {
    const css = `${kit('pergunta-seca', 5)}
.m-pergunta-seca{background:#fff;color:var(--blk)}
.m-pergunta-seca .nicho{font-weight:900;line-height:.94;letter-spacing:-.02em;text-transform:uppercase}
.m-pergunta-seca .perg{font-size:4.1u;font-weight:700;line-height:1.22;max-width:92u}
.m-pergunta-seca .ap{font-size:3.5u;font-weight:500;line-height:1.36;max-width:90u}
.m-pergunta-seca .ap b{font-weight:800}
.m-pergunta-seca .fr{background:var(--red);color:#fff;font-size:5.5u;font-weight:900;line-height:1.08;text-transform:uppercase;padding:2u 3.2u;transform:rotate(-1.4deg);max-width:92u}
.m-pergunta-seca .fr mark.hy{color:#fff}
.m-pergunta-seca .sem{font-size:3.8u;font-weight:800;line-height:1.25;max-width:84u}
`
    // E2 (com "sem"): problema, caixa "Entao para aqui", solucao. Sem "sem": linhas de apoio e depois a frase.
    const ap = lst(c, 'apoio').slice(0, 2).map((l) => D('ap', rico(l), S))
    const fr = R(c, 'frase', 'fr', S)
    const e2 = !!txt(c, 'sem')
    const meio = e2 ? `${ap[0] ?? ''}${fr}${ap[1] ?? ''}` : `${ap.join('')}${fr}`
    const corpo = `<div class="mid">${D('nicho', esc(txt(c, 'nicho')), `${S} ${tamCaps(txt(c, 'nicho'), 9.4)}`)}${R(c, 'pergunta', 'perg', S)}${meio}${R(c, 'sem', 'sem', S)}</div>${barraCta(txt(c, 'cta'))}`
    return pagina('pergunta-seca', x, css, corpo, '', `${medidas(x)};--ac:${acento(c)}`)
  },
}

// ---------------------------------------------------------------- 3 muro
const muro: Modelo = {
  id: 'muro',
  nome: 'Muro de CAPS (B)',
  formatos: ['feed', 'story'],
  campos: [
    { id: 'a', tipo: 'texto-rico', rotulo: 'Cabecalho', max: 60 },
    { id: 'b', tipo: 'lista', rotulo: 'Pergunta e solucao (2 linhas)', max: 150, itens: 2 },
    { id: 'fecho', tipo: 'texto', rotulo: 'Caixa "Entao para aqui" (vazio = ultima frase da solucao)', max: 60 },
    { id: 'c', tipo: 'texto', rotulo: 'Barra de CTA', max: 30 },
    { id: 'cor', tipo: 'cor', rotulo: 'Cor de fundo', max: 10, opcoes: [{ v: 'verde', rotulo: 'Verde' }, { v: 'vermelho', rotulo: 'Vermelho' }, { v: 'preto', rotulo: 'Preto' }, { v: 'amarelo', rotulo: 'Amarelo' }], padrao: 'verde' },
  ],
  render(c, x) {
    const cor = txt(c, 'cor') || 'verde'
    // verde e vermelho escurecidos: texto branco >= 4.5:1
    const fundo = ({ verde: '#0E7A47', vermelho: '#C8241F', preto: PALETA.preto, amarelo: PALETA.amarelo } as Record<string, string>)[cor] ?? '#0E7A47'
    const fg = cor === 'amarelo' ? '#0E0E0E' : '#fff'
    const caixa = cor === 'preto' ? `--box:${PALETA.amarelo};--boxt:#0E0E0E` : `--box:#0E0E0E;--boxt:${cor === 'amarelo' ? PALETA.amarelo : '#fff'}`
    const css = `${kit('muro', 5)}
.m-muro{background:var(--bg);color:var(--fg)}
.m-muro .a{font-weight:900;line-height:.95;letter-spacing:-.02em;text-transform:uppercase}
.m-muro .q{font-size:4.5u;font-weight:800;line-height:1.2;max-width:92u}
.m-muro .fe{background:var(--box);color:var(--boxt);font-size:6u;font-weight:900;line-height:1.08;text-transform:uppercase;padding:2.2u 3.4u;transform:rotate(-1.2deg);max-width:92u}
.m-muro .sol{background:#fff;color:#111;border-radius:1.2u;padding:3.2u 3.6u;font-size:4u;font-weight:600;line-height:1.3;max-width:92u}
.m-muro .ac{background:var(--box);color:var(--boxt)}
.m-muro[data-cor=preto] .chip{background:#fff;color:#111}
.m-muro[data-cor=amarelo] mark.hy{text-decoration-color:#111}
.m-muro[data-cor=amarelo] .cta{background:#0E0E0E;color:var(--yel)}
`
    const bs = lst(c, 'b')
    let sol = bs[1] ?? ''
    let fecho = txt(c, 'fecho')
    let depois = false
    if (!fecho) {
      const m = /^(.*?)\s*(Isto é para (?:ti|mim)\.?)$/i.exec(sol)
      if (m) {
        sol = m[1] ?? ''
        fecho = m[2] ?? ''
        depois = true
      }
    }
    const Q = D('q', rico(bs[0] ?? ''), S)
    const SOL = D('sol', rico(sol), S)
    const FE = D('fe', esc(fecho), S)
    const meio = depois ? `${Q}${SOL}${FE}` : `${Q}${FE}${SOL}`
    const corpo = `<div class="mid">${D('a', rico(txt(c, 'a')), `${S} ${tamCaps(txt(c, 'a'), 10)}`)}${meio}</div>${barraCta(txt(c, 'c'))}`
    return pagina('muro', x, css, corpo, `data-cor="${cor}"`, `${medidas(x)};--bg:${fundo};--fg:${fg};${caixa}`)
  },
}

// ---------------------------------------------------------------- 4 cena
const cena: Modelo = {
  id: 'cena',
  nome: 'Cena com nome (C)',
  formatos: ['feed', 'story'],
  campos: [
    { id: 'h', tipo: 'texto', rotulo: 'Cabecalho (CAPS)', max: 50 },
    { id: 's1', tipo: 'texto-rico', rotulo: 'Cena 1', max: 160 },
    { id: 's2', tipo: 'texto-rico', rotulo: 'Cena 2 (frase-chave)', max: 100 },
    { id: 's3', tipo: 'texto-rico', rotulo: 'Cena 3 (solucao)', max: 200 },
    { id: 'cta', tipo: 'texto', rotulo: 'Barra de CTA', max: 40 },
  ],
  render(c, x) {
    const css = `${kit('cena', 5.5)}
.m-cena{background:#fff;color:#111}
.m-cena .h{font-weight:900;line-height:.95;letter-spacing:-.02em;text-transform:uppercase}
.m-cena .s1{font-size:4.2u;font-weight:700;line-height:1.28;border:.7u solid #111;border-radius:1.4u;padding:3u 3.4u;box-shadow:1.1u 1.1u 0 var(--yel);max-width:92u}
.m-cena .s2{font-size:6.2u;font-weight:900;line-height:1.2;letter-spacing:-.015em;max-width:92u}
.m-cena .s3{font-size:3.9u;font-weight:500;line-height:1.38;color:#222;max-width:90u}
.m-cena .s3 b{font-weight:800}
`
    const corpo = `<div class="mid">${D('h', esc(txt(c, 'h')), `${S} ${tamCaps(txt(c, 'h'), 9.4)}`)}${R(c, 's1', 's1', S)}${R(c, 's2', 's2', S)}${R(c, 's3', 's3', S)}</div>${barraCta(txt(c, 'cta'))}`
    return pagina('cena', x, css, corpo, '', medidas(x))
  },
}

// ---------------------------------------------------------------- 5 checklist-solucao
const X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'
const checklist: Modelo = {
  id: 'checklist-solucao',
  nome: 'Checklist + solucao (D)',
  formatos: ['feed', 'story'],
  campos: [
    { id: 't', tipo: 'texto-rico', rotulo: 'Titulo (use {{acento}})', max: 130 },
    { id: 'itens', tipo: 'lista', rotulo: 'Problemas (3 a 5)', max: 70, itens: 5 },
    { id: 'solucao', tipo: 'texto-rico', rotulo: 'Nova solucao (1 frase)', max: 150 },
    { id: 'btn', tipo: 'texto', rotulo: 'Barra de CTA', max: 30 },
    { id: 'logo', tipo: 'texto', rotulo: 'Logo pequeno (texto)', max: 30, padrao: 'Espaço Exemplo' },
    campoAcento('vermelho'),
  ],
  render(c, x) {
    const css = `${kit('checklist-solucao', 5)}
.m-checklist-solucao{background:var(--blk);color:#fff;align-items:stretch;text-align:left}
.m-checklist-solucao .mid{align-items:stretch;justify-content:space-evenly}
.m-checklist-solucao .logo{display:flex;align-items:center;gap:1.6u;font-size:3u;font-weight:700;letter-spacing:.08em;text-transform:uppercase;opacity:.7}
.m-checklist-solucao .logo::before{content:'';width:2.4u;height:2.4u;border-radius:.6u;background:var(--ac)}
.m-checklist-solucao .t{font-size:5.5u;font-weight:900;line-height:1.14;letter-spacing:-.015em}
.m-checklist-solucao .chip{background:#fff;color:#111}
.m-checklist-solucao .ac{background:var(--ac);color:#fff}
.m-checklist-solucao[data-ac=amarelo] .ac,.m-checklist-solucao[data-ac=branco] .ac{color:#0E0E0E}
.m-checklist-solucao ul{list-style:none;display:flex;flex-direction:column;gap:1.4u}
.m-checklist-solucao li{display:flex;gap:2.8u;align-items:center;background:#1C1C1C;border-radius:1.4u;padding:1.8u 3u;font-size:3.8u;font-weight:700;line-height:1.24}
.m-checklist-solucao li .x{flex:none;width:5.4u;height:5.4u;border-radius:1.2u;background:var(--red);color:#fff;display:flex;align-items:center;justify-content:center}
.m-checklist-solucao li .x svg{width:3.4u;height:3.4u}
.m-checklist-solucao .sol{background:#fff;color:#111;border-radius:1.4u;padding:2.6u 3.4u;display:flex;flex-direction:column;gap:1.3u;align-items:flex-start}
.m-checklist-solucao .sol small{background:var(--yel);color:#111;font-size:2.9u;font-weight:900;letter-spacing:.1em;text-transform:uppercase;padding:.5u 1.6u;border-radius:.8u}
.m-checklist-solucao .sol span{font-size:3.8u;font-weight:600;line-height:1.3}
.m-checklist-solucao .sol .chip{background:#111;color:#fff}
`
    const itens = lst(c, 'itens').slice(0, 5).map((i) => `<li><span class="x">${X}</span><div data-box ${S}>${rico(colar(i))}</div></li>`).join('')
    const sol = txt(c, 'solucao') ? `<div class="sol"><small>Nova solução</small><span data-box ${S}>${rico(txt(c, 'solucao'))}</span></div>` : ''
    const corpo = `<div class="mid"><div class="logo">${esc(txt(c, 'logo'))}</div>${R(c, 't', 't', S)}<ul>${itens}</ul>${sol}</div>${barraCta(txt(c, 'btn'))}`
    return pagina('checklist-solucao', x, css, corpo, `data-ac="${txt(c, 'acento') || 'vermelho'}"`, `${medidas(x)};--ac:${acento(c)}`)
  },
}

// ---------------------------------------------------------------- 6 story-pergunta
const storyPergunta: Modelo = {
  id: 'story-pergunta',
  nome: 'Story: faz-me uma pergunta',
  formatos: ['story', 'feed'],
  campos: [
    ...campoFoto('foto', 'Foto de fundo'),
    { id: 'autor', tipo: 'texto', rotulo: 'Nome no avatar', max: 30, padrao: 'Espaço Pessoal' },
    { id: 'titulo', tipo: 'texto', rotulo: 'Cabecalho do autocolante', max: 30, padrao: 'Faz-me uma pergunta' },
    { id: 'pergunta', tipo: 'texto-rico', rotulo: 'Pergunta', max: 110 },
    { id: 'respostas', tipo: 'lista', rotulo: 'Respostas (2 a 4)', max: 90, itens: 4 },
    { id: 'link', tipo: 'texto', rotulo: 'Autocolante de link (texto)', max: 36 },
    { id: 'caixa', tipo: 'escolha', rotulo: 'Caixas das respostas', max: 10, opcoes: [{ v: 'branco', rotulo: 'Caixa branca' }, { v: 'preto', rotulo: 'Caixa preta' }], padrao: 'branco' },
    campoAcento('vermelho'),
  ],
  render(c, x) {
    const story = x.formato === 'story'
    const preta = txt(c, 'caixa') === 'preto'
    const css = `
.m-story-pergunta{background:#111;color:#fff;padding:var(--ft) 0 var(--pb);justify-content:flex-start;align-items:center}
.m-story-pergunta .sh{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.14) 0%,rgba(0,0,0,.04) 40%,rgba(0,0,0,.22) 100%)}
.m-story-pergunta>.f{position:relative}
.m-story-pergunta .stk{width:640px;background:#fff;border-radius:44px;box-shadow:0 18px 50px rgba(0,0,0,.35);text-align:center;padding-bottom:42px;color:#111}
.m-story-pergunta .stk .hd{background:linear-gradient(90deg,var(--ac),var(--ac2));border-radius:44px 44px 0 0;color:#fff;font-weight:600;font-size:30px;padding:58px 20px 22px}
.m-story-pergunta .stk .av{position:absolute;left:50%;top:-46px;transform:translateX(-50%);width:92px;height:92px;border-radius:50%;background:#1B1B1B;border:6px solid #fff;color:#fff;font-weight:800;font-size:38px;display:flex;align-items:center;justify-content:center}
.m-story-pergunta .stk .q{font-size:50px;font-weight:800;line-height:1.18;color:#111;padding:34px 46px 0;letter-spacing:-.01em}
.m-story-pergunta .rs{display:flex;flex-direction:column;align-items:center;margin-top:var(--rg);padding:0 100px;text-align:center}
.m-story-pergunta .rs>*+*{margin-top:30px}
.m-story-pergunta .r{font-size:44px;font-weight:600;line-height:1.4;text-wrap:balance;max-width:880px}
.m-story-pergunta .r span{display:inline;background:var(--cx);color:var(--cxt);padding:8px 18px;border-radius:14px;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.m-story-pergunta .r.big{font-size:56px;font-weight:700}
.m-story-pergunta .r.s{font-size:38px;font-weight:600}
.m-story-pergunta .lk{margin-top:auto;font-size:44px;font-weight:700;line-height:1.4;white-space:nowrap}
.m-story-pergunta .lk span{display:inline-flex;align-items:center;gap:14px;background:#111;color:#fff;padding:10px 24px;border-radius:14px}
.m-story-pergunta .lk svg{flex:none;width:40px;height:40px;transform:rotate(90deg)}
`
    const lista = lst(c, 'respostas').slice(0, 4)
    const rs = lista
      .map((r, i) => {
        const cls = i === 0 ? 'r big' : lista.length >= 3 && i === lista.length - 1 ? 'r s' : 'r'
        const t = i === 0 ? r.replace(/([.?!]) (?=\S)/, '$1\n') : r
        return D(cls, `<span>${rico(t)}</span>`, 'data-safe')
      })
      .join('')
    const autor = txt(c, 'autor') || 'LR'
    const corpo = `${fotoImg(c, 'foto', x, 'bg')}<div class="sh" data-bleed></div><div class="stk f"><div class="av">${esc(autor.trim().slice(0, 1).toUpperCase())}</div><div class="hd"><span data-box data-safe>${esc(txt(c, 'titulo') || 'Faz-me uma pergunta')}</span></div><div class="q" data-box data-safe>${rico(txt(c, 'pergunta'))}</div></div><div class="rs f">${rs}</div>${txt(c, 'link') ? `<div class="lk f" data-box data-safe><span>${esc(txt(c, 'link'))}${ICO.arrow}</span></div>` : ''}`
    const ac = txt(c, 'acento')
    const par = ac === 'verde' ? ['#12B76A', '#7BE0A8'] : ac === 'amarelo' ? ['#FFB020', '#FFE14D'] : ac === 'branco' ? ['#D8D8D8', '#FFFFFF'] : ['#F58529', '#F04E5E']
    return pagina('story-pergunta', x, css, corpo, '', `--ft:${story ? 330 : 100}px;--rg:${story ? 130 : 60}px;--pb:${story ? 380 : 80}px;--cx:${preta ? '#0E0E0E' : '#fff'};--cxt:${preta ? '#fff' : '#0E0E0E'};--ac:${par[0]};--ac2:${par[1]}`)
  },
}

// ---------------------------------------------------------------- 7 post-tweet
const avatar = (c: CamposCriativo, x: Contexto): string => {
  const src = x.fotos[txt(c, 'avatar')]
  return src ? `<img class="av" src="${src}" alt="">` : `<div class="av ini">LR</div>`
}
const postTweet: Modelo = {
  id: 'post-tweet',
  nome: 'Post tipo tweet',
  formatos: ['feed', 'story'],
  campos: [
    ...campoFoto('avatar', 'Avatar (foto ou logo; vazio = monograma LR)'),
    { id: 'nome', tipo: 'texto', rotulo: 'Nome', max: 30 },
    { id: 'handle', tipo: 'texto', rotulo: '@ (sem o @)', max: 24 },
    { id: 'marca', tipo: 'texto', rotulo: 'Marca (sem foto de avatar)', max: 30, padrao: 'Espaço Exemplo' },
    { id: 'texto', tipo: 'texto-rico', rotulo: 'Texto (paragrafos curtos)', max: 420, linhas: 8 },
    { id: 'data', tipo: 'texto', rotulo: 'Hora (sem data)', max: 12 },
    campoAcento('verde'),
  ],
  render(c, x) {
    // Tweet aberto no X (modo claro), medidas do iPhone a 2.77x: avatar 40pt, nome/@ 15pt, texto 17-20pt, hora 15pt cinza.
    const story = x.formato === 'story'
    const css = `
.m-post-tweet{background:#fff;color:#0F1419;padding:var(--zt) 5.2u var(--zb);justify-content:center}
.m-post-tweet .card{display:flex;flex-direction:column;gap:4u}
.m-post-tweet .hd{display:flex;align-items:center;gap:2.8u}
.m-post-tweet .av{width:11.2u;height:11.2u;border-radius:50%;object-fit:cover;flex:none}
.m-post-tweet .ini{background:var(--ac);color:#0E0E0E;display:flex;align-items:center;justify-content:center;font-size:4.4u;font-weight:800}
.m-post-tweet .nm{font-size:4.1u;font-weight:700;line-height:1.22;color:#0F1419}
.m-post-tweet .hn{font-size:3.9u;font-weight:400;color:#536471;line-height:1.22}
.m-post-tweet .tx{font-size:var(--fs);font-weight:400;line-height:1.32;display:flex;flex-direction:column;gap:3.4u;color:#0F1419;letter-spacing:-.003em}
.m-post-tweet .tx p{margin:0;text-wrap:pretty}
.m-post-tweet .dt{font-size:3.8u;font-weight:400;color:#536471}
.m-post-tweet mark.hy{background:none;color:inherit;padding:0}
.m-post-tweet .chip,.m-post-tweet .ac{background:none;color:inherit;padding:0;font-weight:inherit}
`
    const paras = txt(c, 'texto').split(/\n+/).filter(Boolean).map((p) => `<p>${rico(p)}</p>`).join('')
    // sem foto de avatar: marca LR (monograma + nome da marca); nome de pessoa so com foto real
    const nome = x.fotos[txt(c, 'avatar')] ? txt(c, 'nome') : txt(c, 'marca') || 'Espaço Exemplo'
    const corpo = `<div class="card"><div class="hd">${avatar(c, x)}<div><div class="nm" data-box>${esc(nome)}</div><div class="hn" data-box>@${esc(txt(c, 'handle'))}</div></div></div><div class="tx" data-box>${paras}</div>${D('dt', esc(txt(c, 'data')))}</div>`
    return pagina('post-tweet', x, css, corpo, '', `--ac:${acento(c)};--fs:${story ? 'calc(var(--u)*5)' : 'calc(var(--u)*4.8)'}`)
  },
}

// ---------------------------------------------------------------- 8 chat (WhatsApp claro, iPhone)
const WA = {
  sinal: '<svg width="56" height="36" viewBox="0 0 28 18"><rect x="0" y="12" width="5" height="6" rx="1" fill="#111"/><rect x="7.5" y="8" width="5" height="10" rx="1" fill="#111"/><rect x="15" y="4" width="5" height="14" rx="1" fill="#111"/><rect x="22.5" y="0" width="5" height="18" rx="1" fill="#111"/></svg>',
  wifi: '<svg width="50" height="36" viewBox="0 0 25 18"><path d="M12.5 17.5l3.6-4.3a5.6 5.6 0 0 0-7.2 0zM5.7 9.4l2 2.4a7.4 7.4 0 0 1 9.6 0l2-2.4a10.6 10.6 0 0 0-13.6 0zM2.5 5.6l2 2.4a12.4 12.4 0 0 1 16 0l2-2.4a15.6 15.6 0 0 0-20 0z" fill="#111"/></svg>',
  bateria: '<svg width="84" height="40" viewBox="0 0 42 20"><rect x="1" y="1" width="35" height="18" rx="5" fill="none" stroke="#111" stroke-opacity=".4" stroke-width="2"/><rect x="4" y="4" width="24" height="12" rx="2.5" fill="#111"/><rect x="38" y="7" width="3" height="6" rx="1.5" fill="#111" fill-opacity=".4"/></svg>',
  voltar: '<svg width="40" height="64" viewBox="0 0 20 32"><path d="M16 3L4 16l12 13" fill="none" stroke="#007AFF" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  video: '<svg width="62" height="44" viewBox="0 0 31 22"><rect x="1.5" y="3" width="19" height="16" rx="4" fill="none" stroke="#007AFF" stroke-width="2.4"/><path d="M21 9l8-4.5v13L21 13z" fill="none" stroke="#007AFF" stroke-width="2.4" stroke-linejoin="round"/></svg>',
  tel: '<svg width="46" height="46" viewBox="0 0 24 24"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" fill="none" stroke="#007AFF" stroke-width="1.8"/></svg>',
  ticks: '<svg width="34" height="20" viewBox="0 0 17 10"><path d="M1 5.5l2.6 2.6L9 2.5M7 8.1l.5.5L13 2.5" fill="none" stroke="#53BDEB" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
}
const chat: Modelo = {
  id: 'chat',
  nome: 'Conversa de chat com link',
  formatos: ['feed', 'story'],
  campos: [
    { id: 'contacto', tipo: 'texto', rotulo: 'Nome no cabecalho', max: 30 },
    { id: 'estado', tipo: 'texto', rotulo: 'Estado', max: 20, padrao: 'online' },
    { id: 'hora', tipo: 'texto', rotulo: 'Hora da 1.a mensagem', max: 5, padrao: '10:41' },
    { id: 'msgs', tipo: 'lista', rotulo: 'Mensagens (linha com "> " = enviada)', max: 150, itens: 6 },
    ...campoFoto('foto', 'Foto do cartao de link'),
    { id: 'lTitulo', tipo: 'texto', rotulo: 'Cartao: titulo', max: 60 },
    { id: 'lSub', tipo: 'texto', rotulo: 'Cartao: subtitulo', max: 90 },
    { id: 'dominio', tipo: 'texto', rotulo: 'Cartao: dominio', max: 40, padrao: 'exemplo.pt' },
    { id: 'lCta', tipo: 'texto', rotulo: 'Cartao: CTA (opcional)', max: 30 },
    campoAcento('verde'),
  ],
  render(c, x) {
    // --k: o desenho esta medido a 1080x1920 (k=1); no feed encolhe tudo na mesma proporcao para caber em 1350.
    const p = (n: number): string => `calc(${n}px*var(--k))`
    const css = `
.m-chat{background-color:#EFEAE2;background-image:radial-gradient(rgba(0,0,0,.035) 2px,transparent 2.5px);background-size:${p(46)} ${p(46)};color:#111B21}
.m-chat .sb{height:${p(132)};background:#F6F6F6;display:flex;align-items:flex-end;justify-content:space-between;padding:0 ${p(70)} ${p(26)} ${p(92)};font-weight:600;font-size:${p(44)}}
.m-chat .sb .ic{display:flex;gap:${p(16)};align-items:center}
.m-chat .sb svg{zoom:var(--k)}
.m-chat .top{background:#F6F6F6;border-bottom:1px solid #D9D9D9;display:flex;align-items:center;gap:${p(22)};padding:${p(14)} ${p(40)} ${p(26)} ${p(26)}}
.m-chat .top svg{zoom:var(--k);flex:none}
.m-chat .av{width:${p(104)};height:${p(104)};border-radius:50%;background:#C9B79C;color:#fff;font-weight:700;font-size:${p(46)};display:flex;align-items:center;justify-content:center;flex:none}
.m-chat .nm{font-size:${p(46)};font-weight:600;line-height:1.1}
.m-chat .on{font-size:${p(34)};color:#667781}
.m-chat .top .r{margin-left:auto;display:flex;gap:${p(46)}}
.m-chat .col{flex:1 1 auto;min-height:0;padding:${p(18)} ${p(36)} 0;display:flex;flex-direction:column;gap:${p(12)}}
.m-chat .col>*{flex:none}
.m-chat .hoje{align-self:center;background:#fff;border-radius:${p(18)};padding:${p(8)} ${p(24)};font-size:${p(30)};color:#54656F;box-shadow:0 1px 1px rgba(0,0,0,.08);margin-bottom:${p(4)}}
.m-chat .m{text-wrap:pretty;max-width:${p(820)};font-size:${p(42)};font-weight:400;line-height:1.3;padding:${p(20)} ${p(28)} ${p(16)};border-radius:${p(26)};box-shadow:0 1px 1px rgba(0,0,0,.12);background:#fff;align-self:flex-start;border-top-left-radius:${p(6)}}
.m-chat .m.me{align-self:flex-end;background:#D9FDD3;border-top-left-radius:${p(26)};border-top-right-radius:${p(6)}}
.m-chat .hr{float:right;font-size:${p(28)};color:#667781;margin:${p(22)} 0 ${p(-6)} ${p(22)};display:flex;align-items:center;gap:${p(6)}}
.m-chat .hr svg{zoom:var(--k)}
.m-chat .card{align-self:flex-start;width:${p(820)};background:#fff;border-radius:${p(26)};border-top-left-radius:${p(6)};padding:${p(12)};box-shadow:0 1px 1px rgba(0,0,0,.12)}
.m-chat .card .pv{background:#F0F2F5;border-radius:${p(18)};overflow:hidden}
.m-chat .card img{display:block;width:100%;height:${p(150)};object-fit:cover}
.m-chat .card .tx{padding:${p(20)} ${p(24)} ${p(24)}}
.m-chat .card .ti{font-size:${p(42)};font-weight:600;line-height:1.22}
.m-chat .card .su{font-size:${p(34)};color:#54656F;margin-top:${p(8)};line-height:1.3}
.m-chat .card .dm{font-size:${p(30)};color:#8696A0;margin-top:${p(10)}}
.m-chat .card .lc{border-top:1px solid #E1E1E1;background:#fff;text-align:center;font-size:${p(38)};font-weight:600;color:#027EB5;padding:${p(18)} ${p(24)}}
.m-chat .card .t2{text-align:right;font-size:${p(28)};color:#667781;padding:${p(8)} ${p(14)} 0}
`
    const hr = (txt(c, 'hora') || '10:41').split(':')
    const base = (Number(hr[0]) || 10) * 60 + (Number(hr[1]) || 0)
    const fmt = (t: number): string => `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
    // o minuto avanca quando muda quem fala (duas seguidas do mesmo lado ficam no mesmo minuto)
    const lista = lst(c, 'msgs').slice(0, 6).map((m) => ({ me: m.startsWith('>'), t: m.replace(/^>\s*/, '') }))
    let min = base
    const minutos = lista.map((m, i) => {
      if (i > 0 && m.me !== (lista[i - 1] as { me: boolean }).me) min += 1
      return min
    })
    const ultima = minutos.length ? (minutos[minutos.length - 1] as number) : base
    const msgs = lista.map((m, i) => `<div class="m${m.me ? ' me' : ''}" data-box>${rico(m.t)}<span class="hr"><span>${fmt(minutos[i] as number)}</span>${m.me ? WA.ticks : ''}</span></div>`).join('')
    const dominio = txt(c, 'dominio') ? `<div class="dm" data-box>${esc(txt(c, 'dominio'))}</div>` : ''
    const lcta = txt(c, 'lCta') ? `<div class="lc" data-box>${esc(txt(c, 'lCta'))}</div>` : ''
    const img = fotoImg(c, 'foto', x, 'lkimg').replace('class="lkimg" data-bleed', '')
    const card = txt(c, 'lTitulo') ? `<div class="card"><div class="pv">${img}<div class="tx"><div class="ti" data-box>${esc(txt(c, 'lTitulo'))}</div><div class="su" data-box>${esc(txt(c, 'lSub'))}</div>${dominio}</div>${lcta}</div><div class="t2">${fmt(ultima)}</div></div>` : ''
    const nome = txt(c, 'contacto')
    const corpo = `<div class="sb"><span>${fmt(ultima + 3)}</span><span class="ic">${WA.sinal}${WA.wifi}${WA.bateria}</span></div><div class="top">${WA.voltar}<div class="av">${esc(nome.slice(0, 1).toUpperCase())}</div><div><div class="nm" data-box>${esc(nome)}</div><div class="on" data-box>${esc(txt(c, 'estado'))}</div></div><div class="r">${WA.video}${WA.tel}</div></div><div class="col"><div class="hoje">Hoje</div>${msgs}${card}</div>`
    return pagina('chat', x, css, corpo, '', `--k:${x.formato === 'story' ? 0.95 : 0.67}`)
  },
}

// ---------------------------------------------------------------- 9 story-legendas
const storyLegendas: Modelo = {
  id: 'story-legendas',
  nome: 'Story com legendas',
  formatos: ['story', 'feed'],
  campos: [
    ...campoFoto('foto', 'Foto de fundo'),
    { id: 'legendas', tipo: 'lista', rotulo: 'Legendas (2 a 4)', max: 120, itens: 4 },
    { id: 'cta', tipo: 'texto', rotulo: 'Texto de CTA (caixa preta)', max: 40 },
    { id: 'fundo', tipo: 'escolha', rotulo: 'Fundo das legendas', max: 10, opcoes: [{ v: 'preto', rotulo: 'Preto' }, { v: 'branco', rotulo: 'Branco' }], padrao: 'preto' },
  ],
  render(c, x) {
    const story = x.formato === 'story'
    const branco = txt(c, 'fundo') === 'branco'
    // Texto com fundo do Instagram: as mesmas caixas do story-pergunta (.r span).
    const css = `
.m-story-legendas{background:#111;color:#fff;padding:var(--lt) 0 var(--lb);justify-content:center;align-items:center}
.m-story-legendas .sh{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.14) 0%,rgba(0,0,0,.04) 40%,rgba(0,0,0,.22) 100%)}
.m-story-legendas .cx{position:relative;display:flex;flex-direction:column;align-items:center;padding:0 100px;width:100%}
.m-story-legendas .cx>*+*{margin-top:30px}
.m-story-legendas .lg{font-size:44px;font-weight:600;line-height:1.4;text-align:center;max-width:880px}
.m-story-legendas .lg span{display:inline;background:var(--cx);color:var(--cxt);padding:8px 18px;border-radius:14px;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.m-story-legendas .lg.big{font-size:56px;font-weight:700}
.m-story-legendas .lk{margin-top:64px!important;font-size:44px;font-weight:700;line-height:1.4;white-space:nowrap}
.m-story-legendas .lk span{display:inline-flex;align-items:center;gap:14px;background:#111;color:#fff;padding:10px 24px;border-radius:14px}
.m-story-legendas .lk svg{flex:none;width:40px;height:40px;transform:rotate(90deg)}
.m-story-legendas mark.hy,.m-story-legendas .chip,.m-story-legendas .ac{background:none;color:inherit;padding:0;font-weight:inherit}
`
    const lg = lst(c, 'legendas').slice(0, 4).map((l, i) => D(i === 0 ? 'lg big' : 'lg', `<span>${rico(l)}</span>`, S)).join('')
    const lk = txt(c, 'cta') ? `<div class="lk" data-box ${S}><span>${esc(txt(c, 'cta'))}${ICO.arrow}</span></div>` : ''
    const corpo = `${fotoImg(c, 'foto', x, 'bg')}<div class="sh" data-bleed></div><div class="cx">${lg}${lk}</div>`
    return pagina('story-legendas', x, css, corpo, '', `--lt:${story ? 250 : 90}px;--lb:${story ? 350 : 90}px;--cx:${branco ? '#fff' : '#0E0E0E'};--cxt:${branco ? '#0E0E0E' : '#fff'}`)
  },
}

// ---------------------------------------------------------------- 10 post-imagem (post do Instagram, modo claro, sem icones de acao)
const postImagem: Modelo = {
  id: 'post-imagem',
  nome: 'Post com cartao-imagem',
  formatos: ['feed', 'story'],
  campos: [
    { id: 'nome', tipo: 'texto', rotulo: 'Nome', max: 30 },
    { id: 'texto', tipo: 'texto-rico', rotulo: 'Legenda (2 a 4 linhas)', max: 260, linhas: 5 },
    { id: 'inscreve', tipo: 'texto', rotulo: 'Chamada (fim da legenda)', max: 40, padrao: 'Preenche o formulário ↓' },
    ...campoFoto('foto', 'Foto do cartao'),
    { id: 'titulo', tipo: 'texto-rico', rotulo: 'Titulo do cartao', max: 70 },
    { id: 'pilula', tipo: 'texto', rotulo: 'Barra do cartao (CTA)', max: 30 },
    { id: 'fundo', tipo: 'escolha', rotulo: 'Fundo', max: 10, opcoes: [{ v: 'branco', rotulo: 'Branco' }, { v: 'preto', rotulo: 'Preto' }], padrao: 'branco' },
    campoAcento('vermelho'),
  ],
  render(c, x) {
    const escuro = txt(c, 'fundo') === 'preto'
    const css = `${marcas('post-imagem')}
.m-post-imagem{background:var(--bg);color:var(--fg);padding:var(--zt) 0 var(--zb)}
.m-post-imagem .hd{display:flex;align-items:center;gap:2.8u;padding:0 3.6u 2.6u}
.m-post-imagem .av{width:9.6u;height:9.6u;border-radius:50%;background:var(--ac);color:#fff;display:flex;align-items:center;justify-content:center;font-size:4.4u;font-weight:700;flex:none}
.m-post-imagem .nm{font-size:4u;font-weight:600;line-height:1.2}
.m-post-imagem .card{position:relative;flex:1 1 auto;min-height:40u;overflow:hidden;background:#222;display:flex;flex-direction:column;justify-content:flex-end;gap:3u;padding:5u 5u 0}
.m-post-imagem .card>*{position:relative}
.m-post-imagem .card>img.bg{position:absolute}
.m-post-imagem .card .gr{position:absolute;inset:0;background:linear-gradient(rgba(0,0,0,.08) 20%,rgba(0,0,0,.82))}
.m-post-imagem .ct{font-size:7u;font-weight:900;line-height:1.06;letter-spacing:-.02em;color:#fff;text-transform:uppercase;padding-bottom:3.4u}
.m-post-imagem .ct .chip{background:#fff;color:#111}
.m-post-imagem .pl{margin:0 -5u;background:var(--yel);color:#0E0E0E;padding:2.6u 0 2.7u;font-size:4.2u;font-weight:900;text-transform:uppercase;letter-spacing:.01em;display:flex;align-items:center;justify-content:center;gap:1.6u;white-space:nowrap}
.m-post-imagem .pl svg{width:4.2u;height:4.2u}
.m-post-imagem .cp{padding:3.4u 3.6u 0;font-size:4.1u;font-weight:400;line-height:1.34}
.m-post-imagem .cp b{font-weight:700}
.m-post-imagem .cp .ins{display:block;margin-top:1.6u;font-weight:600}
`
    const nome = txt(c, 'nome')
    const ins = txt(c, 'inscreve') ? `<span class="ins" data-box>${esc(txt(c, 'inscreve'))}</span>` : ''
    const pl = txt(c, 'pilula') ? D('pl', esc(txt(c, 'pilula')) + ICO.arrow) : ''
    const corpo = `<div class="hd"><div class="av">${esc(nome.slice(0, 1).toUpperCase())}</div><div class="nm" data-box>${esc(nome)}</div></div><div class="card">${fotoImg(c, 'foto', x, 'bg')}<div class="gr" data-bleed></div>${D('ct', rico(txt(c, 'titulo')))}${pl}</div><div class="cp"><div data-box><b>${esc(nome)}</b> ${rico(txt(c, 'texto'))}</div>${ins}</div>`
    const vars = escuro ? `--bg:#000;--fg:#F5F5F5` : `--bg:#fff;--fg:#262626`
    return pagina('post-imagem', x, css, corpo, `data-ac="${txt(c, 'acento') || 'vermelho'}"`, `${vars};--ac:${acento(c)}`)
  },
}

import { criarVencedores } from './vencedores'
const VENCEDORES: Modelo[] = criarVencedores({ txt, lst, D, fotoImg, campoFoto, ICO, pagina, esc, rico })
/** Cada modelo sai com etiquetas data-campo e o layout (campos._layout) aplicado: igual no preview do Create e no PNG exportado. */
const comEditor = (m: Modelo): Modelo => ({ ...m, render: (c, x) => aplicarEditor(m.render(c, x), c, m.campos) })
export const MODELOS: Modelo[] = [vencedorCor, perguntaSeca, muro, cena, checklist, storyPergunta, postTweet, chat, storyLegendas, postImagem, ...VENCEDORES].map(comEditor)
export const IDS_VENCEDORES: ReadonlySet<string> = new Set(VENCEDORES.map((m) => m.id))
export const modeloPorId = (id: string): Modelo | undefined => MODELOS.find((m) => m.id === id)

/** Nomes de fotos usados pelos campos de um criativo (para o renderer/main as carregarem). */
export function fotosUsadas(m: Modelo, c: CamposCriativo): string[] {
  return m.campos.filter((f) => f.tipo === 'foto').map((f) => txt(c, f.id)).filter(Boolean)
}
/** Valores por omissao dos campos de um modelo. */
export function camposPorOmissao(m: Modelo): CamposCriativo {
  return Object.fromEntries(m.campos.map((f) => [f.id, f.padrao ?? (f.tipo === 'lista' ? [] : '')]))
}
/** Texto lido pelo filtro: campos de texto, sem marcacao (aplicada pelo chamador). */
export function camposDeTexto(m: Modelo): Campo[] {
  return m.campos.filter((f) => f.tipo === 'texto' || f.tipo === 'texto-rico' || f.tipo === 'lista')
}
export const textoDoCampo = txt

/**
 * Medicao de layout, avaliada DENTRO da pagina renderizada. Devolve problemas: elementos fora do quadro,
 * caixas de texto cortadas (scrollHeight/Width > client) e, em stories, texto nas zonas seguras (topo 250 / fundo 350).
 */
export function medirLayout(document: Document): string[] {

  const ad = document.querySelector('.ad') as HTMLElement; const r = ad.getBoundingClientRect(); const out: string[] = [];
  const nome = (el: Element): string => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '');
  if (ad.scrollHeight > ad.clientHeight + 1) out.push('ad-scroll ' + ad.scrollHeight + '>' + ad.clientHeight);
  const story = ad.dataset.story === '1';
  ad.querySelectorAll('*').forEach((el) => {
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') return;
    const b = el.getBoundingClientRect(); if (!b.width && !b.height) return;
    const bleed = el.hasAttribute('data-bleed') || el.closest('[data-bleed]');
    if (!bleed && (b.right > r.right + 1 || b.bottom > r.bottom + 1 || b.left < r.left - 1 || b.top < r.top - 1)) out.push('fora ' + nome(el) + ' ' + Math.round(b.top) + '-' + Math.round(b.bottom));
    const tol = parseFloat(getComputedStyle(el).fontSize) * 0.15 + 2;
    if (el.hasAttribute('data-box') && (el.scrollHeight > el.clientHeight + tol || el.scrollWidth > el.clientWidth + 2)) out.push('corte ' + nome(el) + ' ' + el.scrollWidth + 'x' + el.scrollHeight + ' em ' + el.clientWidth + 'x' + el.clientHeight);
    if (story && el.hasAttribute('data-safe') && (b.top < 250 - 1 || b.bottom > r.height - 350 + 1)) out.push('zona-segura ' + nome(el) + ' ' + Math.round(b.top) + '-' + Math.round(b.bottom));
    // Texto escondido por um pai que recorta (ex.: titulo maior que o cartao com overflow hidden): dentro do quadro, mas cortado.
    if ([...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim())) {
      for (let p = el.parentElement; p && p !== ad; p = p.parentElement) {
        if (getComputedStyle(p).overflow === 'visible') continue;
        const c = p.getBoundingClientRect();
        if (b.top < c.top - 1 || b.bottom > c.bottom + 1 || b.left < c.left - 1 || b.right > c.right + 1) out.push('recortado ' + nome(el) + ' em ' + nome(p) + ' ' + Math.round(b.top) + '-' + Math.round(b.bottom) + ' vs ' + Math.round(c.top) + '-' + Math.round(c.bottom));
        break;
      }
    }
  });
  const caixas = [...ad.querySelectorAll('[data-box]')].filter((e) => !e.querySelector('[data-box]'));
  for (let i = 0; i < caixas.length; i++) for (let j = i + 1; j < caixas.length; j++) {
    const x = caixas[i] as Element; const y = caixas[j] as Element
    const a = x.getBoundingClientRect(); const b = y.getBoundingClientRect();
    if (a.width && b.width && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2 && !x.contains(y) && !y.contains(x)) out.push('sobrepoe ' + nome(x) + ' x ' + nome(y));
  }
  return out;
}
/** A mesma funcao, como texto, para correr dentro da pagina renderizada (Electron). Nao usar eval no renderer: a CSP proibe. */
export const MEDIR_JS = `(${medirLayout.toString()})(document)`

/**
 * Linhas de texto medidas na pagina renderizada (Range.getClientRects por palavra). Falha se:
 *  (a) uma linha de um bloco com 3+ palavras e varias linhas tem uma so palavra (orfa/viuva);
 *  (b) um numero fica separado da unidade ("200" / "mil", "por" / "ano");
 *  (c) um destaque (mark, chip, pilula de legenda) de ate 3 palavras parte-se por duas linhas.
 */
export function medirLinhas(document: Document): string[] {
  const out: string[] = []
  const ad = document.querySelector('.ad') as HTMLElement
  const caixas = [...ad.querySelectorAll('[data-box]')].filter((e) => !e.querySelector('[data-box]'))
  for (const el of caixas) {
    const words: Array<{ w: string; r: DOMRect }> = []
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let n: Node | null = tw.nextNode()
    while (n) {
      const t = n as Text
      if (!(t.parentElement && t.parentElement.closest('.hr,svg'))) {
        const re = /[^\s ]+/g
        let m: RegExpExecArray | null = re.exec(t.data)
        while (m) {
          const rg = document.createRange()
          rg.setStart(t, m.index)
          rg.setEnd(t, m.index + m[0].length)
          const r = rg.getClientRects()[0]
          if (r) words.push({ w: m[0], r })
          m = re.exec(t.data)
        }
      }
      n = tw.nextNode()
    }
    if (!words.length) continue
    const linhas: Array<Array<{ w: string; r: DOMRect }>> = []
    for (const x of words) {
      const l = linhas[linhas.length - 1]
      const p = l ? (l[l.length - 1] as { w: string; r: DOMRect }) : undefined
      if (l && p && Math.abs(x.r.top + x.r.height / 2 - (p.r.top + p.r.height / 2)) < Math.min(x.r.height, p.r.height) * 0.5) l.push(x)
      else linhas.push([x])
    }
    const nome = el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]
    const palavras = (l: Array<{ w: string }>): number => l.filter((x) => /[\p{L}\p{N}]/u.test(x.w)).length
    const total = linhas.reduce((a, l) => a + palavras(l), 0)
    // titulos e frase-chave em corpo grande (.a .h .barra .s2) podem ter uma palavra por linha por desenho; corpo, caixas e pilulas nao
    const display = el.matches('.a,.h,.barra,.s2,.nicho')
    if (!display && linhas.length > 1 && total >= 3 && linhas.some((l) => palavras(l) > 1))
      for (const l of linhas) if (palavras(l) === 1) out.push('orfa ' + nome + ' "' + l.map((x) => x.w).join(' ') + '"')
    for (let i = 0; i < words.length - 1; i++) {
      const a = words[i] as { w: string; r: DOMRect }
      const b = words[i + 1] as { w: string; r: DOMRect }
      const unidade = /^\d[\d.,]*$/.test(a.w) && /^(mil|€|%|anos?|dias?|meses|mês|horas?|sessões)/.test(b.w)
      const porAno = a.w === 'por' && /^ano/.test(b.w)
      if ((unidade || porAno) && Math.abs(a.r.top - b.r.top) > a.r.height * 0.5) out.push('separado ' + nome + ' "' + a.w + ' ' + b.w + '"')
    }
    for (const sp of [...el.querySelectorAll('mark,.chip,.lg span')]) {
      const k = (sp.textContent ?? '').trim().split(/\s+/).length
      if (k <= 3 && sp.getClientRects().length > 1) out.push('destaque-partido ' + nome + ' "' + (sp.textContent ?? '').trim() + '"')
    }
  }
  return out
}
export const MEDIR_LINHAS_JS = `(${medirLinhas.toString()})(document)`
