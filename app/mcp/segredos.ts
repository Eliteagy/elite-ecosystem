import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * Where the MCP server finds what it needs. Secrets are read from the .env files that already hold
 * them and never leave this process: no tool returns them, no error message quotes them.
 */
const RAIZ = process.env['ELITE_RAIZ'] ?? join(homedir(), 'Documents', 'apps e wb sites ai', 'Elite Agency')

export const CAMINHOS = {
  crmEnv: process.env['ELITE_CRM_ENV'] ?? join(RAIZ, 'CRM', 'dashboard', '.env.local'),
  inboxEnv: process.env['ELITE_INBOX_ENV'] ?? join(RAIZ, 'Apps', 'libredesk', '.env'),
}

/** One value from a .env file (quotes removed), or null. */
export function lerEnv(ficheiro: string, nome: string): string | null {
  try {
    const re = new RegExp(`^${nome.replace(/[^A-Z0-9_]/gi, '')}=(.*)$`, 'm')
    const v = re.exec(readFileSync(ficheiro, 'utf8'))?.[1]?.trim().replace(/^["']|["']$/g, '')
    return v ? v : null
  } catch {
    return null
  }
}
