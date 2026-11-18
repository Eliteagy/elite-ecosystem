import { resolve } from 'node:path'
import { correr } from '../src/main/motor/motor'
import { carregarPapel, PROMPT_SONDA } from '../src/main/motor/papeis'
import { resolverReal } from '../src/main/motor/resolver'
import { spawnerReal } from '../src/main/motor/spawner'
import type { NomeMotor } from '../src/shared/tipos'

const cerebro = resolve(__dirname, '..', '..', 'cerebro')
const papel = carregarPapel(cerebro, 'sonda')

async function um(motor: NomeMotor): Promise<boolean> {
  const r = await correr(
    { motor, papel: 'sonda', prompt: PROMPT_SONDA, esquema: papel.esquema, systemPrompt: papel.systemPrompt },
    { spawner: spawnerReal, resolver: resolverReal, cerebro, registar: () => undefined },
  )
  console.log(
    JSON.stringify(
      { motor, ok: r.ok, ms: r.ms, custoUsd: r.custoUsd, alarmeCusto: r.alarmeCusto, tokens: r.tokens, tentativas: r.tentativas, saida: r.saida, erro: r.erro },
      null,
      2,
    ),
  )
  return r.ok
}

void (async () => {
  const a = await um('claude')
  const b = await um('codex')
  console.log(a && b ? 'SMOKE OK: both engines returned valid JSON' : 'SMOKE FAILED')
  process.exit(a && b ? 0 : 1)
})()
