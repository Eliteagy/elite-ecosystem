/**
 * Agência → Chamadas → Gravar chamada. O ecrã, o som do PC (o cliente) e o microfone (o Gui) gravam-se em
 * ficheiros separados; o Whisper transcreve cada pista no PC e a transcrição já sai com "Gui" e "Cliente".
 * Aqui só o que é puro (tipos, validação, junção das falas), para os testes e para o main.
 */

import type { ContactoCrm } from './chamadas'

export type Faixa = 'video' | 'mic' | 'sistema'
export const FAIXAS: readonly Faixa[] = ['video', 'mic', 'sistema']

export interface FonteGravacao {
  id: string
  nome: string
  tipo: 'ecra' | 'janela'
  /** PNG em data: URL, pequeno (para escolher). */
  miniatura: string
}

/** Nota escrita (texto) ou momento marcado (texto null), em segundos de gravação. */
export interface MarcaGravacao {
  t: number
  texto: string | null
}

export interface SegmentoFala {
  de: number
  ate: number
  quem: 'gui' | 'cliente'
  texto: string
}

export type EstadoGravacao = 'a gravar' | 'a transcrever' | 'pronta' | 'erro'

export interface GravacaoInfo {
  estado: EstadoGravacao
  progresso: number | null
  erro: string | null
  marcas: MarcaGravacao[]
  falas: SegmentoFala[]
  temVideo: boolean
}

export interface PedidoGravacao {
  fonteId: string
  titulo: string
  contacto: ContactoCrm | null
}

export interface SessaoGravacao {
  id: number
  titulo: string
  contacto: ContactoCrm | null
  inicio: string
}

export type ComandoBarra = 'nota' | 'momento' | 'parar'

export interface ApiGravador {
  gravador: {
    fontes(): Promise<FonteGravacao[]>
    iniciar(p: PedidoGravacao): Promise<SessaoGravacao>
    /** Gravação em curso (para o ecrã das Chamadas mostrar "A gravar"). */
    atual(): Promise<SessaoGravacao | null>
    /** Pede à barra que pare (o botão Parar do ecrã das Chamadas). */
    pedirParar(): Promise<void>
    abrirPasta(id: number): Promise<void>
    // ---- só a barra (janela própria, escondida da gravação) ----
    sessao(): Promise<SessaoGravacao>
    pedaco(faixa: Faixa, dados: Uint8Array): Promise<void>
    marca(m: MarcaGravacao): Promise<void>
    parar(segundos: number): Promise<void>
    cancelar(): Promise<void>
    expandir(aberta: boolean): Promise<void>
    aoComando(cb: (c: ComandoBarra) => void): () => void
  }
}

export const MAX_PEDACO = 32 * 1024 * 1024
export const MAX_GRAVACAO = 12 * 1024 * 1024 * 1024
export const MAX_SEGUNDOS = 4 * 3600
export const MAX_MARCAS = 500

export const mmss = (s: number): string => {
  const t = Math.max(0, Math.floor(s))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const ss = String(t % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`
}

export function validarMarca(v: unknown): MarcaGravacao {
  const o = (v ?? {}) as Record<string, unknown>
  const t = Number(o['t'])
  if (!Number.isFinite(t) || t < 0 || t > MAX_SEGUNDOS) throw new Error('Tempo da nota inválido.')
  const x = o['texto']
  if (x !== null && typeof x !== 'string') throw new Error('Nota inválida.')
  const texto = typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, 500) : null
  if (typeof x === 'string' && !texto) throw new Error('A nota está vazia.')
  return { t: Math.round(t * 10) / 10, texto }
}

export function validarPedido(v: unknown): Omit<PedidoGravacao, 'contacto'> & { contacto: unknown } {
  const o = (v ?? {}) as Record<string, unknown>
  const fonteId = o['fonteId']
  // ids do desktopCapturer: "screen:0:0" ou "window:12345:0"
  if (typeof fonteId !== 'string' || !/^(screen|window):\d+:\d+$/.test(fonteId)) throw new Error('Escolhe o ecrã ou a janela a gravar.')
  const titulo = typeof o['titulo'] === 'string' ? o['titulo'].replace(/\s+/g, ' ').trim().slice(0, 200) : ''
  return { fonteId, titulo: titulo || 'Chamada gravada', contacto: o['contacto'] ?? null }
}

const palavras = (t: string): Set<string> =>
  new Set(
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length > 2),
  )

/** Quanto dois textos partilham (0 a 1), pelas palavras de 3+ letras. */
export function parecenca(a: string, b: string): number {
  const x = palavras(a)
  const y = palavras(b)
  if (!x.size || !y.size) return 0
  let comuns = 0
  for (const p of x) if (y.has(p)) comuns++
  return comuns / Math.min(x.size, y.size)
}

type Bruto = { de: number; ate: number; texto: string }

/**
 * Junta as duas pistas por ordem de tempo. Sem auscultadores, a voz do cliente sai pelas colunas e entra
 * também no microfone: uma fala do "Gui" que se sobrepõe no tempo a uma do cliente com quase as mesmas
 * palavras é eco, e sai.
 */
export function juntarFalas(mic: Bruto[], sistema: Bruto[]): SegmentoFala[] {
  const limpa = (s: Bruto[], quem: SegmentoFala['quem']): SegmentoFala[] =>
    s
      .filter((x) => Number.isFinite(x.de) && Number.isFinite(x.ate) && x.texto.trim())
      .map((x) => ({ de: Math.max(0, x.de), ate: Math.max(x.de, x.ate), quem, texto: x.texto.trim() }))
  const cli = limpa(sistema, 'cliente')
  const gui = limpa(mic, 'gui').filter((g) => !cli.some((c) => c.de < g.ate + 1 && g.de < c.ate + 1 && parecenca(g.texto, c.texto) >= 0.6))
  return [...gui, ...cli].sort((a, b) => a.de - b.de || (a.quem === 'gui' ? -1 : 1))
}

/** Texto corrido para a análise e para a pesquisa: falas e notas pela ordem do tempo. */
export function textoDaChamada(falas: SegmentoFala[], marcas: MarcaGravacao[]): string {
  const linhas: Array<{ t: number; l: string }> = [
    ...falas.map((f) => ({ t: f.de, l: `[${mmss(f.de)}] ${f.quem === 'gui' ? 'Gui' : 'Cliente'}: ${f.texto}` })),
    ...marcas.filter((m) => m.texto).map((m) => ({ t: m.t, l: `[${mmss(m.t)}] Nota do Gui: ${m.texto}` })),
  ]
  return linhas
    .sort((a, b) => a.t - b.t)
    .map((x) => x.l)
    .join('\n')
}
