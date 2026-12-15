/** Agência → Reuniões: arquivo de cada Meet (gravação do Drive, transcrição, resumo e contacto do CRM). */

import type { AnaliseChamada, ContactoCrm } from './chamadas'

export interface Fala {
  /** Segundos desde o início da gravação; null quando a transcrição não tem tempos. */
  t: number | null
  quem: string
  texto: string
}

export interface Reuniao {
  id: number
  titulo: string
  inicio: string
  duracaoMin: number | null
  meet: string | null
  temVideo: boolean
  temTranscricao: boolean
  temNotas: boolean
  /** Chamada (Agência → Chamadas) com as mesmas Notas do Gemini, se existir. */
  chamadaId: number | null
  contacto: ContactoCrm | null
  convidado: string | null
  analise: AnaliseChamada | null
  erroAnalise: string | null
}

export interface ReuniaoCompleta extends Reuniao {
  falas: Fala[]
  /** Texto das Notas do Gemini, quando há notas e não há transcrição. */
  notas: string | null
}

export interface EstadoReunioes {
  ligada: boolean
  conta: string | null
  total: number
  comVideo: number
  ultimaVez: string | null
  aImportar: boolean
}

export interface ResultadoPesquisa {
  id: number
  titulo: string
  inicio: string
  excerto: string
}

export type EventoReunioes = { tipo: 'progresso'; feitas: number; total: number } | { tipo: 'fim'; novas: number; erro?: string }

export interface ApiReunioes {
  reunioes: {
    estado(): Promise<EstadoReunioes>
    atualizar(): Promise<{ novas: number }>
    listar(): Promise<Reuniao[]>
    abrir(id: number): Promise<ReuniaoCompleta>
    procurar(texto: string): Promise<ResultadoPesquisa[]>
    resumir(id: number): Promise<Reuniao>
    abrirDrive(id: number): Promise<void>
    aoEvento(cb: (e: EventoReunioes) => void): () => void
  }
}

export const MAX_FALAS = 4000

const TEMPO = /^\(?(\d{1,2}):(\d{2})(?::(\d{2}))?\)?$/
const ORADOR = /^([^:\n]{1,60}?):\s+(.+)$/

/** "01:02:03" ou "12:31" → segundos. */
export function segundos(t: string): number | null {
  const m = t.trim().match(TEMPO)
  if (!m) return null
  return m[3] !== undefined ? +m[1]! * 3600 + +m[2]! * 60 + +m[3]! : +m[1]! * 60 + +m[2]!
}

/**
 * Transcrição do Meet (texto exportado do Doc): linhas de tempo "00:12:31" seguidas de "Nome: texto".
 * O cabeçalho (título, participantes) vem antes do primeiro tempo e é ignorado quando há tempos.
 */
export function lerTranscricao(texto: string): Fala[] {
  const linhas = texto.replace(/\r/g, '').split('\n').map((l) => l.trim())
  const temTempos = linhas.some((l) => TEMPO.test(l))
  const out: Fala[] = []
  let t: number | null = null
  let comecou = !temTempos
  for (const l of linhas) {
    if (!l) continue
    const s = segundos(l)
    if (s !== null) {
      t = s
      comecou = true
      continue
    }
    if (!comecou) continue
    const m = l.match(ORADOR)
    if (m && !/^https?$/i.test(m[1]!)) {
      if (out.length >= MAX_FALAS) break
      out.push({ t, quem: m[1]!.trim(), texto: m[2]!.trim().slice(0, 4000) })
    } else if (out.length) {
      const u = out[out.length - 1]!
      if (u.texto.length < 4000) u.texto = `${u.texto} ${l}`.slice(0, 4000)
    }
  }
  return out
}
