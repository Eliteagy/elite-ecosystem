import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { connect, type Socket } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { BrowserWindow, dialog, shell, type IpcMain, type WebContents } from 'electron'
import QRCode from 'qrcode'
import type { EstadoTelemovel, EventoEmparelhar, TelemovelDispositivo } from '../../shared/tipos'

/**
 * Elite Ecosystem, Agência > Telemóvel (12/12/2026). The Ecosystem is NectarLink's "PC app": it runs
 * `nectarlink daemon` hidden (its own identity, private to this user) and talks to it over the control
 * pipe (JSON lines, one request per connection). The QR code and the 6-digit code show on screen.
 */

const BASE = process.env['ELITE_NECTARLINK_DIR'] ?? join(process.env['LOCALAPPDATA'] ?? join(homedir(), 'AppData', 'Local'), 'Elite Ecosystem', 'nectarlink')
const BIN = process.env['ELITE_NECTARLINK_CLI'] ?? join(BASE, 'nectarlink.exe')
const DADOS = join(BASE, 'node')
const CONFIG = join(BASE, 'node.toml')
/** Where the files and clipboard text the phone sends land. */
export const PASTA_RECEBIDOS = join(homedir(), 'Downloads', 'Elite Telemóvel')

type Linha = Record<string, unknown>

/** The node.toml the Ecosystem uses (name, folders, received clipboard into a file). */
export function configToml(dados: string, pasta: string): string {
  const q = (s: string): string => `'${s.replace(/'/g, '')}'`
  return ["name = 'PC Elite (Ecosystem)'", `data_dir = ${q(dados)}`, '', '[files]', `folder = ${q(pasta)}`, '', '[clipboard]', "receive = 'file'", ''].join('\n')
}

/** Splits a stream of JSON lines; keeps the unfinished tail. Bad lines are skipped. */
export function partirLinhas(resto: string): { linhas: Linha[]; resto: string } {
  const partes = resto.split('\n')
  const fim = partes.pop() ?? ''
  const linhas: Linha[] = []
  for (const p of partes) {
    try {
      const j: unknown = JSON.parse(p)
      if (j && typeof j === 'object') linhas.push(j as Linha)
    } catch {
      /* skipped */
    }
  }
  return { linhas, resto: fim }
}

function nomePipe(): string | null {
  try {
    const n = readFileSync(join(DADOS, 'control.pipe'), 'utf8').trim()
    return /^\\\\\.\\pipe\\nectarlink-node-[0-9a-f]+$/i.test(n) ? n : null
  } catch {
    return null
  }
}

/** Opens one connection to the daemon, sends one request and hands over each in-between line. */
function abrir(pedido: Linha, aCadaLinha: (l: Linha, s: Socket) => void): Promise<Linha> {
  const pipe = nomePipe()
  if (!pipe) return Promise.reject(new Error('O motor do telemóvel não está a correr.'))
  return new Promise((ok, falha) => {
    const s = connect(pipe)
    let resto = ''
    let fim = false
    s.setEncoding('utf8')
    s.on('error', () => !fim && falha(new Error('O motor do telemóvel não está a correr.')))
    s.on('close', () => !fim && falha(new Error('A ligação ao motor do telemóvel fechou.')))
    s.on('connect', () => s.write(`${JSON.stringify(pedido)}\n`))
    s.on('data', (d: string) => {
      const r = partirLinhas(resto + d)
      resto = r.resto
      for (const l of r.linhas) {
        const tipo = l['reply']
        if (tipo === 'progress' || tipo === 'pair_link' || tipo === 'pair_code') {
          aCadaLinha(l, s)
          continue
        }
        fim = true
        s.end()
        if (tipo === 'error') falha(new Error(typeof l['message'] === 'string' ? l['message'] : 'Erro do motor do telemóvel.'))
        else ok(l)
        return
      }
    })
  })
}

const pedir = (pedido: Linha): Promise<Linha> => abrir(pedido, () => {})
const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')

/** `online (Direct, 12 ms)`, `connecting`, `offline` as the daemon writes them, in Portuguese. */
export function descreverLigacao(link: string): string {
  if (link === 'connecting') return 'A ligar…'
  if (link === 'offline' || !link) return 'Desligado'
  const m = /^online \((\w+)[^,]*, (\d+) ms\)$/.exec(link)
  if (!m) return 'Ligado'
  const via: Record<string, string> = { Lan: 'rede local', Direct: 'rede local', Relay: 'internet (relay)', Usb: 'cabo USB', Bluetooth: 'Bluetooth' }
  return `Ligado por ${via[m[1] ?? ''] ?? (m[1] ?? '').toLowerCase()} · ${m[2]} ms`
}

/** Only what the screen shows, from the daemon's `status` reply. */
export function limparDispositivos(v: unknown): TelemovelDispositivo[] {
  if (!Array.isArray(v)) return []
  return v.slice(0, 20).flatMap((x) => {
    const o = (x ?? {}) as Record<string, unknown>
    if (typeof o['id'] !== 'string' || typeof o['name'] !== 'string') return []
    const bruto = txt(o['link'], 80)
    const online = bruto.startsWith('online')
    return [{ id: o['id'].slice(0, 80), nome: o['name'].slice(0, 80), tipo: txt(o['kind'], 20), ligacao: descreverLigacao(bruto), online }]
  })
}

