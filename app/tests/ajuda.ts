import type { NovoRegistoMotor } from '../src/shared/tipos'
import type { DepsMotor } from '../src/main/motor/motor'
import type { Resolver } from '../src/main/motor/resolver'
import type { ResultadoSpawn, Spawner } from '../src/main/motor/spawner'

export const ESQUEMA = {
  type: 'object',
  additionalProperties: false,
  properties: { ok: { type: 'boolean' }, gancho: { type: 'string' } },
  required: ['ok', 'gancho'],
}

export const claudeJson = (o: Record<string, unknown> = {}): string =>
  JSON.stringify({
    is_error: false,
    total_cost_usd: 0.008,
    usage: { input_tokens: 2, cache_creation_input_tokens: 1800, cache_read_input_tokens: 0, output_tokens: 50 },
    structured_output: { ok: true, gancho: 'ola' },
    ...o,
  })

export const resolverFalso: Resolver = {
  claude: () => 'C:/fake/claude.exe',
  codex: () => ({ tipo: 'node', bin: 'node', script: 'codex.js' }),
}

export function criarDeps(spawner: Spawner, resolver: Resolver = resolverFalso): { deps: DepsMotor; registos: NovoRegistoMotor[] } {
  const registos: NovoRegistoMotor[] = []
  return { deps: { spawner, resolver, cerebro: process.cwd(), registar: (r) => registos.push(r) }, registos }
}

export const spawnerFixo =
  (...respostas: Array<Partial<ResultadoSpawn>>): Spawner =>
  async () => {
    const r = respostas.length > 1 ? (respostas.shift() as Partial<ResultadoSpawn>) : (respostas[0] as Partial<ResultadoSpawn>)
    return { code: 0, stdout: '', stderr: '', ...r }
  }

export const PEDIDO = { motor: 'claude' as const, papel: 'sonda', prompt: 'p', esquema: ESQUEMA, systemPrompt: 's' }
