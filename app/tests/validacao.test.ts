import Database from 'better-sqlite3'
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { criarHandlerExportar } from '../src/main/criativos/exportar-handler'
import { gerarAprendizagem } from '../src/main/criativos/validacao'
import { MIGRACOES } from '../src/main/db/migracoes'
import { SqliteRepo } from '../src/main/db/sqlite'
import type { Dimensao, EstadoValidacao, Veredicto } from '../src/shared/tipos'
import { calcularEstado, CODIGOS_DIMENSAO } from '../src/shared/validacao'
import { lerLinhasTelegram } from '../src/shared/validacao-telegram'

const DIMS: Dimensao[] = ['i', 'e', 'c', 'd', 'x', 'r']
const todas = (v: Veredicto): Record<Dimensao, Veredicto> => ({ i: v, e: v, c: v, d: v, x: v, r: v })

let repo: SqliteRepo
let lr: number
let id: number
const novo = (codigo: string, extra: { modelo?: string; autor?: string } = {}): number => {
  const c = repo.guardarCriativo({ espacoId: lr, nicho: 'vet', codigo, modelo: extra.modelo ?? 'pergunta-seca', formato: 'feed', campos: {}, estado: 'draft', notas: '' })
  return c.id
}
beforeEach(() => {
  repo = new SqliteRepo(':memory:')
  repo.migrar()
  repo.semear()
  lr = repo.listarEspacos().find((e) => e.nome === 'Espaço Exemplo')!.id
  id = novo('T_001')
})
const julgar = (cid: number, d: Dimensao, v: Veredicto, motivo?: string): EstadoValidacao =>
  repo.registarVeredicto({ criativoId: cid, dimensao: d, veredicto: v, motivo: motivo ?? (v === 'nao' ? 'fraca' : undefined), origem: 'app' }).estado

describe('estado calculado (VALIDACAO.md §3)', () => {
  it('todas as 3^6 combinacoes (nao julgada / ok / nao) dao o estado da spec', () => {
    const vals: Array<Veredicto | undefined> = [undefined, 'ok', 'nao']
    let n = 0
    for (let k = 0; k < 3 ** 6; k++) {
      const u: Partial<Record<Dimensao, Veredicto>> = {}
      DIMS.forEach((d, j) => {
        const v = vals[Math.floor(k / 3 ** j) % 3]
        if (v) u[d] = v
      })
      const julgadas = DIMS.filter((d) => u[d])
      const temNao = julgadas.some((d) => u[d] === 'nao')
      const esperado: EstadoValidacao = julgadas.length === 0 ? 'por_validar' : u.i === 'nao' ? 'morto' : temNao ? 'a_refazer' : u.i === 'ok' ? 'aprovado' : 'por_validar'
      expect(calcularEstado(u), JSON.stringify(u)).toBe(esperado)
      n++
    }
    expect(n).toBe(729)
  })
  it('casos de ancora da spec', () => {
    expect(calcularEstado({})).toBe('por_validar')
    expect(calcularEstado(todas('ok'))).toBe('aprovado')
    expect(calcularEstado({ i: 'ok' })).toBe('aprovado')
    expect(calcularEstado({ i: 'ok', c: 'nao' })).toBe('a_refazer')
    expect(calcularEstado({ i: 'nao', c: 'ok' })).toBe('morto')
    expect(calcularEstado({ c: 'ok', d: 'ok' })).toBe('por_validar')
  })
  it('o ULTIMO veredicto de cada dimensao ganha (na BD)', () => {
    expect(julgar(id, 'i', 'ok')).toBe('aprovado')
    expect(julgar(id, 'c', 'nao', 'não sou eu')).toBe('a_refazer')
    expect(julgar(id, 'c', 'ok')).toBe('aprovado') // corrigiu: o ✓ novo vence o ✗ antigo
    expect(julgar(id, 'i', 'nao', 'fraca')).toBe('morto')
    expect(julgar(id, 'i', 'ok')).toBe('aprovado')
    expect(repo.historicoValidacao(id)).toHaveLength(5) // nada se apaga
    expect(repo.estadoValidacao(id)).toBe('aprovado')
  })
  it('aprovado poe o criativo em ready; qualquer outro estado devolve-o a draft; live nunca se toca', () => {
    julgar(id, 'i', 'ok')
    expect(repo.obterCriativo(id)!.estado).toBe('ready')
    julgar(id, 'd', 'nao', 'feio')
    expect(repo.obterCriativo(id)!.estado).toBe('draft')
    julgar(id, 'd', 'ok')
    expect(repo.obterCriativo(id)!.estado).toBe('ready')
    repo.definirEstadoCriativo(id, 'live')
    julgar(id, 'c', 'nao', 'abstracta')
    expect(repo.obterCriativo(id)!.estado).toBe('live')
  })
})