let aArrancar: Promise<void> | null = null
const responde = (): Promise<boolean> => pedir({ cmd: 'status' }).then(() => true, () => false)

/** Starts the daemon (hidden; it keeps running after the Ecosystem closes, so the phone stays linked). */
export function ligarMotor(): Promise<void> {
  aArrancar ??= (async () => {
    if (await responde()) return
    if (!existsSync(BIN)) throw new Error(`Motor do telemóvel em falta: ${BIN}`)
    mkdirSync(PASTA_RECEBIDOS, { recursive: true })
    mkdirSync(BASE, { recursive: true })
    writeFileSync(CONFIG, configToml(DADOS, PASTA_RECEBIDOS), 'utf8')
    spawn(BIN, ['daemon', '--config', CONFIG], { detached: true, stdio: 'ignore', windowsHide: true, cwd: BASE }).unref()
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 500))
      if (await responde()) return
    }
    throw new Error('O motor do telemóvel não arrancou em 20 s.')
  })().finally(() => {
    aArrancar = null
  })
  return aArrancar
}

export async function estadoTelemovel(): Promise<EstadoTelemovel> {
  if (!existsSync(BIN)) return { instalado: false, aCorrer: false, nomePc: '', pasta: PASTA_RECEBIDOS, dispositivos: [] }
  try {
    const s = await pedir({ cmd: 'status' })
    return { instalado: true, aCorrer: true, nomePc: txt(s['name'], 80), pasta: PASTA_RECEBIDOS, dispositivos: limparDispositivos(s['devices']) }
  } catch {
    return { instalado: true, aCorrer: false, nomePc: '', pasta: PASTA_RECEBIDOS, dispositivos: [] }
  }
}

/** Pairing in progress: the connection stays open until the code is confirmed or cancelled. */
let emCurso: Socket | null = null

function emparelhar(wc: WebContents): void {
  emCurso?.destroy()
  emCurso = null
  const avisar = (e: EventoEmparelhar): void => {
    if (!wc.isDestroyed()) wc.send('tel:par', e)
  }
  abrir({ cmd: 'pair' }, (l, s) => {
    emCurso = s
    if (l['reply'] === 'pair_link' && typeof l['link'] === 'string') {
      const link = l['link']
      QRCode.toDataURL(link, { margin: 1, width: 320 })
        .then((qr) => avisar({ tipo: 'qr', qr, link }))
        .catch(() => avisar({ tipo: 'qr', qr: '', link }))
    } else if (l['reply'] === 'pair_code' && typeof l['code'] === 'string') avisar({ tipo: 'codigo', codigo: l['code'] })
  })
    .then((l) => avisar({ tipo: 'feito', mensagem: txt(l['message'], 200).replace(/^✓\s*/, '') }))
    .catch((e: unknown) => avisar({ tipo: 'erro', mensagem: e instanceof Error ? e.message : String(e) }))
    .finally(() => {
      emCurso = null
    })
}

export function registarTelemovel(ipcMain: IpcMain): void {
  ligarMotor().catch(() => {})
  ipcMain.handle('tel:estado', () => estadoTelemovel())
  ipcMain.handle('tel:ligar', () => ligarMotor())
  ipcMain.handle('tel:emparelhar', (e) => ligarMotor().then(() => emparelhar(e.sender)))
  ipcMain.handle('tel:confirmar', (_e, igual: unknown) => {
    if (!emCurso) throw new Error('Não há nenhum emparelhamento em curso.')
    emCurso.write(`${JSON.stringify({ cmd: 'confirm', matches: igual === true })}\n`)
  })
  ipcMain.handle('tel:cancelar', () => {
    emCurso?.destroy()
    emCurso = null
  })
  ipcMain.handle('tel:clipboard', async (_e, device: unknown, texto: unknown) => {
    const t = txt(texto, 1_000_000)
    if (!t) throw new Error('Escreve alguma coisa.')
    await pedir({ cmd: 'clip', device: txt(device, 80), text: t })
  })
  ipcMain.handle('tel:ficheiros', async (e, device: unknown) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const opts: Electron.OpenDialogOptions = { properties: ['openFile', 'multiSelections'] }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled || r.filePaths.length === 0) return 0
    const paths = r.filePaths.slice(0, 50)
    await pedir({ cmd: 'send', device: txt(device, 80), paths, open: false })
    return paths.length
  })
  ipcMain.handle('tel:tocar', async (_e, device: unknown, ligar: unknown) => {
    await pedir({ cmd: 'ring', device: txt(device, 80), off: ligar === false })
  })
  ipcMain.handle('tel:desemparelhar', async (_e, device: unknown) => {
    await pedir({ cmd: 'unpair', device: txt(device, 80) })
  })
  ipcMain.handle('tel:abrirPasta', async () => {
    mkdirSync(PASTA_RECEBIDOS, { recursive: true })
    await shell.openPath(PASTA_RECEBIDOS)
  })
}
