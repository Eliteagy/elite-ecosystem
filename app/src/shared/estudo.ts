/**
 * Engenharia reversa → Estudo. O Gemini vê cada vídeo analisado (frames + áudio) e devolve uma ficha em JSON;
 * o Claude junta as fichas em padrões, lições e regras. As regras ativas entram nos prompts de Guiões,
 * Storyboard e Ganchos.
 */

export const CATEGORIAS_ESTUDO = ['ganchos', 'estrutura', 'ritmo', 'legendas', 'som', 'visual', 'cta'] as const
export type CategoriaEstudo = (typeof CATEGORIAS_ESTUDO)[number]
export const NOME_CATEGORIA: Record<CategoriaEstudo, string> = {
  ganchos: 'Ganchos',
  estrutura: 'Estrutura',
  ritmo: 'Ritmo e cortes',
  legendas: 'Legendas',
  som: 'Som e música',
  visual: 'Visual e cor',
  cta: 'CTA',
}

export const ALVOS_REGRA = ['guioes', 'storyboard', 'criativos'] as const
export type AlvoRegra = (typeof ALVOS_REGRA)[number]
export const NOME_ALVO: Record<AlvoRegra, string> = { guioes: 'Guiões', storyboard: 'Storyboard', criativos: 'Ganchos e criativos' }

/** O que o Gemini devolve para um vídeo. */
export interface FichaVideo {
  resumo: string
  gancho: { texto: string; tipo: string; ateSeg: number }
  blocos: Array<{ inicioSeg: number; fimSeg: number; nome: string; descricao: string }>
  cortesPorMinuto: number
  legendas: string
  som: string
  visual: string
  cta: string
  porqueFunciona: string
  licoes: Array<{ titulo: string; porque: string; segundo: number }>
  categorias: CategoriaEstudo[]
}

export interface ExemploEstudo {
  analiseId: number
  segundo: number
  nome: string
  /** data:image/jpeg (frame mais perto do segundo) ou '' */
  img: string
}

export interface PadraoEstudo {
  id: number
  categoria: CategoriaEstudo
  titulo: string
  como: string
  frequencia: number
  exemplos: ExemploEstudo[]
}

export interface LicaoEstudo {
  id: number
  titulo: string
  porque: string
  exemplo: ExemploEstudo | null
  aprendida: boolean
}

export interface RegraEstudo {
  id: number
  texto: string
  alvo: AlvoRegra
  ativa: boolean
  suporte: number
}

export type EstadoVideoEstudo = 'fila' | 'a-estudar' | 'pronto' | 'erro'

export interface VideoEstudo {
  analiseId: number
  nome: string
  estado: EstadoVideoEstudo
  erro: string | null
  img: string
}

export interface DetalheEstudo {
  analiseId: number
  nome: string
  alvo: string
  /** elite-rev://video/<id> quando o ficheiro existe */
  video: string | null
  ficha: FichaVideo
  frames: Array<{ segundo: number; img: string }>
}

export interface EstadoEstudo {
  total: number
  estudados: number
  naFila: number
  erros: number
  pausado: boolean
  /** nome do vídeo a ser estudado agora */
  atual: string | null
  /** segundos estimados até acabar a fila */
  etaSeg: number | null
  aSintetizar: boolean
  ultimaSintese: string | null
  /** aviso para o dono (falta a chave, quota, Claude sem sessão…) */
  aviso: string | null
}

export type EventoEstudo = { tipo: 'estado'; estado: EstadoEstudo }

export interface ApiEstudo {
  estudo: {
    estado(): Promise<EstadoEstudo>
    padroes(): Promise<PadraoEstudo[]>
    licoes(): Promise<LicaoEstudo[]>
    regras(): Promise<RegraEstudo[]>
    videos(): Promise<VideoEstudo[]>
    detalhe(analiseId: number): Promise<DetalheEstudo | null>
    pausar(pausado: boolean): Promise<EstadoEstudo>
    /** Junta já as fichas em padrões, lições e regras (Claude). */
    sintetizar(): Promise<EstadoEstudo>
    reestudar(analiseId: number): Promise<EstadoEstudo>
    marcarLicao(id: number, aprendida: boolean): Promise<void>
    ativarRegra(id: number, ativa: boolean): Promise<void>
    aoEvento(cb: (e: EventoEstudo) => void): () => void
  }
}

