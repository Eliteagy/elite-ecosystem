// "O que os numeros dizem": leitura curta do painel de desempenho, GERADA a partir dos numeros (nunca escrita a mao).
// Pura: so le um PainelMeta. Sem rede, sem Electron. So fala de anuncios (leads vêm de fora da Meta e nunca aparecem aqui).
import type { PainelAnuncio, PainelMeta } from './painel'

export type Severidade = 'funciona' | 'a-travar' | 'a-ver'
export type TipoAnuncio = 'video' | 'imagem'
export type VizBarras = { tipo: 'barras'; unidade: 'eur' | 'n'; itens: Array<{ rotulo: string; valor: number; bom?: boolean; mau?: boolean }>; nota?: string }
export type VizEstados = { tipo: 'estados'; itens: Array<{ rotulo: string; estado: string }> }
export interface Achado {
  id: 'cpc-formato' | 'cpm-formato' | 'melhor-parado' | 'campanha-vazia' | 'publico-caro' | 'cedo'
  severidade: Severidade
  titulo: string
  numeroGrande: string
  numeroSub: string
  viz: VizBarras | VizEstados
  fazer: string
}
export interface Leitura {
  titulo: string
  achados: Achado[]
}
/** Um anuncio "achatado" (campanha > conjunto > anuncio), com os rácios ja calculados. */
export interface AnuncioPlano {
  id: string
  nome: string
  curto: string
  tipo: TipoAnuncio
  estado: string
  campanhaId: string
  gasto: number
  impressoes: number
  cliquesLink: number
  cpc: number | null
  cpm: number | null
  /** % de quem viu e clicou no link. */
  ctr: number
}

const MAX_CARTOES = 3
const MIN_CLIQUES_MELHOR = 10
const MIN_CLIQUES_TOTAL = 30
const FATOR_CPC_CARO = 3
const FATOR_CPM_CARO = 3
const CPM_CARO_SOZINHO = 20
const FATOR_FORMATO_MIN = 1.5

/** Euro em pt-PT com espaço normal (nunca NBSP), ex.: "0,22 €". */
export function eur(v: number): string {
  return v.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\s/g, ' ')
}
/** Nome longo da Meta ("AD01 | STATIC | 4:5 | ...") -> a parte antes do primeiro " | ". */
export function nomeCurto(n: string): string {
  const i = n.indexOf(' | ')
  return (i > 0 ? n.slice(0, i) : n).trim()
}
const vezes = (r: number): string => `${Math.round(r)}×`
const estadoDe = (a: { estadoEfetivo: string | null; estado: string | null }): string => a.estadoEfetivo ?? a.estado ?? ''

export function anunciosDoPainel(p: PainelMeta): AnuncioPlano[] {
  const out: AnuncioPlano[] = []
  for (const c of p.campanhas) for (const j of c.conjuntos) for (const a of j.anuncios) out.push(plano(a, c.id))
  return out
}
function plano(a: PainelAnuncio, campanhaId: string): AnuncioPlano {
  const t = a.totais
  return {
    id: a.id,
    nome: a.nome,
    curto: nomeCurto(a.nome) || a.nome,
    tipo: a.criativo.tipo === 'VIDEO' ? 'video' : 'imagem',
    estado: estadoDe(a),
    campanhaId,
    gasto: t.gasto,
    impressoes: t.impressoes,
    cliquesLink: t.cliquesLink,
    cpc: t.cliquesLink > 0 ? t.gasto / t.cliquesLink : null,
    cpm: t.impressoes > 0 ? (t.gasto / t.impressoes) * 1000 : null,
    ctr: t.impressoes > 0 ? (100 * t.cliquesLink) / t.impressoes : 0,
  }
}

const soma = (xs: number[]): number => xs.reduce((s, x) => s + x, 0)
/** No maximo 4 barras: as 3 melhores e a pior (a lista chega ordenada do melhor para o pior). */
function cortar<T>(xs: T[]): T[] {
  return xs.length <= 4 ? xs : [...xs.slice(0, 3), xs[xs.length - 1] as T]
}
const nomeTipo = (t: TipoAnuncio): { artigo: string; nome: string; estatico: string } => (t === 'video' ? { artigo: 'o', nome: 'vídeo', estatico: 'estático' } : { artigo: 'a', nome: 'imagem', estatico: 'vídeo' })

function barras(itens: AnuncioPlano[], valor: (a: AnuncioPlano) => number, ganha: TipoAnuncio, unidade: 'eur', nota: string): VizBarras {
  const ord = [...itens].sort((a, b) => valor(a) - valor(b))
  const pior = ord[ord.length - 1]
  return {
    tipo: 'barras',
    unidade,
    nota,
    itens: cortar(ord).map((a) => ({ rotulo: a.curto, valor: Math.round(valor(a) * 100) / 100, bom: a.tipo === ganha || undefined, mau: (a === pior && a.tipo !== ganha) || undefined })),
  }
}

