import { beforeEach, describe, expect, it } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { Operario } from '../src/main/operario/operario'
import { resolverClaude, resolverCodex, type DepsResolver } from '../src/main/motor/resolver'

let repo: SqliteRepo
beforeEach(() => {
  repo = new SqliteRepo(':memory:')
  repo.migrar()
})

describe('migracoes e semente', () => {
  it('migrar 2x e idempotente', () => {
    repo.migrar()
    repo.migrar()
    repo.semear()
    expect(repo.listarEspacos()).toHaveLength(6)
  })
  it('semente nao duplica e so tem o que a Fase 0 lista', () => {
    repo.semear()
    repo.semear()
    const esp = repo.listarEspacos()
    expect(esp.map((e) => e.nome)).toEqual(['Espaço Exemplo', 'Espaço Terceiro', 'Espaço Segundo', 'Espaço Pessoal', 'Elite Agency', 'Goldrajch'])
    const lr = repo.listarMarcas(esp[0]!.id)
    const ud = repo.listarMarcas(esp[1]!.id)
    expect(lr.map((m) => m.nome)).toEqual(['Espaço Exemplo'])
    expect(ud.map((m) => m.nome)).toEqual(['Espaço Terceiro'])
    const pl = repo.listarProvas(lr[0]!.id)
    expect(pl).toHaveLength(2)
    expect(pl.every((p) => p.estado === 'verificada')).toBe(true)
    expect(pl[0]!.afirmacao).toContain('Afirmação de exemplo')
    const pu = repo.listarProvas(ud[0]!.id)
    expect(pu).toHaveLength(1)
    expect(pu[0]).toMatchObject({ estado: 'pendente', nota: 'precisa de autorização escrita do cliente' })
  })
  it('registo_motor guarda e le', () => {
    repo.registarMotor({ motor: 'claude', papel: 'sonda', ms: 10, tokensIn: 1, tokensCacheCreate: 2, tokensCacheRead: 3, tokensOut: 4, tokensTotal: 10, custoUsd: 0.5, ok: true, erro: null, alarmeCusto: true })
    const r = repo.ultimosRegistos(20)
    expect(r[0]).toMatchObject({ motor: 'claude', custoUsd: 0.5, alarmeCusto: true, ok: true })
  })
})

const espera = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

describe('fila + operario', () => {
  it('fila -> a_correr -> feita, com tentativas', async () => {
    let durante = ''
    const op = new Operario(repo, {
      x: async () => {
        durante = repo.obterTarefa(1)!.estado
        return { v: 1 }
      },
    })
    const t = await op.submeter('x', {})
    expect(durante).toBe('a_correr')
    expect(t).toMatchObject({ estado: 'feita', tentativas: 1 })
    expect(JSON.parse(t.resultado!)).toEqual({ v: 1 })
  })
  it('excepcao e ok=false -> falhou', async () => {
    const op = new Operario(repo, {
      a: async () => {
        throw new Error('rebentou')
      },
      b: async () => ({ ok: false, erro: { mensagem: 'motor falhou' } }),
    })
    expect(await op.submeter('a', {})).toMatchObject({ estado: 'falhou', erro: 'rebentou' })
    expect(await op.submeter('b', {})).toMatchObject({ estado: 'falhou', erro: 'motor falhou' })
  })
  it('tipo sem handler -> falhou', async () => {
    expect((await new Operario(repo, {}).submeter('nada', {})).estado).toBe('falhou')
  })
  it('concorrencia maxima 2', async () => {
    let agora = 0
    let pico = 0
    const op = new Operario(repo, {
      x: async () => {
        agora++
        pico = Math.max(pico, agora)
        await espera(30)
        agora--
        return 1
      },
    })
    const ts = await Promise.all([1, 2, 3, 4, 5].map(() => op.submeter('x', {})))
    expect(ts.every((t) => t.estado === 'feita')).toBe(true)
    expect(pico).toBe(2)
  })
  it('retoma orfas a_correr ao arrancar e executa-as', async () => {
    const t = repo.criarTarefa('x', {})
    repo.reclamarProxima()
    expect(repo.obterTarefa(t.id)!.estado).toBe('a_correr')
    const op = new Operario(repo, { x: async () => 'ok' })
    expect(op.arrancar()).toBe(1)
    await espera(50)
    expect(repo.obterTarefa(t.id)).toMatchObject({ estado: 'feita', tentativas: 2 })
  })
})

describe('resolver', () => {
  const base: DepsResolver = { env: {}, onde: () => [], existe: () => false, execPath: 'electron.exe', home: 'C:/h' }
  it('claude: CLAUDE_BIN, where, caminho conhecido, nada', () => {
    expect(resolverClaude({ ...base, env: { CLAUDE_BIN: 'C:/x/claude.exe' }, existe: () => true })).toBe('C:/x/claude.exe')
    expect(resolverClaude({ ...base, onde: () => ['C:/w/claude.exe'] })).toBe('C:/w/claude.exe')
    expect(resolverClaude({ ...base, existe: (p) => p.endsWith('claude.exe') })).toMatch(/\.local[\\/]bin[\\/]claude\.exe$/)
    expect(resolverClaude(base)).toBeNull()
  })
  it('codex: node + .js real; fallback cmd; ausente', () => {
    const onde = (n: string): string[] => (n === 'codex' ? ['C:/n/codex', 'C:/n/codex.cmd'] : ['C:/node/node.exe'])
    const r = resolverCodex({ ...base, onde, existe: (p) => p.endsWith('codex.js') })
    expect(r).toMatchObject({ tipo: 'node', bin: 'C:/node/node.exe' })
    expect(resolverCodex({ ...base, onde: (n) => (n === 'codex' ? ['C:/n/codex.cmd'] : []) })).toMatchObject({ tipo: 'cmd' })
    expect(resolverCodex(base)).toBeNull()
  })
})
