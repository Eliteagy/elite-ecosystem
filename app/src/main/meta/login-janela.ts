// Embrulho fino do Electron para o login: uma BrowserWindow isolada que so ve dominios da Meta e devolve o redirect.
// Toda a logica testavel esta em login.ts.
import { BrowserWindow } from 'electron'
import { hostPermitido, lerRedirect, type AbrirJanela, type LeituraRedirect } from './login'

const LIMITE_VISIVEL_MS = 5 * 60 * 1000
const LIMITE_SILENCIOSO_MS = 15 * 1000

function abrir(url: string, state: string, escondida: boolean): Promise<LeituraRedirect> {
  return new Promise((resolve) => {
    const win = new BrowserWindow({
      width: 520,
      height: 720,
      show: !escondida,
      autoHideMenuBar: true,
      title: 'Facebook',
      backgroundColor: '#0b0b0c',
      webPreferences: { partition: 'persist:meta-login', sandbox: true, nodeIntegration: false, contextIsolation: true },
    })
    let feito = false
    const acabar = (r: LeituraRedirect): void => {
      if (feito) return
      feito = true
      clearTimeout(tSilencio)
      clearTimeout(tLimite)
      resolve(r)
      if (!win.isDestroyed()) win.destroy()
    }
    const ver = (u: string): void => {
      const r = lerRedirect(u, state)
      if (r) acabar(r)
    }
    const wc = win.webContents
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    const travar = (e: { preventDefault(): void }, u: string): void => {
      if (lerRedirect(u, state)) { e.preventDefault(); ver(u); return }
      if (!hostPermitido(u)) e.preventDefault()
    }
    wc.on('will-navigate', travar)
    wc.on('will-redirect', (e, u) => travar(e, u))
    wc.on('did-redirect-navigation', (_e, u) => ver(u))
    wc.on('did-navigate', (_e, u) => ver(u))
    wc.on('did-navigate-in-page', (_e, u) => ver(u))
    win.on('closed', () => acabar({ ok: false, erro: 'Facebook login window was closed before finishing' }))
    // silenciosa: se a Meta nao redirecionar sozinha em 15 s, precisa do utilizador -> mostra a janela
    const tSilencio = setTimeout(() => { if (escondida && !feito && !win.isDestroyed()) win.show() }, LIMITE_SILENCIOSO_MS)
    const tLimite = setTimeout(() => acabar({ ok: false, erro: 'Facebook login timed out' }), escondida ? LIMITE_SILENCIOSO_MS + LIMITE_VISIVEL_MS : LIMITE_VISIVEL_MS)
    void win.loadURL(url).catch((x: unknown) => {
      // ERR_ABORTED acontece quando travamos/capturamos a navegacao: nao e falha
      if (!feito && !/ERR_ABORTED/.test(String(x))) acabar({ ok: false, erro: `could not open the Facebook login page: ${String(x instanceof Error ? x.message : x).slice(0, 150)}` })
    })
  })
}

export const abrirJanelaLogin: AbrirJanela = (url, state) => abrir(url, state, false)
export const abrirJanelaSilenciosa: AbrirJanela = (url, state) => abrir(url, state, true)
