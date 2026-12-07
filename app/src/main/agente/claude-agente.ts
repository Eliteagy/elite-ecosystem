import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Tokens } from '../../shared/tipos'
import { classificarErroTexto } from '../motor/claude'
import type { ExecutorStream } from '../copiloto/servico'
import { LeitorStream } from '../copiloto/stream'
import type { ServidorMcp } from './ferramentas'

/**
 * Corre o `claude -p` como agente de leitura: só os servidores MCP que lhe damos (--strict-mcp-config),
 * só as ferramentas da lista (--allowedTools, nada de Bash/Edit/Write), sem hooks do utilizador
 * (--setting-sources project) e sem sessão guardada. O texto sai em stream.
 */

export interface PedidoAgente {
  bin: string
  pasta: string
  sistema: string
  prompt: string
  servidores: Record<string, ServidorMcp>
  /** Ferramentas permitidas (nomes completos, ex.: mcp__obscura__browser_navigate, WebSearch). */
  permitidas: string[]
  /** Ferramentas nativas do Claude Code disponíveis (só WebSearch/WebFetch). */
  nativas: Array<'WebSearch' | 'WebFetch' | 'Read'>
  modelo?: string
  maxTurnos?: number
  timeoutMs?: number
  signal?: AbortSignal
  aoTexto?: (t: string) => void
  aoFerramenta?: (nome: string) => void
}

export interface ResultadoAgente {
  texto: string
  custoUsd: number | null
  tokens: Tokens
  ferramentas: string[]
  ms: number
  erro?: string
}

export function argsAgente(ficheiroMcp: string, p: Pick<PedidoAgente, 'sistema' | 'permitidas' | 'nativas' | 'modelo' | 'maxTurnos'>): string[] {
  return [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--strict-mcp-config',
    '--mcp-config', ficheiroMcp,
    '--tools', p.nativas.join(','),
    '--allowedTools', p.permitidas.join(','),
    '--setting-sources', 'project',
    '--no-session-persistence',
    '--max-turns', String(p.maxTurnos ?? 20),
    '--model', p.modelo ?? 'sonnet',
    '--system-prompt', p.sistema,
  ]
}

export async function correrAgente(p: PedidoAgente, executor: ExecutorStream): Promise<ResultadoAgente> {
  const t0 = Date.now()
  mkdirSync(p.pasta, { recursive: true })
  const mcp = join(p.pasta, `mcp-${process.pid}-${t0}.json`)
  writeFileSync(mcp, JSON.stringify({ mcpServers: p.servidores }))
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), p.timeoutMs ?? 300_000)
  p.signal?.addEventListener('abort', () => ac.abort(), { once: true })
  const leitor = new LeitorStream()
  let texto = ''
  let final = ''
  let custo: number | null = null
  let tokens: Tokens = { entrada: 0, cacheCriacao: 0, cacheLeitura: 0, saida: 0, total: 0 }
  let erro: string | undefined
  const ferramentas: string[] = []
  const tratar = (evs: ReturnType<LeitorStream['push']>): void => {
    for (const e of evs) {
      if (e.k === 'texto') {
        texto += e.texto
        p.aoTexto?.(e.texto)
      } else if (e.k === 'ferramenta') {
        ferramentas.push(e.nome)
        p.aoFerramenta?.(e.nome)
      } else {
        custo = e.custoUsd
        tokens = e.tokens
        final = e.texto
        if (e.erro) erro = classificarErroTexto(e.texto)?.mensagem ?? `O Claude devolveu um erro: ${e.texto.slice(0, 200)}`
      }
    }
  }
  try {
    const r = await executor(p.bin, argsAgente(mcp, p), { cwd: p.pasta, input: p.prompt, signal: ac.signal, onStdout: (s) => tratar(leitor.push(s)) })
    tratar(leitor.fim())
    if (r.erroSpawn) erro = r.erroSpawn === 'ENOENT' ? 'O Claude Code não foi encontrado.' : `Não consegui arrancar o Claude: ${r.erroSpawn}`
    else if (ac.signal.aborted) erro = p.signal?.aborted ? 'Parado.' : 'Demorou demasiado e foi parado.'
    else if (!erro && custo === null) erro = classificarErroTexto(r.stderr)?.mensagem ?? `O Claude não deu resultado (saída ${String(r.code)}): ${r.stderr.slice(-200)}`
  } finally {
    clearTimeout(timer)
  }
  // O texto final do `result` é a última mensagem; o stream junta todas (incluindo "vou abrir a página…").
  return { texto: final.trim() || texto.trim(), custoUsd: custo, tokens, ferramentas, ms: Date.now() - t0, ...(erro ? { erro } : {}) }
}
