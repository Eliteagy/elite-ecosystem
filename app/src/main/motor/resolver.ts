import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Como arrancar o Codex: node + .js real do pacote, ou cmd /c como fallback. */
export type InvocacaoCodex =
  | { tipo: 'node'; bin: string; script: string; env?: NodeJS.ProcessEnv }
  | { tipo: 'cmd'; bin: string }

export interface Resolver {
  claude(): string | null
  codex(): InvocacaoCodex | null
}

export interface DepsResolver {
  env: NodeJS.ProcessEnv
  onde(nome: string): string[]
  existe(caminho: string): boolean
  execPath: string
  home: string
}

export function ondeReal(nome: string): string[] {
  try {
    return execFileSync('where', [nome], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

const depsReais = (): DepsResolver => ({
  env: process.env,
  onde: ondeReal,
  existe: existsSync,
  execPath: process.execPath,
  home: homedir(),
})

export function resolverClaude(d: DepsResolver): string | null {
  const cfg = d.env.CLAUDE_BIN
  if (cfg && d.existe(cfg)) return cfg
  const achados = d.onde('claude').filter((p) => /\.exe$/i.test(p))
  if (achados[0]) return achados[0]
  const conhecido = join(d.home, '.local', 'bin', 'claude.exe')
  return d.existe(conhecido) ? conhecido : null
}

export function resolverCodex(d: DepsResolver): InvocacaoCodex | null {
  const achados = d.onde('codex')
  const cmd = achados.find((p) => /\.cmd$/i.test(p))
  const comShim = cmd ?? achados[0]
  if (!comShim) return null
  const js = join(dirname(comShim), 'node_modules', '@openai', 'codex', 'bin', 'codex.js')
  if (d.existe(js)) {
    const node = d.onde('node').find((p) => /node\.exe$/i.test(p))
    if (node) return { tipo: 'node', bin: node, script: js }
    return { tipo: 'node', bin: d.execPath, script: js, env: { ...d.env, ELECTRON_RUN_AS_NODE: '1' } }
  }
  return { tipo: 'cmd', bin: d.env.ComSpec ?? 'cmd.exe' }
}

export const resolverReal: Resolver = {
  claude: () => resolverClaude(depsReais()),
  codex: () => resolverCodex(depsReais()),
}
