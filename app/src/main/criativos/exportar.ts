import { BrowserWindow, nativeImage } from 'electron'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'
import type { CamposCriativo, Criativo, FormatoCriativo } from '../../shared/tipos'
import { DIMENSOES, fotosUsadas, MEDIR_JS, modeloPorId } from '../../shared/criativos/templates'

const EXT = /\.(jpe?g|png|webp)$/i

/** Fotos de imgs/ (subpastas incluidas, ex. imgs/codex/), caminhos relativos com "/". */
export function listarFotos(dir: string): string[] {
  const out: string[] = []
  const andar = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name)
      if (e.isDirectory()) andar(p)
      else if (EXT.test(e.name)) out.push(relative(dir, p).split(sep).join('/'))
    }
  }
  try {
    andar(dir)
  } catch {
    /* sem pasta: lista vazia */
  }
  return out.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
}

const cache = new Map<string, string>()
/** Foto -> data URI JPEG com a largura pedida. So le dentro de `dir` (nunca um caminho arbitrario). */
export function fotosDataUri(dir: string, nomes: string[], largura: number): Record<string, string> {
  const out: Record<string, string> = {}
  const raiz = resolve(dir)
  for (const nome of nomes) {
    if (!nome || !EXT.test(nome)) continue
    const p = resolve(raiz, nome)
    if (!p.startsWith(raiz + sep)) continue
    const k = `${p}@${largura}`
    let uri = cache.get(k)
    if (!uri) {
      try {
        if (!statSync(p).isFile()) continue
        const img = nativeImage.createFromBuffer(readFileSync(p))
        const w = img.getSize().width
        const jpg = (w > largura ? img.resize({ width: largura, quality: 'best' }) : img).toJPEG(86)
        uri = `data:image/jpeg;base64,${jpg.toString('base64')}`
        cache.set(k, uri)
      } catch {
        continue
      }
    }
    out[nome] = uri
  }
  return out
}

export const htmlDoCriativo = (modeloId: string, campos: CamposCriativo, formato: FormatoCriativo, fotos: Record<string, string>): string => {
  const m = modeloPorId(modeloId)
  if (!m) throw new Error(`unknown template ${modeloId}`)
  return m.render(campos, { formato, fotos })
}

export const htmlDe = (c: Criativo, imgsDir: string): string => {
  const m = modeloPorId(c.modelo)
  if (!m) throw new Error(`unknown template ${c.modelo}`)
  return htmlDoCriativo(c.modelo, c.campos, c.formato, fotosDataUri(imgsDir, fotosUsadas(m, c.campos), 1080))
}

/** BrowserWindow fora do ecra, exactamente w x h; capturePage -> PNG. Mede o layout na mesma pagina. */
export async function renderizarPng(html: string, formato: FormatoCriativo): Promise<{ png: Buffer; problemas: string[] }> {
  const { w, h } = DIMENSOES[formato]
  const dir = mkdtempSync(join(tmpdir(), 'adscale-criativo-'))
  const ficheiro = join(dir, 'criativo.html')
  writeFileSync(ficheiro, html, 'utf8')
  const win = new BrowserWindow({ show: false, width: w, height: h, useContentSize: true, frame: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: true, backgroundThrottling: false } })
  try {
    await win.loadFile(ficheiro)
    const problemas = (await win.webContents.executeJavaScript(
      `document.fonts.ready.then(() => Promise.all([...document.images].map((i) => i.decode().catch(() => 0)))).then(() => ${MEDIR_JS})`,
    )) as string[]
    await new Promise((r) => setTimeout(r, 120))
    // capturePage falha numa janela escondida (UnknownVizError / "display surface not available"); janela offscreen + CDP da PNG exacto w x h, dsf 1.
    const dbg = win.webContents.debugger
    dbg.attach('1.3')
    await dbg.sendCommand('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
    const shot = (await dbg.sendCommand('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w, height: h, scale: 1 } })) as { data: string }
    dbg.detach()
    return { png: Buffer.from(shot.data, 'base64'), problemas }
  } finally {
    win.destroy()
    rmSync(dir, { recursive: true, force: true })
  }
}
