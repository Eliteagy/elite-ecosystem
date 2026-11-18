/** Elite Ecosystem: tipos partilhados (main + renderer) das Tendências, Guiões virais, CRM e Agent Floor. */

export type FonteTendencia = 'google' | 'youtube' | 'reddit' | 'news' | 'tiktok' | 'web'
export type Geo = 'PT' | 'BR' | 'US' | 'WORLD'

export const FONTES: FonteTendencia[] = ['google', 'youtube', 'reddit', 'news', 'tiktok', 'web']
export const GEOS: Geo[] = ['PT', 'BR', 'US', 'WORLD']
/** Fontes que gastam Gemini (pesquisa Google): só a pedido, nunca ao abrir o ecrã. */
export const FONTES_IA: FonteTendencia[] = ['tiktok', 'web']

export interface Tendencia {
  id: string
  fonte: FonteTendencia
  titulo: string
  /** Linha de contexto (pesquisas, canal, subreddit, jornal...). */
  meta?: string
  /** Sinal de calor dentro da fonte (visualizações, votos, pesquisas). */
  score?: number
  url?: string
  imagem?: string
  publicadoEm?: string
  geo: Geo
}

export interface ResultadoFonte {
  fonte: FonteTendencia
  ok: boolean
  erro?: string
  itens: Tendencia[]
}

export interface PedidoTendencias {
  geo: Geo
  fontes: FonteTendencia[]
  nicho: string
}

export const PLATAFORMAS = ['Reels', 'TikTok', 'Shorts', 'LinkedIn'] as const
export const OBJETIVOS = ['angariar-leads', 'vender'] as const
export const CONSCIENCIA = ['inconsciente', 'consciente-problema', 'consciente-solucao', 'consciente-produto', 'muito-consciente'] as const

export interface PedidoGuiao {
  espacoId: number
  tema: string
  contextoTendencia?: string
  cliente: string
  publico: string
  oferta: string
  tom: string
  nicho: string
  plataforma: (typeof PLATAFORMAS)[number]
  duracaoSeg: number
  objetivo: (typeof OBJETIVOS)[number]
  consciencia: (typeof CONSCIENCIA)[number]
}

export interface ResultadoGuiao {
  /** O script criado na matriz (ganchos × corpos × CTAs), já guardado. */
  scriptId: number
  modelo: string
  /** Frases que o filtro PT-PT ainda bloqueia depois do passe de correção. */
  bloqueiosRestantes: number
  corrigido: boolean
}

export interface EstadoChaves {
  gemini: boolean
  youtube: boolean
  /** Sem cifra do sistema não se guardam chaves. */
  cifraDisponivel: boolean
}

export type ChaveElite = 'gemini' | 'youtube'

/** Anúncio Meta a partir de uma tendência: 3 templates do AdscaleAI, gravados como rascunho na fila Validar. */
export interface PedidoAnuncio {
  espacoId: number
  tema: string
  contextoTendencia?: string
  cliente: string
  nicho: string
  publico: string
  oferta: string
  objetivo: (typeof OBJETIVOS)[number]
}

export interface ResultadoAnuncios {
  criados: Array<{ id: number; codigo: string; modelo: string }>
  modelo: string
  /** Anúncios que o filtro PT-PT ainda bloqueia (ficam para corrigir na Validação). */
  comBloqueios: number
}
