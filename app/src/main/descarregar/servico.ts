import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { IpcMain } from 'electron'
import { extrairLinks, plataformaDe, QUALIDADES, type Download, type EventoDownload, type InfoDownload, type Plataforma, type Qualidade } from '../../shared/descarregar'
import { correrYtDlp, fichaDeYtDlp } from '../reverse/guardados'

/**
 * Conteúdo → Descarregar vídeos. yt-dlp + ffmpeg locais, um download de cada vez (fila).
 * Os vídeos vão para a pasta do vault onde o Gui junta os vídeos das redes (Obecidian\Vídeos Baixados - Redes Sociais\<rede>).
 */

export const YTDLP = process.env.YTDLP ?? 'yt-dlp'
const FFMPEG_PYTHON = join(homedir(), 'AppData', 'Local', 'Programs', 'Python', 'Python313', 'Lib', 'site-packages', 'imageio_ffmpeg', 'binaries', 'ffmpeg.exe')
export const FFMPEG = process.env.FFMPEG_PATH ?? (existsSync(FFMPEG_PYTHON) ? FFMPEG_PYTHON : 'ffmpeg')
export const PASTA_BASE = process.env.ELITE_DOWNLOADS ?? join(homedir(), 'Documents', 'apps e wb sites ai', 'Elite Agency', 'Obecidian', 'Vídeos Baixados - Redes Sociais')

/** Argumentos do yt-dlp para uma qualidade. Prefere H.264 até 1080p (abre em tudo, incluindo Premiere/Resolve). */
export function argsQualidade(q: Qualidade): string[] {
  if (q === 'mp3') return ['-f', 'ba/b', '-x', '--audio-format', 'mp3', '--audio-quality', '0']
  const h = q === 'max' ? null : Number(q)
  const f =
    h === null
      ? 'bv*+ba/b'
      : h <= 1080
        ? `bv*[vcodec^=avc1][height<=${h}]+ba[ext=m4a]/bv*[height<=${h}]+ba/b[height<=${h}]/b`
        : `bv*[height<=${h}]+ba/b[height<=${h}]/b`
  return ['-f', f, '--merge-output-format', 'mp4']
}

export function nomeFicheiro(p: Plataforma): string {
  return p === 'YouTube' ? '%(title).150B.%(ext)s' : '%(uploader,channel,uploader_id)s - %(id)s.%(ext)s'
}

export function argsDownload(url: string, q: Qualidade, pasta: string, plataforma: Plataforma): string[] {
  return [
    ...argsQualidade(q),
    '--no-playlist',
    // --print liga o modo silencioso: --no-quiet + --progress trazem de volta o progresso e o [Merger].
    '--no-quiet',
    '--progress',
    '--newline',
    '--no-warnings',
    '--windows-filenames',
    '--no-mtime',
    '--js-runtimes', 'node',
    '--ffmpeg-location', FFMPEG,
    '--socket-timeout', '30',
    '--progress-template', 'download:ELP|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s',
    '--print', 'after_move:ELF|%(filepath)s',
    '-P', pasta,
    '-o', nomeFicheiro(plataforma),
    '--',
    url,
  ]
}

/** Lê uma linha de saída do yt-dlp. */
export function lerLinha(l: string): { tipo: 'prog'; pct: number; vel: string; eta: string } | { tipo: 'fim'; ficheiro: string } | { tipo: 'juntar' } | null {
  const s = l.trim()
  if (s.startsWith('ELP|')) {
    const [, p, v, e] = s.split('|')
    const pct = Number.parseFloat((p ?? '').replace('%', ''))
    return { tipo: 'prog', pct: Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : 0, vel: (v ?? '').trim().replace(/^Unknown.*/i, ''), eta: (e ?? '').trim().replace(/^(Unknown.*|NA)$/i, '') }
  }
  if (s.startsWith('ELF|')) return { tipo: 'fim', ficheiro: s.slice(4) }
  if (/^\[(Merger|ExtractAudio|VideoConvertor|FixupM3u8)\]/.test(s)) return { tipo: 'juntar' }
  return null
}

