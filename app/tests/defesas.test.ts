import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { alarmeCusto, LIMITE_CUSTO_USD } from '../src/main/motor/custo'
import { correr } from '../src/main/motor/motor'
import { spawnerReal, type Spawner } from '../src/main/motor/spawner'
import { argsCodex, esquemaParaCodex } from '../src/main/motor/codex'
import { claudeJson, criarDeps, PEDIDO, spawnerFixo } from './ajuda'

describe('defesa Ajv', () => {
  it('saida que viola o esquema nunca devolve ok (3 tentativas, depois json_invalido)', async () => {
    const { deps, registos } = criarDeps(spawnerFixo({ stdout: claudeJson({ structured_output: { ok: true } }) }))
    const r = await correr(PEDIDO, deps)
    expect(r.ok).toBe(false)
    expect(r.erro?.tipo).toBe('json_invalido')
    expect(r.tentativas).toBe(3)
    expect(registos).toHaveLength(3)
    expect(registos.every((x) => !x.ok)).toBe(true)
  })
  it('tipo errado tambem falha', async () => {
    const { deps } = criarDeps(spawnerFixo({ stdout: claudeJson({ structured_output: { ok: 'sim', gancho: 1 } }) }))
    expect((await correr(PEDIDO, deps)).ok).toBe(false)
  })
  it('1.a invalida, 2.a valida: ok, e o prompt da 2.a leva o erro de validacao', async () => {
    const prompts: string[] = []
    let n = 0
    const sp: Spawner = async (_b, _a, o) => {
      prompts.push(o.input)
      n++
      return { code: 0, stderr: '', stdout: n === 1 ? claudeJson({ structured_output: { ok: true } }) : claudeJson() }
    }
    const { deps } = criarDeps(sp)
    const r = await correr(PEDIDO, deps)
    expect(r.ok).toBe(true)
    expect(r.tentativas).toBe(2)
    expect(prompts[1]).toContain('rejected')
    expect(prompts[1]).toContain('gancho')
  })
})

describe('defesa timeout', () => {
  it('spawner que nunca responde -> erro timeout e o processo e abortado', async () => {
    let abortado = false
    const pendurado: Spawner = (_b, _a, o) =>
      new Promise(() => {
        o.signal?.addEventListener('abort', () => (abortado = true))
      })
    const { deps, registos } = criarDeps(pendurado)
    const r = await correr({ ...PEDIDO, timeoutMs: 60 }, deps)
    expect(r.ok).toBe(false)
    expect(r.erro?.tipo).toBe('timeout')
    expect(abortado).toBe(true)
    expect(registos[0]).toMatchObject({ ok: false })
  })
  it('spawner real: abort mata um processo que dormia 60 s', async () => {
    const ac = new AbortController()
    setTimeout(() => ac.abort(), 150)
    const t0 = Date.now()
    await spawnerReal(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { cwd: process.cwd(), input: '', signal: ac.signal })
    expect(Date.now() - t0).toBeLessThan(3000)
  })
})

describe('defesa alarme de custo', () => {
  it('limite e US$0,10', () => {
    expect(LIMITE_CUSTO_USD).toBe(0.1)
    expect(alarmeCusto(0.87)).toBe(true)
    expect(alarmeCusto(0.101)).toBe(true)
    expect(alarmeCusto(0.1)).toBe(false)
    expect(alarmeCusto(0.008)).toBe(false)
    expect(alarmeCusto(null)).toBe(false)
  })
  it('chamada a US$0,87 fica marcada no registo e no resultado; a de US$0,008 nao', async () => {
    const cara = criarDeps(spawnerFixo({ stdout: claudeJson({ total_cost_usd: 0.87 }) }))
    const r = await correr(PEDIDO, cara.deps)
    expect(r.alarmeCusto).toBe(true)
    expect(cara.registos[0]?.alarmeCusto).toBe(true)
    const barata = criarDeps(spawnerFixo({ stdout: claudeJson() }))
    const r2 = await correr(PEDIDO, barata.deps)
    expect(r2.alarmeCusto).toBe(false)
    expect(barata.registos[0]?.alarmeCusto).toBe(false)
  })
})

describe('codex (spawner falso)', () => {
  it('esquema normalizado: additionalProperties false e tudo required', () => {
    const e = esquemaParaCodex({ type: 'object', properties: { a: { type: 'string' }, b: { type: 'object', properties: { c: { type: 'number' } } } }, required: ['a'] }) as {
      required: string[]
      additionalProperties: boolean
      properties: { b: { required: string[]; additionalProperties: boolean } }
    }
    expect(e.required).toEqual(['a', 'b'])
    expect(e.additionalProperties).toBe(false)
    expect(e.properties.b.required).toEqual(['c'])
    expect(e.properties.b.additionalProperties).toBe(false)
  })
  it('args medidos', () => {
    expect(argsCodex('s.json', 'l.txt')).toEqual(['exec', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'read-only', '--output-schema', 's.json', '-o', 'l.txt', '-'])
  })
  it('le o ficheiro -o, valida com Ajv e regista', async () => {
    const sp: Spawner = async (_b, args) => {
      writeFileSync(args[args.indexOf('-o') + 1] as string, JSON.stringify({ ok: true, gancho: 'ola' }))
      return { code: 0, stdout: '', stderr: 'tokens used\n1,234\n' }
    }
    const { deps, registos } = criarDeps(sp)
    const r = await correr({ ...PEDIDO, motor: 'codex' }, deps)
    expect(r.ok).toBe(true)
    expect(r.saida).toEqual({ ok: true, gancho: 'ola' })
    expect(r.tokens.total).toBe(1234)
    expect(registos[0]).toMatchObject({ motor: 'codex', ok: true })
  })
  it('Codex com JSON invalido tambem e rejeitado pelo Ajv', async () => {
    const sp: Spawner = async (_b, args) => {
      writeFileSync(args[args.indexOf('-o') + 1] as string, JSON.stringify({ ok: true }))
      return { code: 0, stdout: '', stderr: '' }
    }
    const { deps } = criarDeps(sp)
    expect((await correr({ ...PEDIDO, motor: 'codex' }, deps)).erro?.tipo).toBe('json_invalido')
  })
})

