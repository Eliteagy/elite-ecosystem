import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, dialog, type IpcMain } from 'electron'
import type { EstadoTelemovel, TelemovelDispositivo } from '../../shared/tipos'

/**
 * Elite Ecosystem, Agência > Telemóvel (12/12/2026). Fala com a app NectarLink para Windows pela
 * API local dela (127.0.0.1, token em %LOCALAPPDATA%\Nectarlink\api-token.json). O token nunca sai do main.
 * O emparelhamento (QR) faz-se na janela do NectarLink: aqui só se abre.
 */

const DADOS = process.env['ELITE_NECTARLINK_DADOS'] ?? join(process.env['LOCALAPPDATA'] ?? '', 'Nectarlink')
const EXE = process.env['ELITE_NECTARLINK_EXE'] ?? join(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'Nectarlink', 'nectarlink-desktop.exe')

interface Token {
  port: number
  token: string
}

/** Lê o token da API local. `null` se a API estiver desligada (o ficheiro só existe com ela ligada). */
export function lerToken(dir = DADOS): Token | null {
  try {
    const j = JSON.parse(readFileSync(join(dir, 'api-token.json'), 'utf8')) as Record<string, unknown>
    const port = Number(j['port'])
    const token = j['token']
    if (!Number.isInteger(port) || port < 1024 || port > 65535 || typeof token !== 'string' || !/^[0-9a-f]{64}$/i.test(token)) return null
    return { port, token }
  } catch {
    return null
  }
}

async function api(caminho: string, corpo?: unknown): Promise<Record<string, unknown>> {
  const t = lerToken()
  if (!t) throw new Error('A API local do NectarLink está desligada. Liga-a em Definições > Ligação > API de automação local.')
  let r: Response
  try {
    r = await fetch(`http://127.0.0.1:${t.port}${caminho}`, {
      method: corpo === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${t.token}`, ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
      signal: AbortSignal.timeout(30_000),
    })
  } catch {
    throw new Error('O NectarLink não está a correr. Abre-o.')
  }
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>
  if (!r.ok || j['ok'] === false) {
    const e = typeof j['error'] === 'string' ? j['error'] : `HTTP ${r.status}`
    throw new Error(e === 'no_device' || e === 'unknown_device' ? 'Nenhum telemóvel emparelhado com esse nome.' : e)
  }
  return j
}

const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')

/** Só os campos que o ecrã mostra; o resto (políticas, IDs de apps escondidas) fica no main. */
export function limparDispositivos(v: unknown): TelemovelDispositivo[] {
  if (!Array.isArray(v)) return []
  return v.slice(0, 20).flatMap((x) => {
    const o = (x ?? {}) as Record<string, unknown>
    if (typeof o['id'] !== 'string' || typeof o['name'] !== 'string') return []
    const b = (o['battery'] ?? null) as Record<string, unknown> | null
    return [
      {
        id: o['id'].slice(0, 80),
        nome: o['name'].slice(0, 80),
        sistema: txt(o['platform'], 20),
        online: o['online'] === true,
        ligacao: txt(o['link'], 20),
        bateria: b && typeof b['level'] === 'number' ? { nivel: b['level'], aCarregar: b['charging'] === true } : null,
        aTocar: o['ringing'] === true,
      },
    ]
  })
}

export async function estadoTelemovel(): Promise<EstadoTelemovel> {
  if (!existsSync(EXE)) return { instalado: false, api: false, aCorrer: false, prontos: false, dispositivos: [] }
  if (!lerToken()) return { instalado: true, api: false, aCorrer: false, prontos: false, dispositivos: [] }
  try {
    const j = await api('/v1/devices')
    return { instalado: true, api: true, aCorrer: true, prontos: j['devicesReady'] !== false, dispositivos: limparDispositivos(j['devices']) }
  } catch {
    return { instalado: true, api: true, aCorrer: false, prontos: false, dispositivos: [] }
  }
}

export function registarTelemovel(ipcMain: IpcMain): void {
  ipcMain.handle('tel:estado', () => estadoTelemovel())
  ipcMain.handle('tel:abrir', () => {
    if (!existsSync(EXE)) throw new Error('O NectarLink não está instalado.')
    spawn(EXE, [], { detached: true, stdio: 'ignore' }).unref()
  })
  ipcMain.handle('tel:texto', async (_e, device: unknown, texto: unknown) => {
    const t = txt(texto, 20_000).trim()
    if (!t) throw new Error('Escreve alguma coisa.')
    await api('/v1/send', { device: txt(device, 80), text: t })
  })
  ipcMain.handle('tel:clipboard', async (_e, device: unknown, texto: unknown) => {
    const t = txt(texto, 20_000)
    if (!t) throw new Error('Escreve alguma coisa.')
    await api('/v1/clipboard', { device: txt(device, 80), text: t })
  })
  ipcMain.handle('tel:ficheiros', async (e, device: unknown) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const r = win ? await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] }) : await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] })
    if (r.canceled || r.filePaths.length === 0) return 0
    const paths = r.filePaths.slice(0, 50)
    await api('/v1/send', { device: txt(device, 80), paths })
    return paths.length
  })
  ipcMain.handle('tel:tocar', async (_e, device: unknown, ligar: unknown) => {
    await api('/v1/ring', { device: txt(device, 80), on: ligar !== false })
  })
}
