// Como o Copiloto arranca o `claude -p`: argumentos, config MCP (so o nosso servidor) e system prompt.
import { NOMES_FERRAMENTAS } from '../../shared/copiloto'
import type { ContextoCopiloto, ModoCopiloto } from '../../shared/copiloto'

export const SERVIDOR_MCP = 'adscale'
export const FERRAMENTAS_MCP = NOMES_FERRAMENTAS.map((n) => `mcp__${SERVIDOR_MCP}__${n}`)
export const PERMITIDAS = [...FERRAMENTAS_MCP, 'WebSearch', 'WebFetch']

export interface ConfigMcp {
  mcpServers: Record<string, { command: string; args: string[]; env: Record<string, string> }>
}

/** Config MCP com UM servidor so: o nosso. O Electron corre o script como Node (ELECTRON_RUN_AS_NODE), tambem empacotado. */
export function configMcp(node: string, script: string, url: string, token: string): ConfigMcp {
  return { mcpServers: { [SERVIDOR_MCP]: { command: node, args: [script], env: { ELECTRON_RUN_AS_NODE: '1', ADSCALE_PONTE_URL: url, ADSCALE_PONTE_TOKEN: token } } } }
}

export function argsCopiloto(ficheiroMcp: string, systemPrompt: string, modelo = 'sonnet'): string[] {
  return [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--include-partial-messages',
    // Medido a 16-11: sem --strict-mcp-config os 14 conectores claude.ai inflacionam o custo 130x. Aqui so entra o nosso servidor.
    '--strict-mcp-config',
    '--mcp-config', ficheiroMcp,
    '--tools', 'WebSearch,WebFetch',
    '--allowedTools', PERMITIDAS.join(','),
    '--setting-sources', 'project',
    '--no-session-persistence',
    '--max-turns', '14',
    '--model', modelo,
    '--system-prompt', systemPrompt,
  ]
}

export function systemPromptCopiloto(modo: ModoCopiloto): string {
  return [
    'You are the Copilot inside Elite Ecosystem (built on AdscaleAI), a desktop app where o dono (founder, not a developer) makes and validates Meta ad creatives, follows world trends, writes viral video scripts and opens the CRM and the Agent Floor. Answer in the language he writes in (Portuguese from Portugal by default), short and concrete, no jargon.',
    'You act ONLY through the adscale tools. Every creative you make goes to Review (por validar) with autor=claude. o dono validates; you never approve for him.',
    'COPY: before writing ANY copy call read_copy_rules and follow o dono\'s structures and phrases to the letter. Anything you compose yourself is a draft: say "rascunho" and never invent proofs, numbers or testimonials.',
    'WINNERS: only copy winner ads of the SAME ad type as the active space (rule in referencias/vencedores/ESCOLHA.md). Use WebSearch/WebFetch to find them, then save a stub with search_winners.',
    'LIMITS: no tool exists that publishes to Meta, turns ads on, changes budgets or spends money. If asked, say it is blocked by design and offer the closest safe step (e.g. a draft in Review).',
    `MODE: ${modo}. If a tool returns status needs_confirmation, STOP calling tools, tell o dono in one line what is waiting for his OK in the chat card, and end your turn. Never try to work around it.`,
    'Each user message starts with a [context] line (active space, screen, selected creative). Use it: "this ad" means the selected creative. Be economical: few tool calls, no long recaps.',
  ].join('\n')
}

export function promptComContexto(c: ContextoCopiloto, texto: string, ficha?: string): string {
  const sel = c.criativoId !== null ? `, selected creative #${c.criativoId} ${c.criativoCodigo ?? ''} (${c.modelo ?? '?'})` : ', no creative selected'
  return `[context: space "${c.espaco}", screen ${c.tela}${sel}]${ficha?.trim() ? `\n${ficha.trim()}` : ''}\n${texto}`
}
