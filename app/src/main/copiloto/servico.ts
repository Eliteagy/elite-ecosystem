// Servico do Copiloto: um pedido de cada vez. Arranca o `claude -p` (subscricao, nunca chave de API), liga-o a ponte local,
// transmite o texto, guarda a conversa por espaco e regista o custo em registo_motor (papel 'copiloto').
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Cartao, ContextoCopiloto, EventoCopiloto, MensagemCopiloto, ModoCopiloto } from '../../shared/copiloto'
import { ehModo } from '../../shared/copiloto'
import type { NovoRegistoMotor } from '../../shared/tipos'
import { SERVIDORES, type ServidorMcp } from '../agente/ferramentas'
import { classificarErroTexto } from '../motor/claude'
import { alarmeCusto } from '../motor/custo'
import type { Resolver } from '../motor/resolver'
import { argsCopiloto, configMcp, promptComContexto, systemPromptCopiloto } from './claude-cop'
import type { NucleoCopiloto, RespostaPonte } from './nucleo'
import { criarPonte, type Ponte } from './ponte'
import { LeitorStream } from './stream'

export interface OpcoesStream {
  cwd: string
  input: string
  signal: AbortSignal
  onStdout: (s: string) => void
}
export type ExecutorStream = (bin: string, args: string[], o: OpcoesStream) => Promise<{ code: number | null; stderr: string; erroSpawn?: string }>

export const executorReal: ExecutorStream = (bin, args, o) =>
  new Promise((resolve) => {
    let stderr = ''
    let feito = false
    const fim = (r: { code: number | null; stderr: string; erroSpawn?: string }): void => {
      if (!feito) {
        feito = true
        resolve(r)
      }
    }
    const child = spawn(bin, args, { cwd: o.cwd, shell: false, windowsHide: true, env: process.env })
    child.stdout.on('data', (d: Buffer) => o.onStdout(d.toString('utf8')))
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString('utf8')))
    child.on('error', (e) => fim({ code: null, stderr, erroSpawn: (e as NodeJS.ErrnoException).code ?? String(e) }))
    child.on('close', (code) => fim({ code, stderr }))
    child.stdin.on('error', () => undefined)
    child.stdin.end(o.input)
    o.signal.addEventListener(
      'abort',
      () => {
        if (process.platform === 'win32' && child.pid !== undefined) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
        else child.kill('SIGKILL')
        fim({ code: null, stderr })
      },
      { once: true },
    )
  })

export interface RepoServico {
  lerConfig(c: string): string | null
  gravarConfig(c: string, v: string): void
  guardarMensagemCopiloto(espacoId: number, papel: MensagemCopiloto['papel'], conteudo: string, extra?: string | null, custoUsd?: number | null, tokens?: number | null): number
  atualizarExtraMensagem(id: number, extra: string): void
  expirarConfirmacoes(): void
  gastoHoje(): number
  registarMotor(r: NovoRegistoMotor): number
}
export interface DepsServico {
  repo: RepoServico
  nucleo: NucleoCopiloto
  resolver: Resolver
  executor: ExecutorStream
  pasta: string
  scriptMcp: string
  /** Browser Obscura para ler a web (por defeito o instalado; null = sem Obscura). */
  obscura?: ServidorMcp | null
  node: string
  emitir: (e: EventoCopiloto) => void
  /** O contexto do pedido em curso; o nucleo le-o daqui. */
  definirContexto: (c: ContextoCopiloto | null) => void
  /** O bloco "Ficha do negocio" do espaco activo (vazio se nada preenchido). */
  fichaTexto?: (espacoId: number) => string
  timeoutMs?: number
}

export class ServicoCopiloto {
  private ponte: Ponte | null = null
  private ac: AbortController | null = null
  private pedido = 0
  private msgConfirm = new Map<string, number>()
  private ctx: ContextoCopiloto | null = null
  private texto = ''
  private pedidoAtual = 0
  constructor(private d: DepsServico) {
    d.repo.expirarConfirmacoes()
  }