describe('motivo obrigatorio', () => {
  it("'nao' sem motivo (ou so espacos) lanca e nao grava nada", () => {
    expect(() => repo.registarVeredicto({ criativoId: id, dimensao: 'c', veredicto: 'nao', origem: 'app' })).toThrow(/reason/)
    expect(() => repo.registarVeredicto({ criativoId: id, dimensao: 'c', veredicto: 'nao', motivo: '   ', origem: 'app' })).toThrow(/reason/)
    expect(repo.historicoValidacao(id)).toHaveLength(0)
  })
  it("'ok' nao precisa de motivo; dimensao e origem desconhecidas lancam", () => {
    expect(() => repo.registarVeredicto({ criativoId: id, dimensao: 'c', veredicto: 'ok', origem: 'telegram' })).not.toThrow()
    expect(() => repo.registarVeredicto({ criativoId: id, dimensao: 'z' as Dimensao, veredicto: 'ok', origem: 'app' })).toThrow()
    expect(() => repo.registarVeredicto({ criativoId: 9999, dimensao: 'c', veredicto: 'ok', origem: 'app' })).toThrow(/not found/)
  })
})

describe('export so de Aprovado (processo principal)', () => {
  const montar = (): { exp: (i: unknown) => Promise<Record<string, unknown>>; renders: number[] } => {
    const renders: number[] = []
    const dados = mkdtempSync(join(tmpdir(), 'adscale-exp-'))
    const exp = criarHandlerExportar({
      repo,
      filtrar: () => ({ bloqueado: false, campos: {} }) as never,
      render: async (c) => {
        renders.push(c.id)
        return { png: Buffer.from('png'), problemas: [] }
      },
      dados,
      seguro: (t) => t.replace(/[^A-Za-z0-9_-]/g, '_'),
    })
    return { exp, renders }
  }
  it('recusa por_validar, a_refazer e morto, sem renderizar', async () => {
    const { exp, renders } = montar()
    for (const [cod, jul] of [['P', () => {}], ['R', (c: number) => julgar(c, 'c', 'nao', 'x1')], ['M', (c: number) => julgar(c, 'i', 'nao', 'fraca')]] as Array<[string, (c: number) => void]>) {
      const c = novo(`EXP_${cod}`)
      jul(c)
      const r = await exp(c)
      expect(r.ok, cod).toBe(false)
      expect(String(r.erro)).toMatch(/export refused/)
    }
    expect(renders).toHaveLength(0)
  })
  it('exporta um Aprovado e liga o PNG', async () => {
    const { exp, renders } = montar()
    julgar(id, 'i', 'ok')
    const r = await exp(id)
    expect(r.ok).toBe(true)
    expect(renders).toEqual([id])
    expect(existsSync(String(r.caminho))).toBe(true)
    expect(repo.obterCriativo(id)!.pngPath).toBe(r.caminho)
  })
})

describe('append-only', () => {
  const ficheiros = (d: string, out: string[] = []): string[] => {
    for (const e of readdirSync(d)) {
      const p = join(d, e)
      if (statSync(p).isDirectory()) ficheiros(p, out)
      else if (/\.(ts|tsx|cjs|js)$/.test(e)) out.push(p)
    }
    return out
  }
  it('nenhum codigo da app faz UPDATE nem DELETE na tabela validacao', () => {
    const raiz = join(__dirname, '..')
    const alvos = [...ficheiros(join(raiz, 'src')), ...ficheiros(join(raiz, 'scripts'))]
    const mau = /(UPDATE\s+validacao\b|DELETE\s+FROM\s+validacao\b|DROP\s+TABLE\s+(IF\s+EXISTS\s+)?validacao\b)/i
    const achados = alvos.filter((f) => mau.test(readFileSync(f, 'utf8'))).map((f) => f.slice(raiz.length))
    expect(achados).toEqual([])
  })
  it('a propria BD recusa UPDATE e DELETE (triggers)', () => {
    julgar(id, 'i', 'ok')
    const db = (repo as unknown as { db: Database.Database }).db
    expect(() => db.prepare("UPDATE validacao SET veredicto = 'nao'").run()).toThrow(/append-only/)
    expect(() => db.prepare('DELETE FROM validacao').run()).toThrow(/append-only/)
    expect(repo.historicoValidacao(id)).toHaveLength(1)
  })
})

