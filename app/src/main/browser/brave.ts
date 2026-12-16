import { spawn } from 'node:child_process'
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