// ── Funções puras (main e testes) ─────────────────────────────────────────────────────────────

const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, max) : '')
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const ehCategoria = (v: unknown): v is CategoriaEstudo => typeof v === 'string' && (CATEGORIAS_ESTUDO as readonly string[]).includes(v)
export const ehAlvo = (v: unknown): v is AlvoRegra => typeof v === 'string' && (ALVOS_REGRA as readonly string[]).includes(v)

/** Normaliza a ficha do Gemini: corta textos, limita listas, descarta categorias desconhecidas. Nunca inventa. */
export function limparFicha(bruto: unknown, duracao: number): FichaVideo {
  const o = (bruto && typeof bruto === 'object' ? bruto : {}) as Record<string, unknown>
  const g = (o.gancho && typeof o.gancho === 'object' ? o.gancho : {}) as Record<string, unknown>
  const seg = (v: unknown): number => Math.max(0, Math.min(duracao || 1e6, num(v)))
  const blocos = (Array.isArray(o.blocos) ? o.blocos : []).slice(0, 12).map((b) => {
    const x = (b ?? {}) as Record<string, unknown>
    return { inicioSeg: seg(x.inicioSeg), fimSeg: seg(x.fimSeg), nome: txt(x.nome, 60), descricao: txt(x.descricao, 300) }
  })
  const licoes = (Array.isArray(o.licoes) ? o.licoes : []).slice(0, 6).map((l) => {
    const x = (l ?? {}) as Record<string, unknown>
    return { titulo: txt(x.titulo, 120), porque: txt(x.porque, 400), segundo: seg(x.segundo) }
  }).filter((l) => l.titulo)
  const categorias = [...new Set((Array.isArray(o.categorias) ? o.categorias : []).filter(ehCategoria))]
  return {
    resumo: txt(o.resumo, 400),
    gancho: { texto: txt(g.texto, 300), tipo: txt(g.tipo, 60), ateSeg: seg(g.ateSeg) },
    blocos,
    cortesPorMinuto: Math.max(0, Math.min(400, num(o.cortesPorMinuto))),
    legendas: txt(o.legendas, 300),
    som: txt(o.som, 300),
    visual: txt(o.visual, 300),
    cta: txt(o.cta, 300),
    porqueFunciona: txt(o.porqueFunciona, 500),
    licoes,
    categorias,
  }
}

/** Momentos (s) para tirar n frames espalhados pelo vídeo, sem o primeiro e o último décimo de segundo. */
export function temposFrames(duracao: number, n: number): number[] {
  if (!(duracao > 0) || n <= 0) return [0]
  const k = Math.max(1, Math.min(n, Math.floor(duracao / 0.75) || 1))
  return Array.from({ length: k }, (_, i) => Math.round(((duracao * (i + 0.5)) / k) * 100) / 100)
}

/** Índice do frame com o momento mais perto de `segundo`. */
export function framePerto(tempos: number[], segundo: number): number {
  let melhor = 0
  for (let i = 1; i < tempos.length; i++) if (Math.abs((tempos[i] ?? 0) - segundo) < Math.abs((tempos[melhor] ?? 0) - segundo)) melhor = i
  return melhor
}

/** Bloco "Padrões aprendidos" para um prompt. Vazio quando não há regras ativas para o alvo. Limite de caracteres. */
export function blocoRegras(regras: Array<Pick<RegraEstudo, 'texto' | 'alvo' | 'ativa'>>, alvo: AlvoRegra, max = 1500): string {
  const linhas: string[] = []
  let tam = 0
  for (const r of regras) {
    if (!r.ativa || r.alvo !== alvo || !r.texto.trim()) continue
    const l = `- ${r.texto.trim()}`
    if (tam + l.length + 1 > max) break
    linhas.push(l)
    tam += l.length + 1
  }
  return linhas.length ? `PADRÕES APRENDIDOS (do estudo dos vídeos de referência; segue-os quando fizer sentido):\n${linhas.join('\n')}` : ''
}