describe('migracao 6 aditiva', () => {
  it('numa BD existente (v5) com dados: preserva as linhas, dá autor claude e corre 2x sem erro', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'adscale-mig-')), 'velha.db')
    const raw = new Database(f)
    raw.exec('CREATE TABLE _migracao (versao INTEGER PRIMARY KEY, nome TEXT NOT NULL, aplicada_em TEXT NOT NULL DEFAULT (datetime(\'now\')))')
    for (const m of MIGRACOES.filter((x) => x.versao <= 5)) {
      raw.exec(m.sql)
      raw.prepare('INSERT INTO _migracao (versao, nome) VALUES (?, ?)').run(m.versao, m.nome)
    }
    raw.prepare("INSERT INTO espaco (nome, sigla) VALUES ('Espaço Exemplo', 'LR')").run()
    raw.prepare("INSERT INTO criativos (espaco_id, nicho, codigo, modelo, formato, estado, notas) VALUES (1, 'vet', 'OLD_1', 'muro', 'feed', 'ready', 'nota antiga')").run()
    raw.close()
    const r = new SqliteRepo(f)
    r.migrar()
    r.migrar()
    const c = r.listarCriativos(1)
    expect(c).toHaveLength(1)
    expect(c[0]).toMatchObject({ codigo: 'OLD_1', estado: 'ready', notas: 'nota antiga', autor: 'claude', paiId: null })
    expect(r.estadoValidacao(c[0]!.id)).toBe('por_validar')
    r.fechar()
    const raw2 = new Database(f)
    expect((raw2.prepare('SELECT COUNT(*) AS n FROM _migracao').get() as { n: number }).n).toBe(MIGRACOES.length)
    raw2.close()
  })
})

describe('espacos, fila e placar', () => {
  it('3.º espaco Espaço Segundo, PT-PT, monocromatico; semear 2x nao duplica', () => {
    repo.semear()
    const esp = repo.listarEspacos()
    expect(esp.map((e) => e.nome)).toEqual(['Espaço Exemplo', 'Espaço Terceiro', 'Espaço Segundo', 'Espaço Pessoal', 'Elite Agency', 'Goldrajch'])
    const m = repo.listarMarcas(esp[2]!.id)
    expect(m).toHaveLength(1)
    expect(m[0]!.lingua).toBe('pt-PT')
    const db = (repo as unknown as { db: Database.Database }).db
    const l = db.prepare('SELECT cores, logo FROM marca WHERE espaco_id = ?').get(esp[2]!.id) as { cores: string; logo: string }
    expect(l.cores).toBe('#000000,#FFFFFF')
    expect(l.logo).toBeFalsy()
  })
  it('fila: so Por validar, filtrada por espaco, nicho, template e autor', () => {
    const ud = repo.listarEspacos().find((e) => e.nome === 'Espaço Terceiro')!.id
    const a = novo('F_A', { modelo: 'zz-teste' })
    const b = novo('F_B', { modelo: 'zz-teste' })
    repo.guardarCriativo({ espacoId: ud, nicho: 'sw', codigo: 'F_UD', modelo: 'muro', formato: 'feed', campos: {}, estado: 'draft', notas: '' })
    julgar(a, 'i', 'ok')
    const todos = repo.filaValidacao({ espacoId: lr })
    expect(todos.map((c) => c.codigo)).toContain('F_B')
    expect(todos.map((c) => c.codigo)).not.toContain('F_A')
    expect(todos.every((c) => c.espacoId === lr)).toBe(true)
    expect(repo.filaValidacao({ espacoId: lr, modelo: 'zz-teste' }).map((c) => c.codigo)).toEqual(['F_B'])
    expect(repo.filaValidacao({ espacoId: lr, nicho: 'nada' })).toEqual([])
    expect(repo.filaValidacao({ espacoId: lr, autor: 'codex' })).toEqual([])
    expect(repo.filaValidacao({ espacoId: ud }).map((c) => c.codigo)).toEqual(['F_UD'])
    expect(b).toBeGreaterThan(0)
  })
  it('placar: taxa por dimensao x template x autor sobre o ultimo veredicto', () => {
    const a = novo('P_A', { modelo: 'zz-placar' })
    const b = novo('P_B', { modelo: 'zz-placar' })
    julgar(a, 'c', 'nao', 'abstracta')
    julgar(a, 'c', 'ok') // corrigido: conta ok
    julgar(b, 'c', 'nao', 'inventada')
    const l = repo.placarValidacao(lr).find((x) => x.dimensao === 'c' && x.modelo === 'zz-placar')!
    expect(l).toMatchObject({ ok: 1, nao: 1, total: 2, taxa: 0.5, autor: 'claude' })
    const est = repo.estadosValidacao(lr)
    expect(est[a]).toBe('por_validar')
    expect(est[b]).toBe('a_refazer')
  })
  it('duplicar liga a variante nova ao pai', () => {
    const d = repo.duplicarCriativo(id)!
    expect(d.paiId).toBe(id)
  })
})