interface Comparacao {
  ganha: TipoAnuncio
  fator: number
  ganhadores: AnuncioPlano[]
  todos: AnuncioPlano[]
}
/** Video vs imagem: fator = custo (gasto/denominador) do perdedor sobre o do vencedor, somando por tipo (nunca media de medias). */
function comparar(ads: AnuncioPlano[], denom: (a: AnuncioPlano) => number, escala: number): Comparacao | null {
  const vid = ads.filter((a) => a.tipo === 'video')
  const img = ads.filter((a) => a.tipo === 'imagem')
  if (!vid.length || !img.length) return null
  const cv = (soma(vid.map((a) => a.gasto)) / soma(vid.map(denom))) * escala
  const ci = (soma(img.map((a) => a.gasto)) / soma(img.map(denom))) * escala
  if (!Number.isFinite(cv) || !Number.isFinite(ci) || cv <= 0 || ci <= 0) return null
  const ganha: TipoAnuncio = cv < ci ? 'video' : 'imagem'
  const fator = Math.max(cv, ci) / Math.min(cv, ci)
  if (fator < FATOR_FORMATO_MIN) return null
  return { ganha, fator, ganhadores: ganha === 'video' ? vid : img, todos: ads }
}

export function gerarLeitura(p: PainelMeta): Leitura {
  const ads = anunciosDoPainel(p)
  const gastoTotal = p.totais.gasto
  const achados: Achado[] = []
  const flags = { cpc: null as Comparacao | null, parado: false, vazia: 0 }

  // 4. campanha activa sem nenhum anuncio activo
  const vazias = p.campanhas.filter((c) => estadoDe(c) === 'ACTIVE' && !c.conjuntos.some((j) => j.anuncios.some((a) => estadoDe(a) === 'ACTIVE')))
  if (vazias.length) {
    flags.vazia = vazias.length
    const ids = new Set(vazias.map((c) => c.id))
    const dosVazios = ads.filter((a) => ids.has(a.campanhaId))
    const melhor = [...dosVazios].filter((a) => a.cpc != null).sort((a, b) => (a.cpc as number) - (b.cpc as number))[0] ?? dosVazios[0]
    const itens = dosVazios.length ? dosVazios.slice(0, 5).map((a) => ({ rotulo: a.curto, estado: a.estado })) : vazias.slice(0, 5).map((c) => ({ rotulo: nomeCurto(c.nome) || c.nome, estado: estadoDe(c) }))
    achados.push({
      id: 'campanha-vazia',
      severidade: 'a-travar',
      titulo: vazias.length === 1 ? 'Campanha activa, nada no ar' : `${vazias.length} campanhas activas, nada no ar`,
      numeroGrande: '0',
      numeroSub: 'anúncios a correr',
      viz: { tipo: 'estados', itens },
      fazer: melhor ? `Reactivar ${melhor.curto} ou fechar a campanha` : 'Pôr um anúncio no ar ou fechar a campanha',
    })
  }

  // 3. o melhor anuncio nao esta activo e um bem pior esta
  const candidatos = ads.filter((a) => a.cliquesLink >= MIN_CLIQUES_MELHOR && a.cpc != null)
  const melhor = [...candidatos].sort((a, b) => (a.cpc as number) - (b.cpc as number))[0]
  if (melhor && melhor.estado !== 'ACTIVE') {
    const limite = (melhor.cpc as number) * FATOR_CPC_CARO
    const caros = ads
      .filter((a) => a.id !== melhor.id && a.estado === 'ACTIVE' && a.gasto > 0 && (a.cpc != null ? a.cpc >= limite : a.gasto >= limite))
      .sort((a, b) => (b.cpc ?? Infinity) - (a.cpc ?? Infinity))
    if (caros.length) {
      flags.parado = true
      const pior = caros[0] as AnuncioPlano
      achados.push({
        id: 'melhor-parado',
        severidade: 'a-travar',
        titulo: 'O melhor está pausado',
        numeroGrande: String(caros.length),
        numeroSub: caros.length === 1 ? 'anúncio caro activo' : 'anúncios caros activos',
        viz: {
          tipo: 'estados',
          itens: [melhor, ...caros.slice(0, 3)].map((a) => ({ rotulo: `${a.curto} · ${a.cpc != null ? eur(a.cpc) : 'sem cliques'}`, estado: a.estado })),
        },
        fazer: `Reactivar ${melhor.curto}, pausar ${pior.curto}`,
      })
    }
  }

  // 1. custo por clique no link: video vs imagem
  const cmpCpc = comparar(ads.filter((a) => a.cliquesLink > 0), (a) => a.cliquesLink, 1)
  if (cmpCpc) {
    flags.cpc = cmpCpc
    const g = nomeTipo(cmpCpc.ganha)
    const campeao = [...cmpCpc.ganhadores].sort((a, b) => (a.cpc as number) - (b.cpc as number))[0] as AnuncioPlano
    achados.push({
      id: 'cpc-formato',
      severidade: 'funciona',
      titulo: `Cada clique custa ${vezes(cmpCpc.fator)} menos n${g.artigo} ${g.nome}`,
      numeroGrande: eur(campeao.cpc as number),
      numeroSub: `por clique no melhor ${g.nome}`,
      viz: barras(cmpCpc.todos, (a) => a.cpc as number, cmpCpc.ganha, 'eur', '€ por clique no link'),
      fazer: cmpCpc.ganha === 'video' ? 'Fazer mais vídeos neste formato' : 'Fazer mais anúncios de imagem como este',
    })
  }

  // 2. custo por 1.000 pessoas: video vs imagem
  const cmpCpm = comparar(ads.filter((a) => a.impressoes > 0 && a.gasto > 0), (a) => a.impressoes / 1000, 1)
  if (cmpCpm) {
    const g = nomeTipo(cmpCpm.ganha)
    achados.push({
      id: 'cpm-formato',
      severidade: 'funciona',
      titulo: `${cmpCpm.ganha === 'video' ? 'O vídeo chega' : 'A imagem chega'} ${vezes(cmpCpm.fator)} mais ${cmpCpm.ganha === 'video' ? 'barato' : 'barata'}`,
      numeroGrande: vezes(cmpCpm.fator),
      numeroSub: 'mais pessoas pelo mesmo €',
      viz: barras(cmpCpm.todos, (a) => a.cpm as number, cmpCpm.ganha, 'eur', '€ por 1.000 pessoas'),
      fazer: `Pôr o orçamento n${g.artigo} ${g.nome}`,
    })
  }

  // 5. publico caro (custo por 1.000 pessoas)
  const comCpm = ads.filter((a) => a.gasto > 0 && a.cpm != null).sort((a, b) => (a.cpm as number) - (b.cpm as number))
  const caro = comCpm[comCpm.length - 1]
  if (caro && (comCpm.length >= 2 ? (caro.cpm as number) >= (comCpm[0]!.cpm as number) * FATOR_CPM_CARO : (caro.cpm as number) >= CPM_CARO_SOZINHO)) {
    achados.push({
      id: 'publico-caro',
      severidade: 'a-ver',
      titulo: 'Público caro',
      numeroGrande: eur(caro.cpm as number),
      numeroSub: 'por 1.000 pessoas',
      viz: {
        tipo: 'barras',
        unidade: 'eur',
        nota: '€ por 1.000 pessoas',
        itens: cortar(comCpm).map((a) => ({ rotulo: a.curto, valor: Math.round((a.cpm as number) * 100) / 100, bom: (comCpm.length >= 2 && a === comCpm[0]) || undefined, mau: a === caro || undefined })),
      },
      fazer: 'Testar um público mais largo',
    })
  }

  // 6. pouca amostra
  const cl = p.totais.cliquesLink
  if (gastoTotal > 0 && cl < MIN_CLIQUES_TOTAL) {
    achados.push({
      id: 'cedo',
      severidade: 'a-ver',
      titulo: 'Ainda cedo para julgar',
      numeroGrande: String(cl),
      numeroSub: `de ${MIN_CLIQUES_TOTAL} cliques no link para decidir`,
      viz: { tipo: 'barras', unidade: 'n', itens: [{ rotulo: 'Cliques no link', valor: cl }, { rotulo: 'Para decidir', valor: MIN_CLIQUES_TOTAL }] },
      fazer: `Deixar correr até ${MIN_CLIQUES_TOTAL} cliques antes de mexer`,
    })
  }

  const rank: Record<Severidade, number> = { 'a-travar': 0, funciona: 1, 'a-ver': 2 }
  const ordenados = achados.map((a, i) => ({ a, i })).sort((x, y) => rank[x.a.severidade] - rank[y.a.severidade] || x.i - y.i).map((x) => x.a)
  return { titulo: tituloDe(gastoTotal, flags, achados), achados: ordenados.slice(0, MAX_CARTOES) }
}

function tituloDe(gasto: number, f: { cpc: Comparacao | null; parado: boolean; vazia: number }, achados: Achado[]): string {
  if (gasto <= 0) return 'Ainda sem anúncios no ar.'
  const tem = (id: Achado['id']): boolean => achados.some((a) => a.id === id)
  if (f.vazia) return `${achados.find((a) => a.id === 'campanha-vazia')!.titulo}.`
  if (f.cpc && f.parado) {
    const g = nomeTipo(f.cpc.ganha)
    return `${g.artigo === 'o' ? 'O' : 'A'} ${g.nome} ganha. O ${g.estatico} está no ar.`
  }
  if (f.parado) return 'O melhor anúncio está parado.'
  if (f.cpc) {
    const g = nomeTipo(f.cpc.ganha)
    return `${g.artigo === 'o' ? 'O' : 'A'} ${g.nome} ganha.`
  }
  if (tem('cpm-formato')) return `${achados.find((a) => a.id === 'cpm-formato')!.titulo.startsWith('O vídeo') ? 'O vídeo' : 'A imagem'} ganha.`
  if (tem('publico-caro')) return 'Público caro.'
  if (tem('cedo')) return 'Ainda cedo para julgar.'
  return 'Sem alertas por agora.'
}
