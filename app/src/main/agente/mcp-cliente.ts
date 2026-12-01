import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type { ServidorMcp } from './ferramentas'

/**
 * Cliente MCP mínimo (stdio, JSON-RPC por linhas) para o main chamar um servidor diretamente,
 * sem gastar turnos do Claude a fazer polling (ex.: referencias-video demora minutos).
 */
export class ClienteMcp {
  private filho: ChildProcessWithoutNullStreams | null = null
  private resto = ''
  private n = 0
  private espera = new Map<number, { ok: (v: unknown) => void; falha: (e: Error) => void }>()

  constructor(private readonly s: ServidorMcp) {}

  async ligar(): Promise<void> {
    const f = spawn(this.s.command, this.s.args, { env: this.s.env, shell: false, windowsHide: true })
    this.filho = f
    f.stdout.on('data', (d: Buffer) => this.ler(d.toString('utf8')))
    f.stderr.on('data', () => undefined)
    f.on('error', (e) => this.falharTudo(e))
    f.on('close', () => this.falharTudo(new Error('O servidor MCP fechou.')))
    await this.pedir('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'elite-ecosystem', version: '1' } }, 30_000)
    this.enviar({ jsonrpc: '2.0', method: 'notifications/initialized' })
  }

  /** Chama uma ferramenta e devolve o texto do resultado (o conteúdo de tipo "text" junto). */
  async chamar(nome: string, args: Record<string, unknown>, timeoutMs = 120_000): Promise<string> {
    const r = (await this.pedir('tools/call', { name: nome, arguments: args }, timeoutMs)) as { content?: Array<{ type: string; text?: string }>; isError?: boolean }
    const texto = (r.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('\n')
    if (r.isError) throw new Error(texto.slice(0, 300) || `${nome} falhou`)
    return texto
  }

  fechar(): void {
    const f = this.filho
    this.filho = null
    if (!f || f.pid === undefined) return
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(f.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    else f.kill('SIGKILL')
  }

  private pedir(method: string, params: unknown, timeoutMs: number): Promise<unknown> {
    const id = ++this.n
    return new Promise((ok, falha) => {
      const t = setTimeout(() => {
        this.espera.delete(id)
        falha(new Error(`${method}: sem resposta em ${Math.round(timeoutMs / 1000)} s`))
      }, timeoutMs)
      this.espera.set(id, { ok: (v) => (clearTimeout(t), ok(v)), falha: (e) => (clearTimeout(t), falha(e)) })
      this.enviar({ jsonrpc: '2.0', id, method, params })
    })
  }

  private enviar(m: unknown): void {
    this.filho?.stdin.write(`${JSON.stringify(m)}\n`)
  }

  private ler(pedaco: string): void {
    this.resto += pedaco
    const linhas = this.resto.split('\n')
    this.resto = linhas.pop() ?? ''
    for (const l of linhas) {
      let m: { id?: number; result?: unknown; error?: { message?: string } }
      try {
        m = JSON.parse(l) as typeof m
      } catch {
        continue
      }
      if (typeof m.id !== 'number') continue
      const e = this.espera.get(m.id)
      if (!e) continue
      this.espera.delete(m.id)
      if (m.error) e.falha(new Error(m.error.message ?? 'erro MCP'))
      else e.ok(m.result)
    }
  }

  private falharTudo(e: Error): void {
    for (const x of this.espera.values()) x.falha(e)
    this.espera.clear()
  }
}
