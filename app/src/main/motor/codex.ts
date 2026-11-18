import type { Tokens } from '../../shared/tipos'
import { classificarErroTexto, tokensVazios } from './claude'
import type { InvocacaoCodex } from './resolver'

/** O Codex exige additionalProperties:false e todos os campos em required, a todos os niveis. */
export function esquemaParaCodex(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(esquemaParaCodex)
  if (typeof s !== 'object' || s === null) return s
  const o: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(s)) o[k] = esquemaParaCodex(v)
  if (o.type === 'object' && typeof o.properties === 'object' && o.properties !== null) {
    o.additionalProperties = false
    o.required = Object.keys(o.properties)
  }
  return o
}

export function argsCodex(esquemaFicheiro: string, saidaFicheiro: string, modelo?: string): string[] {
  const a = ['exec', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'read-only', '--output-schema', esquemaFicheiro, '-o', saidaFicheiro]
  if (modelo) a.push('-m', modelo)
  a.push('-')
  return a
}

export function invocar(inv: InvocacaoCodex, args: string[]): { bin: string; args: string[]; env?: NodeJS.ProcessEnv } {
  if (inv.tipo === 'node') return { bin: inv.bin, args: [inv.script, ...args], env: inv.env }
  return { bin: inv.bin, args: ['/d', '/s', '/c', 'codex', ...args] }
}

export function tokensCodex(texto: string): Tokens {
  const t = tokensVazios()
  const m = /tokens used\s*[:\r\n ]+\s*([\d.,]+)/i.exec(texto)
  if (m?.[1]) t.total = Number(m[1].replace(/[.,]/g, ''))
  return t
}

export function extrairJson(texto: string): unknown {
  try {
    return JSON.parse(texto)
  } catch {
    const i = texto.indexOf('{')
    const f = texto.lastIndexOf('}')
    if (i >= 0 && f > i) return JSON.parse(texto.slice(i, f + 1))
    throw new Error('sem JSON')
  }
}

export { classificarErroTexto }
