import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { idBraveValido, LIMITES_BROWSER, portaDevTools, separadoresBrave, urlPermitida, type SeparadorBrave } from '../../shared/browser'

export const BRAVE_EXE = 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'

const dorme = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/**
 * Brave Elite: o Brave verdadeiro num perfil só da Ecosystem (pasta própria, separada do Brave normal do Gui).
 * A Google deixa iniciar sessão (é um browser a sério) e a app lê as páginas pela porta de depuração,
 * que o Brave abre só em 127.0.0.1. A app liga-se só quando a IA lê uma página: nunca durante o login.
 */
export class BraveElite {
  /** Brave aberto sem porta, só para os logins (a Google às vezes recusa o login com a porta de depuração aberta). */
  private login: ChildProcess | null = null

  constructor(
    private readonly perfil: string,
    private readonly exe: string = BRAVE_EXE,
  ) {}

  instalado(): boolean {
    return existsSync(this.exe)
  }

  private porta(): number | null {
    try {
      return portaDevTools(readFileSync(join(this.perfil, 'DevToolsActivePort'), 'utf8'))
    } catch {
      return null
    }
  }

  private async pedir(caminho: string, metodo: 'GET' | 'PUT' = 'GET'): Promise<Response> {
    const p = this.porta()
    if (!p) throw new Error('O Brave Elite não está aberto.')
    const r = await fetch(`http://127.0.0.1:${p}${caminho}`, { method: metodo, signal: AbortSignal.timeout(3_000) })
    if (!r.ok) throw new Error(`O Brave Elite respondeu ${r.status}.`)
    return r
  }

  emLogin(): boolean {
    return !!this.login && this.login.exitCode === null
  }

  async aberto(): Promise<boolean> {
    try {
      await this.pedir('/json/version')
      return true
    } catch {
      return false
    }
  }

  private async listaBruta(): Promise<unknown> {
    return (await this.pedir('/json/list')).json()
  }

  async separadores(): Promise<SeparadorBrave[]> {
    if (!(await this.aberto())) return []
    return separadoresBrave(await this.listaBruta())
  }

  async ativar(id: unknown): Promise<void> {
    if (!idBraveValido(id)) throw new Error('Separador inválido.')
    await this.pedir(`/json/activate/${id}`)
  }

