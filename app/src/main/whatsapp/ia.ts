// IA real do WhatsApp: Claude primeiro (`claude -p` da subscrição Max, sem ferramentas, saída estruturada),
// Gemini (chave do cofre) quando o Claude falha. É a mesma ordem do Agent Floor (lá o Gemini ia pelo OmniRoute).
import { extrairJson, gerarGemini, MODELO_RAPIDO, type PedidoGemini } from '../elite/gemini'
import type { CorrerProcesso } from '../cerebro/motor'
import type { EscritorIA } from './tipos'

const TIMEOUT_MS = 120_000
const MAX_PROMPT = 60_000

export function argsEscritor(schema: Record<string, unknown>): string[] {
  return [
    '-p',
    '--output-format', 'json',
    '--json-schema', JSON.stringify(schema),
    '--tools', '',
    // Sem conectores MCP nem hooks: só texto, barato e sem acesso a nada (ver motor/claude.ts).
    '--strict-mcp-config',
    '--setting-sources', 'project',
    '--settings', JSON.stringify({ disableAllHooks: true }),
    '--no-session-persistence',
    '--max-turns', '3',
    '--model', 'sonnet',
  ]
}

/** Lê o JSON final do `claude -p`: structured_output quando há schema, senão o JSON dentro do texto. */
export function lerSaidaClaude(stdout: string): unknown {
  let j: Record<string, unknown>
  try {
    const p: unknown = JSON.parse(stdout.trim().split('\n').filter(Boolean).pop() ?? '')
    if (typeof p !== 'object' || p === null) throw new Error('x')
    j = p as Record<string, unknown>
  } catch {
    throw new Error('Resposta do Claude ilegível.')
  }
  if (j.is_error === true) throw new Error(String(j.result ?? 'Erro do Claude').slice(0, 300))
  if (typeof j.structured_output === 'object' && j.structured_output !== null) return j.structured_output
  return extrairJson(String(j.result ?? ''))
}

export interface DepsEscritor {
  claudeBin: () => string | null
  correr: CorrerProcesso
  cwd: string
  chaveGemini: () => Promise<string | null>
  gerar?: (p: PedidoGemini) => Promise<string>
}

export function criarEscritorIA(d: DepsEscritor): EscritorIA {
  const gerar = d.gerar ?? gerarGemini
  return {
    async pedir(prompt, schema) {
      const texto = prompt.slice(0, MAX_PROMPT)
      let erroClaude: unknown = null
      const bin = d.claudeBin()
      if (bin) {
        try {
          const r = await d.correr(bin, argsEscritor(schema), { cwd: d.cwd, input: texto, timeoutMs: TIMEOUT_MS })
          if (r.erroSpawn) throw new Error(`Não consegui arrancar o Claude (${r.erroSpawn}).`)
          if (r.expirou) throw new Error('O Claude demorou mais de 2 minutos.')
          return lerSaidaClaude(r.stdout)
        } catch (e) {
          erroClaude = e
        }
      } else erroClaude = new Error('Não encontrei o Claude Code neste PC.')
      const chave = await d.chaveGemini().catch(() => null)
      if (!chave) throw erroClaude instanceof Error ? erroClaude : new Error('O Claude falhou e não há chave do Gemini em Conta → Ligações.')
      return extrairJson(await gerar({ chave, modelo: MODELO_RAPIDO, prompt: texto, temperatura: 0.6, timeoutMs: 60_000 }))
    },
  }
}
