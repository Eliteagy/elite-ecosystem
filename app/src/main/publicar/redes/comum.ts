import { createReadStream } from 'node:fs'
import { open } from 'node:fs/promises'
import { Readable } from 'node:stream'
import type { OpcoesRede, TextoRede } from '../../../shared/publicar'
import { limparErro, type Conta, type Fetcher } from '../oauth'

export interface Envio {
  caminho: string
  bytes: number
  conta: Conta
  texto: TextoRede
  opcoes: OpcoesRede
  /** ISO; só quando a rede agenda do lado dela (YouTube, Facebook: ver agendaNaRede). As outras saem pela nossa fila. */
  agendadoPara: string | null
  f: Fetcher
  progresso: (pct: number, fase?: 'a_enviar' | 'a_processar') => void
  esperar: (ms: number) => Promise<void>
  /** Thumbnail escolhida: JPEGs no disco + segundo do frame (capa por tempo no TikTok/Instagram/Pinterest). */
  thumb?: ThumbEnvio | null
}

export interface ThumbEnvio {
  img16x9: string
  img9x16: string
  tempoSeg: number
}

export interface Resultado {
  link: string
  /** Aviso a mostrar (ex.: TikTok publicado em privado por falta de auditoria). */
  aviso?: string
}

export type Publicador = (e: Envio) => Promise<Resultado>

/** Lê um pedaço do ficheiro sem carregar o vídeo todo em memória. */
export async function lerPedaco(caminho: string, inicio: number, tamanho: number): Promise<Buffer> {
  const fh = await open(caminho, 'r')
  try {
    const b = Buffer.alloc(tamanho)
    const { bytesRead } = await fh.read(b, 0, tamanho, inicio)
    return bytesRead === tamanho ? b : b.subarray(0, bytesRead)
  } finally {
    await fh.close()
  }
}

/** Corpo em stream (rupload da Meta aceita o ficheiro inteiro num pedido). */
export function corpoStream(caminho: string): { body: ReadableStream; duplex: 'half' } {
  return { body: Readable.toWeb(createReadStream(caminho)) as unknown as ReadableStream, duplex: 'half' }
}

export async function lerJson(r: Response): Promise<Record<string, unknown>> {
  const t = await r.text().catch(() => '')
  try {
    return (JSON.parse(t) ?? {}) as Record<string, unknown>
  } catch {
    return { _texto: t.slice(0, 300) }
  }
}

export const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')

export function mensagemErro(d: Record<string, unknown>, status: number): string {
  const e = d['error']
  if (e && typeof e === 'object') {
    const o = e as Record<string, unknown>
    return str(o['error_user_msg']) || str(o['message']) || str(o['code']) || `HTTP ${status}`
  }
  // rupload (Instagram/Facebook) devolve o motivo em debug_info.message, não em error.
  const dbg = (d['debug_info'] ?? {}) as Record<string, unknown>
  const dbgMsg = [str(dbg['type']), str(dbg['message'])].filter(Boolean).join(': ')
  return str(d['message']) || str(e) || dbgMsg || str(d['_texto']) || (Object.keys(d).length ? `HTTP ${status} ${JSON.stringify(d).slice(0, 200)}` : `HTTP ${status}`)
}

/** Erro de uma rede, sem o token lá dentro. */
export function falhou(rede: string, passo: string, d: Record<string, unknown>, status: number, token: string): Error {
  return new Error(limparErro(`${rede} (${passo}): ${mensagemErro(d, status)}`, token))
}

/** Espera até `pronto` devolver um valor (ou lançar). */
export async function sondar<T>(e: Envio, fn: () => Promise<T | null>, o: { intervaloMs?: number; maxTentativas?: number; erro: string }): Promise<T> {
  const max = o.maxTentativas ?? 120
  for (let i = 0; i < max; i++) {
    const v = await fn()
    if (v !== null) return v
    await e.esperar(o.intervaloMs ?? 5000)
  }
  throw new Error(o.erro)
}