  modo(): ModoCopiloto {
    const v = this.d.repo.lerConfig('copiloto_modo')
    return ehModo(v) ? v : 'ask'
  }
  definirModo(m: ModoCopiloto): ModoCopiloto {
    this.d.repo.gravarConfig('copiloto_modo', m)
    return m
  }

  private async garantirPonte(): Promise<Ponte> {
    return (this.ponte ??= await criarPonte(this.d.nucleo, (n, a) => this.aoChamar(n, a)))
  }

  private guardarTexto(custo: number | null = null, tokens: number | null = null): void {
    if (!this.ctx) return
    if (this.texto.trim() || custo !== null) this.d.repo.guardarMensagemCopiloto(this.ctx.espacoId, 'assistant', this.texto.trim(), null, custo, tokens)
    this.texto = ''
  }

  private cartaoPersistido(c: Cartao): void {
    if (!this.ctx) return
    this.guardarTexto()
    this.d.repo.guardarMensagemCopiloto(this.ctx.espacoId, 'card', c.titulo, JSON.stringify(c))
    this.d.emitir({ tipo: 'cartao', pedido: this.pedidoAtual, cartao: c })
  }

  /** Cada chamada de ferramenta vinda do Claude passa por aqui: o nucleo decide, nos mostramos. */
  private async aoChamar(nome: string, args: Record<string, unknown>): Promise<RespostaPonte> {
    const r = await this.d.nucleo.chamar(nome, args)
    if (!this.ctx) return r
    if (r.status === 'ok' && r.cartao) this.cartaoPersistido(r.cartao)
    else if (r.status === 'needs_confirmation') {
      this.guardarTexto()
      const extra = JSON.stringify({ id: r.id, ferramenta: nome, resumo: r.resumo, estado: 'pending' })
      this.msgConfirm.set(r.id, this.d.repo.guardarMensagemCopiloto(this.ctx.espacoId, 'confirm', r.resumo, extra))
      this.d.emitir({ tipo: 'confirmar', pedido: this.pedidoAtual, id: r.id, ferramenta: nome, resumo: r.resumo })
    } else if (r.status === 'refused') this.cartaoPersistido({ ferramenta: nome, titulo: 'Blocked', itens: [], nota: r.motivo })
    return r
  }

