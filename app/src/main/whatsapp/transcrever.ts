// Notas de voz do WhatsApp em texto, neste PC (o áudio nunca sai daqui): um processo faster-whisper
// (transcrever.py, Whisper na GPU) arranca no primeiro uso e descarrega-se passados 5 min sem trabalho
// (ocupa 1-2 GB de memória da GPU). Um áudio de cada vez; cada um vai para um ficheiro temporário que se apaga.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Transcrever } from './tipos'

const MAX_AUDIO = 12 * 1024 * 1024
const TIMEOUT_MS = 120_000
const MAX_FILA = 20

export function criarTranscritor(o: { script: string; python?: string; inativoMs?: number; log?: (m: string) => void }): { transcrever: Transcrever; fechar(): void } {
  const python = o.python ?? process.env['ELITE_PYTHON'] ?? 'python'
  const log = o.log ?? (() => undefined)
  let filho: ChildProcessWithoutNullStreams | null = null
  let pronto: Promise<void> | null = null
  let timerInativo: ReturnType<typeof setTimeout> | null = null
  let seq = 0
  let buffer = ''
  const pendentes = new Map<string, { ok(t: string): void; falha(e: Error): void }>()
  let fila: Promise<unknown> = Promise.resolve()
  let naFila = 0

  function fechar(): void {
    if (timerInativo) clearTimeout(timerInativo)
    const c = filho
    filho = null
    pronto = null
    c?.kill()
  }

  function armarInativo(): void {
    if (timerInativo) clearTimeout(timerInativo)
    timerInativo = setTimeout(() => {
      if (naFila) return armarInativo()
      log('WhatsApp: transcritor descarregado (inativo)')
      fechar()
    }, o.inativoMs ?? 5 * 60_000)
    timerInativo.unref?.()
  }

  function arrancar(): Promise<void> {
    armarInativo()
    if (pronto) return pronto
    pronto = new Promise<void>((ok, falha) => {
      // -E: ignora variáveis PYTHON*; -P: não põe a pasta do script à frente no sys.path.
      const p = spawn(python, ['-E', '-P', o.script], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
      filho = p
      const morreu = (e: Error): void => {
        if (filho !== p && filho !== null) return
        for (const x of pendentes.values()) x.falha(e)
        pendentes.clear()
        filho = null
        pronto = null
        falha(e)
      }
      p.on('error', (e: NodeJS.ErrnoException) => morreu(new Error(e.code === 'ENOENT' ? 'Python não encontrado: instala o Python com faster-whisper ou define ELITE_PYTHON.' : e.message)))
      p.on('exit', (code) => morreu(new Error(`O transcritor parou (código ${code}).`)))
      p.stderr.on('data', () => undefined)
      p.stdout.on('data', (d: Buffer) => {
        buffer += d.toString('utf8')
        if (buffer.length > 1_000_000) buffer = ''
        let nl: number
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const linha = buffer.slice(0, nl).trim()
          buffer = buffer.slice(nl + 1)
          if (!linha) continue
          let m: { ready?: boolean; model?: string; id?: string; text?: string; error?: string }
          try {
            m = JSON.parse(linha) as typeof m
          } catch {
            continue
          }
          if (m.ready) {
            log(`WhatsApp: transcritor pronto (${String(m.model ?? '')})`)
            ok()
            continue
          }
          const x = pendentes.get(String(m.id))
          if (!x) continue
          pendentes.delete(String(m.id))
          if (m.error) x.falha(new Error(String(m.error).slice(0, 300)))
          else x.ok(String(m.text ?? ''))
        }
      })
    })
    return pronto
  }

  async function uma(audio: Buffer, ext: string): Promise<string> {
    let pasta: string | null = null
    try {
      await arrancar()
      pasta = mkdtempSync(join(tmpdir(), 'elite-wa-voz-'))
      const ficheiro = join(pasta, `voz.${/^(webm|wav|ogg)$/.test(ext) ? ext : 'ogg'}`)
      writeFileSync(ficheiro, audio)
      const id = String(++seq)
      return await new Promise<string>((ok, falha) => {
        const timer = setTimeout(() => {
          pendentes.delete(id)
          falha(new Error('A transcrição demorou demasiado.'))
        }, TIMEOUT_MS)
        pendentes.set(id, { ok: (t) => (clearTimeout(timer), ok(t)), falha: (e) => (clearTimeout(timer), falha(e)) })
        filho?.stdin.write(`${JSON.stringify({ id, path: ficheiro, language: 'pt', mode: '' })}\n`)
      })
    } finally {
      if (pasta) rmSync(pasta, { recursive: true, force: true })
      armarInativo()
    }
  }

  return {
    fechar,
    transcrever(base64, ext) {
      const audio = Buffer.from(String(base64 ?? ''), 'base64')
      if (!audio.length) return Promise.reject(new Error('Áudio vazio.'))
      if (audio.length > MAX_AUDIO) return Promise.reject(new Error('Áudio grande demais (máx. 12 MB).'))
      if (naFila >= MAX_FILA) return Promise.reject(new Error('Há demasiadas notas de voz em fila; tenta daqui a pouco.'))
      naFila++
      const vez = fila.then(() => uma(audio, ext))
      fila = vez.catch(() => undefined).finally(() => naFila--)
      return vez
    },
  }
}
