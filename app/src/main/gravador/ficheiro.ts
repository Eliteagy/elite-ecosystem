import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { Readable } from 'node:stream'

/** Pedido "Range: bytes=a-b" → [início, fim] dentro do ficheiro, ou null se não for válido. */
export function intervalo(range: string | null, tamanho: number): [number, number] | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range?.trim() ?? '')
  if (!m || (!m[1] && !m[2]) || tamanho <= 0) return null
  let a: number
  let b: number
  if (!m[1]) {
    // "bytes=-500": os últimos 500
    a = Math.max(0, tamanho - Number(m[2]))
    b = tamanho - 1
  } else {
    a = Number(m[1])
    b = m[2] ? Math.min(Number(m[2]), tamanho - 1) : tamanho - 1
  }
  return a <= b && a < tamanho ? [a, b] : null
}

/** Serve um ficheiro local por partes (o <video> pede pedaços quando se salta no tempo). */
export async function responderFicheiro(f: string, range: string | null, tipo: string): Promise<Response> {
  const s = await stat(f).catch(() => null)
  if (!s?.isFile()) return new Response('not found', { status: 404 })
  const base = { 'Content-Type': tipo, 'Accept-Ranges': 'bytes' }
  const r = intervalo(range, s.size)
  if (range && !r) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${s.size}` } })
  const [a, b] = r ?? [0, s.size - 1]
  const corpo = Readable.toWeb(createReadStream(f, { start: a, end: b })) as ReadableStream
  return new Response(corpo, {
    status: r ? 206 : 200,
    headers: { ...base, 'Content-Length': String(b - a + 1), ...(r ? { 'Content-Range': `bytes ${a}-${b}/${s.size}` } : {}) },
  })
}
