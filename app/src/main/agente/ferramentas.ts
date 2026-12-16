import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * Ferramentas externas que a Pesquisa e a Engenharia reversa usam. Todas já instaladas neste PC
 * (Apollo OB Memoria/20 - Resources). Cada caminho pode ser trocado por variável de ambiente.
 */

const RECURSOS = process.env.ELITE_RECURSOS_DIR ?? join(homedir(), 'Documents', 'apps e wb sites ai', 'Elite Agency', 'Apollo OB Memoria', '20 - Resources')

export interface ServidorMcp {
  command: string
  args: string[]
  env: Record<string, string>
}

/**
 * Obscura: browser headless para agentes (zips oficiais com sha256 verificado). Bloqueia IPs privados por defeito.
 * Usa a versão mais recente instalada; as antigas ficam como reserva.
 */
export const OBSCURA_VERSOES = ['v0.2.9', 'v0.2.8']
export function escolherObscura(pasta: string, existe: (p: string) => boolean = existsSync): string {
  const exes = OBSCURA_VERSOES.map((v) => join(pasta, v, 'obscura.exe'))
  return exes.find(existe) ?? exes[0]!
}
export const OBSCURA_EXE = process.env.OBSCURA_EXE ?? escolherObscura(join(RECURSOS, 'AI Tools', 'obscura'))

/** REA (rea-agents, npm global) com Ghidra e JDK 21 em ~/tools. */
const REA_SCRIPT = process.env.REA_SCRIPT ?? join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'npm', 'node_modules', 'rea-agents', 'scripts', 'rea.mjs')
const GHIDRA = process.env.GHIDRA_INSTALL_DIR ?? join(homedir(), 'tools', 'ghidra_12.1.4_PUBLIC')
const JAVA = process.env.JAVA_HOME ?? join(homedir(), 'tools', 'jdk-21.0.12.1+1')
const NODE = process.env.ELITE_NODE ?? 'C:\\Program Files\\nodejs\\node.exe'

/** referencias-video: download + rea-video (planos, áudio, legendas) + whisper. */
const RV_PY = process.env.REFVIDEO_PYTHON ?? join(RECURSOS, 'AI Tools', 'rea-video', '.venv', 'Scripts', 'python.exe')
const RV_SERVER = process.env.REFVIDEO_SERVER ?? join(RECURSOS, 'MCP e Extensões', 'referencias-video', 'server.py')

/** Pasta do vault (Obecidian) onde ficam os relatórios e as pesquisas guardadas. */
export const VAULT = process.env.ELITE_VAULT_DIR ?? join(homedir(), 'Documents', 'apps e wb sites ai', 'Elite Agency', 'Obecidian')

/** Env mínimo para os filhos: nada de chaves da app nem ANTHROPIC_* herdadas. */
export function envMinimo(extra: Record<string, string> = {}): Record<string, string> {
  const base: Record<string, string> = {}
  for (const k of ['SYSTEMROOT', 'SystemRoot', 'WINDIR', 'PATH', 'Path', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'HOMEDRIVE', 'HOMEPATH', 'PROGRAMFILES', 'ProgramFiles', 'COMSPEC']) {
    const v = process.env[k]
    if (v) base[k] = v
  }
  return { ...base, ...extra }
}

export const SERVIDORES = {
  obscura: (): ServidorMcp | null => (existsSync(OBSCURA_EXE) ? { command: OBSCURA_EXE, args: ['mcp'], env: envMinimo() } : null),
  rea: (): ServidorMcp | null =>
    existsSync(REA_SCRIPT) ? { command: NODE, args: [REA_SCRIPT, 'mcp'], env: envMinimo({ GHIDRA_INSTALL_DIR: GHIDRA, JAVA_HOME: JAVA }) } : null,
  referencias: (): ServidorMcp | null => (existsSync(RV_PY) && existsSync(RV_SERVER) ? { command: RV_PY, args: [RV_SERVER], env: envMinimo({ PYTHONUTF8: '1' }) } : null),
}
export type NomeServidor = keyof typeof SERVIDORES

/**
 * Ferramentas do Obscura que só LEEM (sem preencher formulários, sem cookies, sem JS arbitrário).
 * A Pesquisa só tem estas; a Engenharia reversa junta browser_evaluate e browser_network_requests.
 */
export const OBSCURA_LEITURA = [
  'browser_navigate', 'browser_snapshot', 'browser_markdown', 'browser_links', 'browser_search', 'browser_scroll', 'browser_click',
  'browser_wait_for', 'browser_wait_for_text', 'browser_back', 'browser_forward', 'browser_reload', 'browser_extract', 'browser_count',
  'browser_get_attribute', 'browser_tab_new', 'browser_tab_list', 'browser_tab_switch', 'browser_tab_close', 'browser_close',
]
export const OBSCURA_REVERSE = [...OBSCURA_LEITURA, 'browser_evaluate', 'browser_network_requests', 'browser_console_messages', 'browser_detect_forms', 'browser_interactive_elements']

export const nomesMcp = (servidor: string, ferramentas: string[]): string[] => ferramentas.map((f) => `mcp__${servidor}__${f}`)

/** O que está instalado (para o ecrã mostrar o que trabalha e o que falta). */
export function estadoFerramentas(): Record<NomeServidor, boolean> {
  return { obscura: !!SERVIDORES.obscura(), rea: !!SERVIDORES.rea(), referencias: !!SERVIDORES.referencias() }
}
