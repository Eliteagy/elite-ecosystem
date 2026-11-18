// Leitor do `claude -p --output-format stream-json --verbose --include-partial-messages`. Puro: recebe pedacos de stdout.
import type { Tokens } from '../../shared/tipos'

export type EvStream =
  | { k: 'texto'; texto: string }
  | { k: 'ferramenta'; nome: string }
  | { k: 'resultado'; custoUsd: number | null; tokens: Tokens; texto: string; erro: boolean }

export function tokensDeUsage(u: unknown): Tokens {
  const o = (typeof u === 'object' && u !== null ? u : {}) as Record<string, unknown>
  const n = (k: string): number => (typeof o[k] === 'number' ? (o[k] as number) : 0)
  const t: Tokens = { entrada: n('input_tokens'), cacheCriacao: n('cache_creation_input_tokens'), cacheLeitura: n('cache_read_input_tokens'), saida: n('output_tokens'), total: 0 }
  t.total = t.entrada + t.cacheCriacao + t.cacheLeitura + t.saida
  return t
}

export class LeitorStream {
  private resto = ''
  private viuDelta = false
  push(pedaco: string): EvStream[] {
    this.resto += pedaco
    const linhas = this.resto.split('\n')
    this.resto = linhas.pop() ?? ''
    return linhas.flatMap((l) => this.linha(l))
  }
  fim(): EvStream[] {
    const l = this.resto
    this.resto = ''
    return this.linha(l)
  }
  private linha(l: string): EvStream[] {
    const s = l.trim()
    if (!s) return []
    let j: Record<string, unknown>
    try {
      const p: unknown = JSON.parse(s)
      if (typeof p !== 'object' || p === null) return []
      j = p as Record<string, unknown>
    } catch {
      return []
    }
    if (j.type === 'stream_event') {
      const ev = j.event as { type?: string; delta?: { type?: string; text?: string } } | undefined
      if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && typeof ev.delta.text === 'string') {
        this.viuDelta = true
        return [{ k: 'texto', texto: ev.delta.text }]
      }
      return []
    }
    if (j.type === 'assistant') {
      const blocos = ((j.message as { content?: unknown[] } | undefined)?.content ?? []) as Array<{ type?: string; text?: string; name?: string }>
      const out: EvStream[] = []
      for (const b of blocos) {
        if (b.type === 'text' && typeof b.text === 'string' && !this.viuDelta) out.push({ k: 'texto', texto: b.text })
        if (b.type === 'tool_use' && typeof b.name === 'string') out.push({ k: 'ferramenta', nome: b.name })
      }
      this.viuDelta = false
      return out
    }
    if (j.type === 'result') {
      return [{ k: 'resultado', custoUsd: typeof j.total_cost_usd === 'number' ? j.total_cost_usd : null, tokens: tokensDeUsage(j.usage), texto: typeof j.result === 'string' ? j.result : '', erro: j.is_error === true }]
    }
    return []
  }
}