export function alturasDe(j: Record<string, unknown>): number[] {
  const fs = Array.isArray(j['formats']) ? (j['formats'] as Array<{ height?: unknown; vcodec?: unknown }>) : []
  const set = new Set<number>()
  for (const f of fs) if (typeof f.height === 'number' && f.height >= 144 && f.vcodec !== 'none') set.add(f.height)
  return [...set].sort((a, b) => b - a)
}

const erroCurto = (t: string): string => {
  const l = t.split(/\r?\n/).reverse().find((x) => /ERROR/i.test(x)) ?? t.trim().split(/\r?\n/).pop() ?? ''
  const m = l.replace(/^.*?ERROR:\s*/i, '').slice(0, 300)
  if (/login|sign in|cookies|private/i.test(m)) return 'Este vídeo precisa de sessão iniciada (privado ou com restrição de idade).'
  if (/unsupported url/i.test(m)) return 'Este site não é suportado.'
  if (/not available|removed|unavailable/i.test(m)) return 'O vídeo não está disponível.'
  return m || 'O yt-dlp falhou.'
}

export interface DepsDescarregar {
  ipcMain: IpcMain
  lerConfig: (c: string) => string | null
  gravarConfig: (c: string, v: string) => void
  emitir: (e: EventoDownload) => void
  mostrarFicheiro: (f: string) => void
  abrirPasta: (d: string) => Promise<unknown>
  spawner?: typeof spawn
  pasta?: string
}