  /** Abre o Brave Elite (se ainda não estiver aberto) e o URL num separador novo; sem URL, traz o Brave para a frente. */
  async abrir(url?: unknown): Promise<void> {
    if (url !== undefined && !urlPermitida(url)) throw new Error('Só se abrem endereços http ou https.')
    if (!this.instalado()) throw new Error('O Brave não está instalado neste PC.')
    if (this.emLogin()) throw new Error('O Brave está aberto para os logins: carrega em "Pronto" quando acabares.')
    if (await this.aberto()) {
      if (typeof url === 'string') await this.pedir(`/json/new?${encodeURIComponent(url)}`, 'PUT')
      else {
        const primeiro = (await this.separadores())[0]
        if (primeiro) await this.ativar(primeiro.id)
      }
      return
    }
    mkdirSync(this.perfil, { recursive: true })
    // a porta da sessão anterior já não serve: o Brave escreve uma nova ao arrancar
    rmSync(join(this.perfil, 'DevToolsActivePort'), { force: true })
    const args = [`--user-data-dir=${this.perfil}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check']
    spawn(this.exe, typeof url === 'string' ? [...args, url] : args, { detached: true, stdio: 'ignore', windowsHide: false }).unref()
    for (let i = 0; i < 60; i++) {
      await dorme(250)
      if (await this.aberto()) return
    }
    throw new Error('O Brave Elite não arrancou a tempo. Tenta outra vez.')
  }

  /** Fecha o Brave Elite com calma (Browser.close), para gravar cookies e sessões. */
  private async fechar(): Promise<void> {
    if (!(await this.aberto())) return
    const v = (await (await this.pedir('/json/version')).json()) as { webSocketDebuggerUrl?: unknown }
    const p = this.porta()
    if (typeof v.webSocketDebuggerUrl !== 'string' || !v.webSocketDebuggerUrl.startsWith(`ws://127.0.0.1:${p}/devtools/browser/`)) throw new Error('Não consegui fechar o Brave Elite. Fecha-o à mão.')
    await enviar(v.webSocketDebuggerUrl, 'Browser.close', true)
    for (let i = 0; i < 40 && (await this.aberto()); i++) await dorme(250)
    await dorme(1_000)
  }

  /**
   * Modo login: fecha o Brave Elite e abre-o SEM porta de depuração na página de login da Google.
   * O Gui entra nas contas à mão (a app nunca vê nem escreve passwords) e depois carrega em "Pronto".
   */
  async abrirParaLogin(url: unknown = 'https://accounts.google.com/'): Promise<void> {
    if (!urlPermitida(url)) throw new Error('Só se abrem endereços http ou https.')
    if (!this.instalado()) throw new Error('O Brave não está instalado neste PC.')
    if (this.emLogin()) {
      // o Brave já aberto recebe o URL e abre-o num separador; este processo sai logo
      spawn(this.exe, [`--user-data-dir=${this.perfil}`, url], { detached: true, stdio: 'ignore' }).unref()
      return
    }
    await this.fechar()
    mkdirSync(this.perfil, { recursive: true })
    rmSync(join(this.perfil, 'DevToolsActivePort'), { force: true })
    const filho = spawn(this.exe, [`--user-data-dir=${this.perfil}`, '--no-first-run', '--no-default-browser-check', url], { stdio: 'ignore', windowsHide: false })
    filho.on('exit', () => {
      if (this.login === filho) this.login = null
    })
    filho.on('error', () => {
      if (this.login === filho) this.login = null
    })
    this.login = filho
  }

  /** "Pronto": fecha a janela de login com calma (como clicar no X) e reabre o Brave Elite normal, com as sessões guardadas. */
  async terminarLogin(): Promise<void> {
    const filho = this.login
    if (filho && filho.exitCode === null && filho.pid) {
      // fecho normal (como clicar no X de cada janela): o Brave grava os cookies antes de sair; nunca à força
      for (let i = 0; i < 60 && filho.exitCode === null; i++) {
        if (i % 8 === 0) fecharJanelas(filho.pid)
        await dorme(250)
      }
      if (filho.exitCode === null) throw new Error('O Brave não fechou. Fecha a janela dele e carrega outra vez em "Pronto".')
      await dorme(1_000)
    }
    this.login = null
    await this.abrir()
  }

  /** Texto visível de um separador (só leitura: um Runtime.evaluate, com tempo e tamanho limitados). */
  async lerSeparador(id: unknown): Promise<{ url: string; titulo: string; texto: string }> {
    if (!idBraveValido(id)) throw new Error('Separador inválido.')
    const p = this.porta()
    const bruta = (await this.listaBruta()) as Array<{ id?: unknown; webSocketDebuggerUrl?: unknown }>
    const sep = separadoresBrave(bruta).find((s) => s.id === id)
    const ws = Array.isArray(bruta) ? bruta.find((x) => x?.id === id)?.webSocketDebuggerUrl : undefined
    if (!sep || typeof ws !== 'string' || ws !== `ws://127.0.0.1:${p}/devtools/page/${id}`) throw new Error('Esse separador do Brave já fechou.')
    const texto = await avaliar(ws, 'document.body ? document.body.innerText : ""')
    return { url: sep.url, titulo: sep.titulo, texto: typeof texto === 'string' ? texto.slice(0, LIMITES_BROWSER.textoPagina * 2) : '' }
  }
}

/** Pede a cada janela do processo que feche (WM_CLOSE). O pid é um número nosso, nunca texto de fora. */
function fecharJanelas(pid: number): void {
  if (!Number.isInteger(pid) || pid <= 0) return
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { [void]$p.CloseMainWindow() }`], { windowsHide: true, timeout: 5_000 }, () => {})
}

/** Um só comando por WebSocket, com limite; se `semResposta`, basta ter enviado (ex.: Browser.close fecha a ligação). */
function enviar(url: string, metodo: string, semResposta = false): Promise<void> {
  return new Promise((ok, falha) => {
    const ws = new WebSocket(url)
    const t = setTimeout(() => {
      try {
        ws.close()
      } catch {
        // já fechada
      }
      falha(new Error('O Brave Elite não respondeu a tempo.'))
    }, 5_000)
    ws.onopen = () => {
      ws.send(JSON.stringify({ id: 1, method: metodo }))
      if (semResposta) {
        clearTimeout(t)
        ok()
      }
    }
    ws.onerror = () => {
      clearTimeout(t)
      if (semResposta) ok()
      else falha(new Error('Não consegui ligar ao Brave Elite.'))
    }
    ws.onmessage = () => {
      clearTimeout(t)
      try {
        ws.close()
      } catch {
        // já fechada
      }
      ok()
    }
  })
}

/** Uma só avaliação por WebSocket, com limite de 8 s; fecha sempre a ligação. */
function avaliar(url: string, expressao: string): Promise<unknown> {
  return new Promise((ok, falha) => {
    const ws = new WebSocket(url)
    const fim = (f: () => void): void => {
      clearTimeout(t)
      try {
        ws.close()
      } catch {
        // já fechada
      }
      f()
    }
    const t = setTimeout(() => fim(() => falha(new Error('A página do Brave não respondeu a tempo.'))), 8_000)
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expressao, returnByValue: true } }))
    ws.onerror = () => fim(() => falha(new Error('Não consegui ligar ao Brave Elite.')))
    ws.onmessage = (ev) => {
      let m: { id?: number; result?: { result?: { value?: unknown } }; error?: { message?: string } }
      try {
        m = JSON.parse(String(ev.data)) as typeof m
      } catch {
        return
      }
      if (m.id !== 1) return
      fim(() => (m.error ? falha(new Error(m.error.message ?? 'Erro do Brave.')) : ok(m.result?.result?.value)))
    }
  })
}
