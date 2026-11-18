import type { ErroMotor, PedidoMotor, Tokens } from '../../shared/tipos'

export const MSG_SEM_SESSAO = 'Claude Code is not signed in. Open a terminal, run `claude`, log in, then try again.'
export const MSG_LIMITE = 'Claude Code usage limit reached. Wait for the limit to reset, then try again.'

export const tokensVazios = (): Tokens => ({ entrada: 0, cacheCriacao: 0, cacheLeitura: 0, saida: 0, total: 0 })

export function argsClaude(p: PedidoMotor): string[] {
  return [
    '-p',
    '--output-format', 'json',
    '--json-schema', JSON.stringify(p.esquema),
    '--tools', '',
    // Medido a 16-11: sem esta flag o `claude -p` carrega os 14 conectores claude.ai (MCP) e, quando ligam a tempo, os schemas entram no prompt:
    // uma sonda de 1 palavra custou 122.891-214.012 tokens de cache_creation (US$0.49-0.86). Com --strict-mcp-config e sem --mcp-config:
    // 0 servidores MCP, ~885 tokens, US$0.0037 por sonda. A subscricao continua a funcionar.
    '--strict-mcp-config',
    '--setting-sources', 'project',
    '--no-session-persistence',
    '--max-turns', '3',
    '--model', p.modelo ?? 'sonnet',
    '--system-prompt', p.systemPrompt,
  ]
}

export interface LeituraMotor {
  saida?: unknown
  erro?: ErroMotor
  custoUsd: number | null
  tokens: Tokens
}

export function classificarErroTexto(texto: string): ErroMotor | null {
  if (/not logged in|not signed in|\/login|log in|authenticat|invalid api key|oauth|\b401\b/i.test(texto))
    return { tipo: 'sem_sessao', mensagem: MSG_SEM_SESSAO }
  if (/limit|quota|rate.?limit|overloaded|\b429\b/i.test(texto)) return { tipo: 'limite', mensagem: MSG_LIMITE }
  return null
}

/** Le o stdout do `claude -p --output-format json`. Nunca inventa: sem structured_output e falha. */
export function lerClaude(stdout: string): LeituraMotor {
  let j: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(stdout)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('nao e objecto')
    j = parsed as Record<string, unknown>
  } catch {
    return {
      custoUsd: null,
      tokens: tokensVazios(),
      erro: { tipo: 'sem_saida', mensagem: `Claude returned output that is not JSON: ${stdout.slice(0, 160)}` },
    }
  }
  const custoUsd = typeof j.total_cost_usd === 'number' ? j.total_cost_usd : null
  const u = (typeof j.usage === 'object' && j.usage !== null ? j.usage : {}) as Record<string, unknown>
  const n = (k: string): number => (typeof u[k] === 'number' ? (u[k] as number) : 0)
  const tokens: Tokens = {
    entrada: n('input_tokens'),
    cacheCriacao: n('cache_creation_input_tokens'),
    cacheLeitura: n('cache_read_input_tokens'),
    saida: n('output_tokens'),
    total: 0,
  }
  tokens.total = tokens.entrada + tokens.cacheCriacao + tokens.cacheLeitura + tokens.saida
  if (j.is_error === true) {
    const texto = typeof j.result === 'string' ? j.result : JSON.stringify(j)
    const e = classificarErroTexto(texto) ?? { tipo: 'falha_processo' as const, mensagem: `Claude reported an error: ${texto.slice(0, 200)}` }
    return { custoUsd, tokens, erro: e }
  }
  if (j.structured_output === undefined || j.structured_output === null)
    return { custoUsd, tokens, erro: { tipo: 'sem_saida', mensagem: 'Claude returned no structured_output.' } }
  return { custoUsd, tokens, saida: j.structured_output }
}