export function registarDescarregar(d: DepsDescarregar): { parar: () => void } {
  const sp = d.spawner ?? spawn
  const base = d.pasta ?? PASTA_BASE
  let lista: Download[] = []
  try {
    const j = JSON.parse(d.lerConfig('downloads_hist') ?? '[]') as Download[]
    lista = Array.isArray(j) ? j.filter((x) => x.estado === 'feito' || x.estado === 'erro' || x.estado === 'cancelado').slice(0, 100) : []
  } catch {
    lista = []
  }
  let atual: { id: string; proc: ChildProcess } | null = null

  const guardar = (): void => d.gravarConfig('downloads_hist', JSON.stringify(lista.filter((x) => x.estado !== 'fila' && x.estado !== 'a-descarregar' && x.estado !== 'a-juntar').slice(0, 100)))
  const mudar = (id: string, m: Partial<Download>): void => {
    const x = lista.find((y) => y.id === id)
    if (!x) return
    Object.assign(x, m)
    d.emitir({ tipo: 'download', download: { ...x } })
  }

  const correrUm = (x: Download): Promise<void> =>
    new Promise((ok) => {
      const pasta = join(base, x.plataforma)
      mkdirSync(pasta, { recursive: true })
      mudar(x.id, { estado: 'a-descarregar', progresso: 0 })
      const p = sp(YTDLP, argsDownload(x.url, x.qualidade, pasta, x.plataforma), { shell: false, windowsHide: true })
      atual = { id: x.id, proc: p }
      let resto = ''
      let err = ''
      let ficheiro: string | null = null
      p.stdout?.on('data', (b: Buffer) => {
        resto += b.toString('utf8')
        const ls = resto.split(/\r?\n/)
        resto = ls.pop() ?? ''
        for (const l of ls) {
          const r = lerLinha(l)
          if (!r) continue
          if (r.tipo === 'prog') mudar(x.id, { progresso: r.pct, velocidade: r.vel, eta: r.eta, estado: 'a-descarregar' })
          else if (r.tipo === 'juntar') mudar(x.id, { estado: 'a-juntar', progresso: 100 })
          else ficheiro = r.ficheiro
        }
      })
      p.stderr?.on('data', (b: Buffer) => (err = (err + b.toString('utf8')).slice(-4000)))
      p.on('error', (e) => {
        atual = null
        mudar(x.id, { estado: 'erro', erro: `Não consegui correr o yt-dlp: ${String(e)}` })
        ok()
      })
      p.on('close', (code) => {
        atual = null
        if (x.estado === 'cancelado') return ok()
        if (code === 0 && ficheiro) mudar(x.id, { estado: 'feito', progresso: 100, ficheiro, eta: '', velocidade: '' })
        else mudar(x.id, { estado: 'erro', erro: erroCurto(err) })
        ok()
      })
    })

  let aCorrer = false
  const bombear = async (): Promise<void> => {
    if (aCorrer) return
    aCorrer = true
    try {
      for (;;) {
        const prox = [...lista].reverse().find((y) => y.estado === 'fila')
        if (!prox) break
        await correrUm(prox)
        guardar()
      }
    } finally {
      aCorrer = false
    }
  }

  d.ipcMain.handle('descarregar:estado', async () => {
    const tem = (cmd: string, args: string[]): Promise<boolean> =>
      new Promise((ok) => {
        const p = sp(cmd, args, { shell: false, windowsHide: true, stdio: 'ignore' })
        p.on('error', () => ok(false))
        p.on('close', (c) => ok(c === 0))
      })
    const [ytdlp, ffmpeg] = await Promise.all([tem(YTDLP, ['--version']), tem(FFMPEG, ['-version'])])
    return { ytdlp, ffmpeg, pasta: base }
  })

  d.ipcMain.handle('descarregar:info', async (_e, url: unknown): Promise<InfoDownload> => {
    const u = extrairLinks(typeof url === 'string' ? url : '')[0]
    if (!u) throw new Error('Cola um link válido (https://…).')
    const j = await correrYtDlp(u, 60_000)
    if (!j) throw new Error('Não consegui ler este link. Confirma que o vídeo é público.')
    const f = fichaDeYtDlp(j)
    return { url: u, plataforma: plataformaDe(u), titulo: f.titulo || u, autor: f.autor, duracaoSeg: f.duracaoSeg, miniatura: f.miniaturaUrl, alturas: alturasDe(j) }
  })

  d.ipcMain.handle('descarregar:iniciar', (_e, urls: unknown, q: unknown): Download[] => {
    const qual = (QUALIDADES as readonly string[]).includes(String(q)) ? (q as Qualidade) : '1080'
    const links = extrairLinks(Array.isArray(urls) ? urls.filter((x) => typeof x === 'string').join('\n') : '')
    if (!links.length) throw new Error('Nenhum link válido.')
    const novos = links.map<Download>((url) => ({
      id: randomBytes(6).toString('hex'),
      url,
      plataforma: plataformaDe(url),
      titulo: url,
      qualidade: qual,
      estado: 'fila',
      progresso: 0,
      velocidade: '',
      eta: '',
      ficheiro: null,
      erro: null,
      criadoEm: new Date().toISOString(),
    }))
    lista = [...novos.reverse(), ...lista]
    for (const n of novos) {
      // O título real chega em segundo plano (não atrasa o download).
      void correrYtDlp(n.url, 45_000).then((j) => {
        const t = j ? fichaDeYtDlp(j).titulo : ''
        if (t) mudar(n.id, { titulo: t })
      })
    }
    void bombear()
    return lista.map((x) => ({ ...x }))
  })

  d.ipcMain.handle('descarregar:cancelar', (_e, id: unknown): boolean => {
    const x = lista.find((y) => y.id === id)
    if (!x || (x.estado !== 'fila' && x.estado !== 'a-descarregar' && x.estado !== 'a-juntar')) return false
    mudar(x.id, { estado: 'cancelado' })
    if (atual?.id === x.id) atual.proc.kill()
    guardar()
    return true
  })

  d.ipcMain.handle('descarregar:lista', () => lista.map((x) => ({ ...x })))
  d.ipcMain.handle('descarregar:limpar', () => {
    lista = lista.filter((x) => x.estado === 'fila' || x.estado === 'a-descarregar' || x.estado === 'a-juntar')
    guardar()
    return lista.map((x) => ({ ...x }))
  })
  d.ipcMain.handle('descarregar:mostrar', (_e, id: unknown): boolean => {
    const x = lista.find((y) => y.id === id)
    if (!x?.ficheiro || !existsSync(x.ficheiro)) return false
    d.mostrarFicheiro(x.ficheiro)
    return true
  })
  d.ipcMain.handle('descarregar:abrirPasta', async () => {
    mkdirSync(base, { recursive: true })
    await d.abrirPasta(base)
  })

  return {
    parar: () => {
      atual?.proc.kill()
    },
  }
}