describe('aprender', () => {
  it('lista rejeicoes e aprovados; motivo repetido 2x na mesma dimensao vira regra proposta', () => {
    const a = novo('L_A')
    const b = novo('L_B')
    const c = novo('L_C')
    julgar(a, 'c', 'nao', 'Não sou eu')
    julgar(b, 'c', 'nao', 'não  sou eu')
    julgar(c, 'd', 'nao', 'feio')
    const ok = novo('L_OK')
    julgar(ok, 'i', 'ok')
    const md = gerarAprendizagem((repo as unknown as { db: Database.Database }).db)
    expect(md).toContain('L_OK')
    expect(md).toMatch(/Copy\*\*: evitar "não sou eu" \(2×: L_B, L_A\)/)
    expect(md).toContain('copy-dono.md')
    expect(md).not.toMatch(/Design\*\*: evitar/) // 'feio' so 1x
  })
})

describe('parser do Telegram', () => {
  const mapa: Record<string, string> = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [String(i + 1), `COD_${i + 1}`]))
  const dezReais = [
    'ADS: 1 ok',
    'ADS: 2 c✗ não sou eu',
    'ADS: 3 i✗ fraca',
    'ADS: 4 d✗ ilegível, c✗ abstracta',
    'ADS: 5 cx inventada',
    'ADS: 6 c x erro de PT',
    'ADS: 7 c nao abstracta',
    'ADS: 8 c✓, d✗ pouco denso',
    'ads:9 OK',
    'ADS: 10 x✗ sem gancho, r✗ parece maquete, i✓',
  ]
  it('10 linhas reais dao os veredictos certos', () => {
    const r = lerLinhasTelegram(dezReais.join('\n'), mapa)
    expect(r.perguntas).toEqual([])
    expect(r.linhas).toHaveLength(10)
    const por = (n: number) => r.veredictos.filter((v) => v.numero === n).map((v) => `${v.dimensao}${v.veredicto === 'ok' ? '+' : '-'}${v.motivo ? ':' + v.motivo : ''}`)
    expect(por(1)).toEqual(['i+', 'e+', 'c+', 'd+', 'x+', 'r+'])
    expect(por(2)).toEqual(['c-:não sou eu'])
    expect(por(3)).toEqual(['i-:fraca'])
    expect(por(4)).toEqual(['d-:ilegível', 'c-:abstracta'])
    expect(por(5)).toEqual(['c-:inventada'])
    expect(por(6)).toEqual(['c-:erro de PT'])
    expect(por(7)).toEqual(['c-:abstracta'])
    expect(por(8)).toEqual(['c+', 'd-:pouco denso'])
    expect(por(9)).toEqual(['i+', 'e+', 'c+', 'd+', 'x+', 'r+'])
    expect(por(10)).toEqual(['x-:sem gancho', 'r-:parece maquete', 'i+'])
    expect(r.veredictos.find((v) => v.numero === 2)!.codigo).toBe('COD_2')
  })
  it('uma linha ambigua volta como pergunta e nao grava nada dela', () => {
    const r = lerLinhasTelegram([...dezReais, 'ADS: 11 acho que a copy está fraca'].join('\n'), { ...mapa, '11': 'COD_11' })
    expect(r.linhas).toHaveLength(11)
    expect(r.perguntas).toHaveLength(1)
    expect(r.perguntas[0]).toMatch(/acho que a copy/)
    expect(r.veredictos.some((v) => v.numero === 11)).toBe(false)
    expect(r.veredictos.filter((v) => v.numero <= 10).length).toBeGreaterThan(10)
  })
  it('nunca adivinha: sem motivo, numero fora do lote, dimensao sem marca, ✓ e ✗ na mesma dimensao', () => {
    for (const l of ['ADS: 2 c✗', 'ADS: 99 ok', 'ADS: 2 d ilegível', 'ADS: 2 c✓, c✗ fraca', 'ADS: ok', 'ADS: 2', 'ADS: 2 gostei']) {
      const r = lerLinhasTelegram(l, mapa)
      expect(r.perguntas, l).toHaveLength(1)
      expect(r.veredictos, l).toEqual([])
    }
  })
  it('texto sem ADS: e ignorado; resposta em varias linhas com ADS: so na primeira funciona', () => {
    expect(lerLinhasTelegram('olá, tudo bem?\n1 ok', mapa).linhas).toEqual([])
    const r = lerLinhasTelegram('ADS: 1 ok\n2 c✗ fraca', mapa)
    expect(r.linhas).toHaveLength(2)
    expect(CODIGOS_DIMENSAO).toHaveLength(6)
  })
})
