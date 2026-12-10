/**
 * Storyboard (Engenharia reversa): um vídeo de referência (link ou análise) ou planos soltos viram cartões num quadro livre.
 * Cada quadro vive numa pasta própria (board.json + frames .jpg), fora da base de dados.
 */

export type Bloco = 'hook' | 'meio' | 'cta'
export const BLOCOS: Bloco[] = ['hook', 'meio', 'cta']
export const NOME_BLOCO: Record<Bloco, string> = { hook: 'Hook', meio: 'Desenvolvimento', cta: 'CTA' }

export interface Plano {
  id: string
  /** Ordem (1, 2, 3…). */
  n: number
  inicio: number
  fim: number
  /** Ficheiros .jpg dentro da pasta do quadro: [início, meio, fim] (pode ter só 1). */
  frames: string[]
  fala: string
  textoEcra: string
  plano: string
  movimento: string
  luz: string
  som: string
  /** Só nos quadros adaptados: o que filmar neste plano. */
  filmar: string
  nota: string
  bloco: Bloco
  x: number
  y: number
}

export interface NotaQuadro {
  id: string
  texto: string
  x: number
  y: number
}

export type OrigemStoryboard = 'link' | 'analise' | 'planos' | 'adaptado'
export type EstadoStoryboard = 'a-preparar' | 'pronto' | 'erro'

export interface Storyboard {
  id: string
  nome: string
  origem: OrigemStoryboard
  /** Link ou análise de origem. */
  fonte: string
  /** Quadros adaptados: de que quadro e para quem. */
  baseId: string | null
  para: string | null
  duracao: number
  planos: Plano[]
  notas: NotaQuadro[]
  estado: EstadoStoryboard
  passo: string
  erro: string | null
  criadoEm: string
}

export interface ResumoStoryboard {
  id: string
  nome: string
  origem: OrigemStoryboard
  estado: EstadoStoryboard
  passo: string
  nPlanos: number
  duracao: number
  capa: string | null
  para: string | null
  criadoEm: string
}

export interface AnaliseVideoStoryboard {
  id: number
  nome: string
  alvo: string
  temPlanos: boolean
}

export type EventoStoryboard = { tipo: 'mudou'; resumo: ResumoStoryboard }

export interface ApiStoryboard {
  storyboard: {
    listar(): Promise<ResumoStoryboard[]>
    abrir(id: string): Promise<Storyboard | null>
    /** Link de reel, TikTok, Short ou YouTube. */
    deLink(url: string): Promise<ResumoStoryboard>
    /** Uma análise de vídeo já feita na Engenharia reversa. */
    deAnalise(analiseId: number): Promise<ResumoStoryboard>
    /** Ficheiros (vídeos e imagens) arrastados ou escolhidos; null = abrir a janela de escolha. */
    dePlanos(ficheiros: string[] | null, nome: string): Promise<ResumoStoryboard | null>
    analises(): Promise<AnaliseVideoStoryboard[]>
    guardar(s: Storyboard): Promise<void>
    adaptar(id: string, para: string, briefing: string): Promise<ResumoStoryboard>
    apagar(id: string): Promise<void>
    exportar(id: string, formato: 'png' | 'pdf'): Promise<string | null>
    /** Pasta com board.json, frames e um pedido pronto a colar no Claude (Figma MCP). */
    paraFigma(id: string): Promise<string>
    textoGuiao(id: string): Promise<string>
    caminhoDe(f: File): string
    aoEvento(cb: (e: EventoStoryboard) => void): () => void
  }
}

/** URL de um frame para o renderer (protocolo elite-sb, só ficheiros da pasta do quadro). */
export const urlFrame = (boardId: string, ficheiro: string): string => `elite-sb://f/${encodeURIComponent(boardId)}/${encodeURIComponent(ficheiro)}`

// ── Geometria do quadro ─────────────────────────────────────────────────────────────────────────

export const CARTAO_W = 330
export const CARTAO_H = 200
export const GAP_X = 46
export const GAP_Y = 34
export const POR_LINHA = 4
export const PAD_GRUPO = 22
export const TOPO_GRUPO = 52
export const ENTRE_GRUPOS = 46

/** Arruma os planos por bloco (Hook / Desenvolvimento / CTA), em linhas de POR_LINHA. Devolve cópias. */
export function arrumar(planos: Plano[]): Plano[] {
  const ord = [...planos].sort((a, b) => a.n - b.n)
  const out: Plano[] = []
  let y = 0
  for (const b of BLOCOS) {
    const doBloco = ord.filter((p) => p.bloco === b)
    if (!doBloco.length) continue
    const y0 = y + TOPO_GRUPO
    doBloco.forEach((p, i) => {
      out.push({ ...p, x: PAD_GRUPO + (i % POR_LINHA) * (CARTAO_W + GAP_X), y: y0 + Math.floor(i / POR_LINHA) * (CARTAO_H + GAP_Y) })
    })
    const linhas = Math.ceil(doBloco.length / POR_LINHA)
    y = y0 + linhas * CARTAO_H + (linhas - 1) * GAP_Y + PAD_GRUPO + ENTRE_GRUPOS
  }
  return out.sort((a, b) => a.n - b.n)
}

/** Bloco por omissão: começa nos 3 primeiros segundos = Hook; últimos 15 % (mín. 1 plano) = CTA. */
export function blocoPorOmissao(p: { inicio: number; n: number }, total: number, nPlanos: number): Bloco {
  if (p.inicio < 3 || p.n === 1) return 'hook'
  if (p.n === nPlanos || (total > 0 && p.inicio >= total * 0.85)) return 'cta'
  return 'meio'
}

export const tempo = (s: number): string => {
  const m = Math.floor(s / 60)
  const r = s - m * 60
  return `${m}:${r.toFixed(1).padStart(4, '0')}`
}

/** Texto do storyboard para os Guiões e para copiar. */
export function textoDoStoryboard(s: Storyboard): string {
  const linhas = [`STORYBOARD: ${s.nome}${s.para ? ` (para ${s.para})` : ''} · ${s.planos.length} planos · ${Math.round(s.duracao)} s`, '']
  for (const b of BLOCOS) {
    const ps = s.planos.filter((p) => p.bloco === b).sort((x, y) => x.n - y.n)
    if (!ps.length) continue
    linhas.push(`## ${NOME_BLOCO[b]}`)
    for (const p of ps) {
      const det = [p.plano, p.movimento, p.luz, p.som].filter(Boolean).join(' · ')
      linhas.push(`P${String(p.n).padStart(2, '0')} ${tempo(p.inicio)} (${(p.fim - p.inicio).toFixed(1)} s)${det ? ` — ${det}` : ''}`)
      if (p.filmar) linhas.push(`  Filmar: ${p.filmar}`)
      if (p.fala) linhas.push(`  Fala: "${p.fala}"`)
      if (p.textoEcra) linhas.push(`  Texto no ecrã: ${p.textoEcra}`)
      if (p.nota) linhas.push(`  Nota: ${p.nota}`)
    }
    linhas.push('')
  }
  return linhas.join('\n').trim()
}
