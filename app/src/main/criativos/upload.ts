import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, extname, join, resolve, sep } from 'node:path'
import type { ResultadoUpload } from '../../shared/tipos'

// Uploads do Create: fotos e fotogramas vao para imgs/<espaco>/uploads/ (nunca fora de imgs/).
const IMG = /\.(jpe?g|png|webp)$/i
const VIDEO = /\.(mp4|mov|webm|m4v|mkv)$/i

export const slugEspaco = (nome: string): string => nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'espaco'
export const pastaUploads = (imgs: string, espaco: string): string => join(imgs, slugEspaco(espaco), 'uploads')

const nomeSeguro = (n: string): string => basename(n).replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '') || 'foto'

/** Grava uma imagem em imgs/<espaco>/uploads/ sem sobrescrever; devolve o caminho relativo a imgs/ (com "/"). */
export function guardarImagem(imgs: string, espaco: string, nome: string, dados: Uint8Array): string {
  const limpo = nomeSeguro(nome)
  if (!IMG.test(limpo)) throw new Error('only jpg, png or webp images')
  const dir = pastaUploads(imgs, espaco)
  mkdirSync(dir, { recursive: true })
  const ext = extname(limpo)
  const raiz = limpo.slice(0, limpo.length - ext.length)
  let alvo = join(dir, limpo)
  for (let n = 2; existsSync(alvo); n++) alvo = join(dir, `${raiz}-${n}${ext}`)
  if (!resolve(alvo).startsWith(resolve(imgs) + sep)) throw new Error('path outside imgs')
  writeFileSync(alvo, dados)
  return `${slugEspaco(espaco)}/uploads/${basename(alvo)}`
}

const correr = (bin: string, args: string[]): Promise<{ ok: boolean; err: string; naoExiste: boolean }> =>
  new Promise((res) => {
    execFile(bin, args, { timeout: 60000, windowsHide: true, maxBuffer: 1 << 24 }, (e, _o, se) => {
      const code = e ? (e as NodeJS.ErrnoException).code : undefined
      res({ ok: !e, err: String(se ?? ''), naoExiste: code === 'ENOENT' })
    })
  })

/** Video -> 6 fotogramas JPG em uploads/. Sem ffmpeg: precisaFrame (a app pede um fotograma). */
export async function extrairFrames(imgs: string, espaco: string, nome: string, dados: Uint8Array, ffmpeg = 'ffmpeg'): Promise<ResultadoUpload> {
  const limpo = nomeSeguro(nome)
  if (!VIDEO.test(limpo)) throw new Error('unsupported video')
  const tmp = mkdtempSync(join(tmpdir(), 'adscale-video-'))
  try {
    const f = join(tmp, limpo)
    writeFileSync(f, dados)
    const sonda = await correr(ffmpeg, ['-hide_banner', '-i', f])
    if (sonda.naoExiste) return { guardadas: [], precisaFrame: true }
    const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(sonda.err)
    const dur = m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0
    if (!dur) return { guardadas: [], precisaFrame: true }
    const dir = pastaUploads(imgs, espaco)
    mkdirSync(dir, { recursive: true })
    const base = limpo.replace(/\.[^.]+$/, '')
    const guardadas: string[] = []
    for (let i = 0; i < 6; i++) {
      let alvo = join(dir, `${base}-f${i + 1}.jpg`)
      for (let n = 2; existsSync(alvo); n++) alvo = join(dir, `${base}-f${i + 1}-${n}.jpg`)
      const t = ((i + 0.5) / 6) * dur
      const r = await correr(ffmpeg, ['-y', '-v', 'error', '-ss', t.toFixed(2), '-i', f, '-frames:v', '1', '-q:v', '2', alvo])
      if (r.ok && existsSync(alvo)) guardadas.push(`${slugEspaco(espaco)}/uploads/${basename(alvo)}`)
    }
    return guardadas.length ? { guardadas } : { guardadas: [], precisaFrame: true }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

export const ehVideo = (n: string): boolean => VIDEO.test(n)
export const ehImagem = (n: string): boolean => IMG.test(n)
