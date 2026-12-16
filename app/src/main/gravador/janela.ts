import { BrowserWindow, desktopCapturer, globalShortcut, screen, webContents, type Session } from 'electron'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import type { ComandoBarra, FonteGravacao } from '../../shared/gravador'
import { ALTURA_BARRA, type Barra } from './servico'

/** Peças do Electron do gravador (a lógica testável está em servico.ts). */

const LARGURA = 680

export async function fontesReais(): Promise<FonteGravacao[]> {
  const s = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: false })
  return s
    .filter((x) => x.name && !/^Elite Ecosystem/.test(x.name) && x.name !== 'Gravador')
    .slice(0, 40)
    .map((x) => ({ id: x.id, nome: x.name.slice(0, 120), tipo: x.id.startsWith('screen:') ? 'ecra' : 'janela', miniatura: x.thumbnail.toDataURL() }))
}

/**
 * A barra fica por cima de tudo, no topo do ecrã principal, e escondida da captura do Windows
 * (setContentProtection): não aparece no vídeo nem no Meet se o Gui partilhar o ecrã.
 */
export function abrirBarraReal(o: { preload: string; urlDev: string | undefined; html: string }, aoFechar: () => void): Barra {
  const area = screen.getPrimaryDisplay().workArea
  const w = new BrowserWindow({
    width: LARGURA,
    height: ALTURA_BARRA,
    x: Math.round(area.x + (area.width - LARGURA) / 2),
    y: area.y + 10,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    title: 'Gravador',
    show: false,
    webPreferences: { preload: o.preload, contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, backgroundThrottling: false },
  })
  w.setAlwaysOnTop(true, 'screen-saver')
  w.setContentProtection(true)
  w.setVisibleOnAllWorkspaces(true)
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  w.webContents.on('will-navigate', (e) => e.preventDefault())
  w.once('ready-to-show', () => w.showInactive())
  let fechada = false
  w.on('closed', () => {
    if (!fechada) aoFechar()
    fechada = true
  })
  if (o.urlDev) void w.loadURL(`${o.urlDev}?barra=gravador`)
  else void w.loadFile(o.html, { query: { barra: 'gravador' } })
  const idConteudo = w.webContents.id
  return {
    idConteudo,
    enviar: (c) => {
      if (w.isDestroyed()) return
      if (c === 'nota') w.focus()
      w.webContents.send('gravador:comando', c)
    },
    altura: (px) => {
      if (w.isDestroyed()) return
      const [x, y] = w.getPosition()
      w.setBounds({ x: x!, y: y!, width: LARGURA, height: px })
      if (px > ALTURA_BARRA) w.focus()
    },
    fechar: () => {
      fechada = true
      if (!w.isDestroyed()) w.destroy()
    },
  }
}

/** Ctrl+Shift+N escreve uma nota, Ctrl+Shift+M marca o momento: só enquanto se grava. */
export const atalhosReais = {
  ligar(c: (x: ComandoBarra) => void): void {
    globalShortcut.register('CommandOrControl+Shift+N', () => c('nota'))
    globalShortcut.register('CommandOrControl+Shift+M', () => c('momento'))
  },
  desligar(): void {
    globalShortcut.unregister('CommandOrControl+Shift+N')
    globalShortcut.unregister('CommandOrControl+Shift+M')
  },
}

export function remontarFfmpeg(ffmpeg: string) {
  return (entrada: string, saida: string): Promise<void> =>
    new Promise((ok, falha) => {
      execFile(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', entrada, '-c', 'copy', saida], { windowsHide: true, timeout: 30 * 60_000 }, (e) => (e ? falha(e) : ok()))
    })
}

/**
 * getDisplayMedia na barra: o ecrã ou a janela que o Gui escolheu e o som do PC (loopback, só Windows).
 * Qualquer outro pedido (outra janela, outro site) é recusado.
 */
export function ligarCapturaEcra(ses: Session, fontePara: (idConteudo: number) => string | null): void {
  ses.setDisplayMediaRequestHandler((req, cb) => {
    const wc = req.frame ? webContents.fromFrame(req.frame) : null
    const id = wc ? fontePara(wc.id) : null
    if (!id) return cb({})
    desktopCapturer
      .getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } })
      .then((s) => {
        const f = s.find((x) => x.id === id)
        // A janela escolhida pode ter fechado entretanto: sem ela, recusa (a barra avisa).
        if (!f) return cb({})
        cb({ video: f, audio: 'loopback' })
      })
      .catch(() => cb({}))
  })
}

export const pastaGravacoes = (dados: string): string => join(dados, 'gravacoes')
