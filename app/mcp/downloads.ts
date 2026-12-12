import { spawn } from 'node:child_process'
import { mkdirSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { argsDownload, PASTA_BASE, YTDLP } from '../src/main/descarregar/servico'
import { plataformaDe, QUALIDADES, type Qualidade } from '../src/shared/descarregar'

/** Same downloader as the Ecosystem's Descarregar screen (yt-dlp, same folders and names). */
export function qualidade(q: unknown): Qualidade {
  return (QUALIDADES as readonly string[]).includes(String(q)) ? (q as Qualidade) : '1080'
}

export function urlValida(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

export function descarregar(url: string, q: Qualidade, base = PASTA_BASE): Promise<string> {
  if (!urlValida(url)) return Promise.reject(new Error('Link inválido.'))
  const plataforma = plataformaDe(url)
  const pasta = join(base, plataforma)
  mkdirSync(pasta, { recursive: true })
  return new Promise((ok, falha) => {
    const p = spawn(YTDLP, argsDownload(url, q, pasta, plataforma), { shell: false, windowsHide: true })
    let ficheiro = ''
    let erro = ''
    const timer = setTimeout(() => p.kill(), 15 * 60_000)
    p.stdout.setEncoding('utf8').on('data', (d: string) => {
      for (const l of d.split('\n')) if (l.startsWith('ELF|')) ficheiro = l.slice(4).trim()
    })
    p.stderr.setEncoding('utf8').on('data', (d: string) => {
      erro = (erro + d).slice(-600)
    })
    p.on('error', () => {
      clearTimeout(timer)
      falha(new Error('yt-dlp não encontrado.'))
    })
    p.on('close', (c) => {
      clearTimeout(timer)
      if (c === 0 && ficheiro) ok(ficheiro)
      else falha(new Error(`Falhou o download: ${erro.split('\n').filter((l) => /ERROR/.test(l)).pop()?.slice(0, 300) ?? `código ${c}`}`))
    })
  })
}

/** Most recent files across the platform folders. */
export function recentes(n: number, base = PASTA_BASE): { ficheiro: string; mb: number; quando: string }[] {
  const out: { ficheiro: string; mb: number; t: number }[] = []
  let pastas: string[] = []
  try {
    pastas = readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join(base, d.name))
  } catch {
    return []
  }
  for (const p of pastas) {
    for (const f of readdirSync(p, { withFileTypes: true })) {
      if (!f.isFile()) continue
      try {
        const s = statSync(join(p, f.name))
        out.push({ ficheiro: join(p, f.name), mb: Math.round(s.size / 1e5) / 10, t: s.mtimeMs })
      } catch {
        /* vanished */
      }
    }
  }
  return out
    .sort((a, b) => b.t - a.t)
    .slice(0, Math.min(Math.max(n, 1), 100))
    .map(({ ficheiro, mb, t }) => ({ ficheiro, mb, quando: new Date(t).toISOString() }))
}