  async enviar(texto: string, ctx: ContextoCopiloto, aprovarLimite: boolean): Promise<{ ok: boolean; erro?: string }> {
    if (this.ac) return { ok: false, erro: 'The copilot is still answering.' }
    const lim = Number(this.d.repo.lerConfig('limite_diario_usd') ?? 0)
    const gasto = this.d.repo.gastoHoje()
    if (lim > 0 && gasto >= lim && !aprovarLimite) {
      this.d.emitir({ tipo: 'limite', pedido: this.pedido + 1, gasto, limite: lim })
      return { ok: false, erro: 'limit' }
    }
    const bin = this.d.resolver.claude()
    if (!bin) return { ok: false, erro: 'Claude Code was not found. Install it or set CLAUDE_BIN to the full path of claude.exe.' }
    this.ctx = ctx
    this.d.definirContexto(ctx)
    this.texto = ''
    const pedido = (this.pedidoAtual = ++this.pedido)
    this.d.repo.guardarMensagemCopiloto(ctx.espacoId, 'user', texto, JSON.stringify(ctx))
    const ac = (this.ac = new AbortController())
    const t0 = Date.now()
    const timer = setTimeout(() => ac.abort(), this.d.timeoutMs ?? 240_000)
    let custo: number | null = null
    let tok = 0
    let erro: string | undefined
    let det = { entrada: 0, cacheCriacao: 0, cacheLeitura: 0, saida: 0, total: 0 }
    try {
      const ponte = await this.garantirPonte()
      mkdirSync(this.d.pasta, { recursive: true })
      const mcp = join(this.d.pasta, 'mcp.json')
      const obscura = this.d.obscura === undefined ? SERVIDORES.obscura() : this.d.obscura
      writeFileSync(mcp, JSON.stringify(configMcp(this.d.node, this.d.scriptMcp, ponte.url, ponte.token, obscura)))
      const leitor = new LeitorStream()
      const tratar = (evs: ReturnType<LeitorStream['push']>): void => {
        for (const e of evs) {
          if (e.k === 'texto') {
            this.texto += e.texto
            this.d.emitir({ tipo: 'texto', pedido, texto: e.texto })
          } else if (e.k === 'resultado') {
            custo = e.custoUsd
            tok = e.tokens.total
            det = e.tokens
            if (e.erro) erro = classificarErroTexto(e.texto)?.mensagem ?? `Claude reported an error: ${e.texto.slice(0, 200)}`
          }
        }
      }
      const r = await this.d.executor(bin, argsCopiloto(mcp, systemPromptCopiloto(this.modo(), !!obscura), undefined, !!obscura), {
        cwd: this.d.pasta,
        input: promptComContexto(ctx, texto, this.d.fichaTexto?.(ctx.espacoId)),
        signal: ac.signal,
        onStdout: (s) => tratar(leitor.push(s)),
      })
      tratar(leitor.fim())
      if (r.erroSpawn) erro = r.erroSpawn === 'ENOENT' ? 'Claude Code was not found.' : `Could not start Claude: ${r.erroSpawn}`
      else if (ac.signal.aborted) erro = 'Stopped.'
      else if (!erro && custo === null) erro = classificarErroTexto(r.stderr)?.mensagem ?? `Claude gave no result (exit ${String(r.code)}): ${r.stderr.slice(-200)}`
    } catch (e) {
      erro = e instanceof Error ? e.message : String(e)
    } finally {
      clearTimeout(timer)
      this.ac = null
    }
    this.d.repo.registarMotor({
      motor: 'claude',
      papel: 'copiloto',
      ms: Date.now() - t0,
      tokensIn: det.entrada,
      tokensCacheCreate: det.cacheCriacao,
      tokensCacheRead: det.cacheLeitura,
      tokensOut: det.saida,
      tokensTotal: det.total,
      custoUsd: custo,
      ok: !erro,
      erro: erro ?? null,
      alarmeCusto: alarmeCusto(custo),
      espacoId: ctx.espacoId,
    })
    if (erro && !this.texto.trim()) this.texto = erro
    this.guardarTexto(custo, tok)
    this.ctx = null
    this.d.emitir({ tipo: 'fim', pedido, custoUsd: custo, tokens: tok, ...(erro ? { erro } : {}) })
    return erro ? { ok: false, erro } : { ok: true }
  }

  async confirmar(id: string, aprovar: boolean): Promise<{ ok: boolean; erro?: string }> {
    const p = this.d.nucleo.pendente(id)
    const msgId = this.msgConfirm.get(id)
    if (!p) return { ok: false, erro: 'This request expired.' }
    const marcar = (estado: string): void => {
      if (msgId !== undefined) this.d.repo.atualizarExtraMensagem(msgId, JSON.stringify({ id, ferramenta: p.nome, resumo: p.resumo, estado }))
    }
    if (!aprovar) {
      this.d.nucleo.recusar(id)
      marcar('recusado')
      this.d.emitir({ tipo: 'confirmado', pedido: this.pedidoAtual, id, ok: false })
      return { ok: true }
    }
    const r = await this.d.nucleo.aprovar(id)
    if (r.status === 'ok') {
      marcar('aprovado')
      if (r.cartao) this.d.repo.guardarMensagemCopiloto(p.espacoId, 'card', r.cartao.titulo, JSON.stringify(r.cartao))
      this.d.emitir({ tipo: 'confirmado', pedido: this.pedidoAtual, id, ok: true, ...(r.cartao ? { cartao: r.cartao } : {}) })
      return { ok: true }
    }
    const e = r.status === 'error' ? r.erro : r.status === 'refused' ? r.motivo : 'failed'
    marcar('falhou')
    this.d.emitir({ tipo: 'confirmado', pedido: this.pedidoAtual, id, ok: false, erro: e })
    return { ok: false, erro: e }
  }

  parar(): void {
    this.ac?.abort()
  }

  async fechar(): Promise<void> {
    await this.ponte?.fechar()
    this.ponte = null
  }
}
