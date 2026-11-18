import type { EstadoMotor } from '../../shared/tipos'
import { invocar } from './codex'
import type { Resolver } from './resolver'
import type { Spawner } from './spawner'

export async function estadoMotores(r: Resolver, sp: Spawner, cwd: string): Promise<EstadoMotor[]> {
  const out: EstadoMotor[] = []
  const claude = r.claude()
  if (!claude) out.push({ motor: 'claude', encontrado: false, caminho: null, versao: null, detalhe: 'Not found. Set CLAUDE_BIN to the full path of claude.exe.' })
  else {
    const v = await sp(claude, ['--version'], { cwd, input: '' })
    out.push({ motor: 'claude', encontrado: true, caminho: claude, versao: v.stdout.trim().split(/\r?\n/)[0] ?? null, detalhe: v.erroSpawn ?? null })
  }
  const codex = r.codex()
  if (!codex) out.push({ motor: 'codex', encontrado: false, caminho: null, versao: null, detalhe: 'Not found. Install with npm i -g @openai/codex.' })
  else {
    const c = invocar(codex, ['--version'])
    const v = await sp(c.bin, c.args, { cwd, input: '', env: c.env })
    out.push({
      motor: 'codex',
      encontrado: true,
      caminho: codex.tipo === 'node' ? codex.script : 'codex.cmd (via cmd /c)',
      versao: v.stdout.trim().split(/\r?\n/).pop() ?? null,
      detalhe: v.erroSpawn ?? null,
    })
  }
  return out
}
