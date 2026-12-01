import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { diasNoAr, parseFichaVencedor } from '../src/shared/biblioteca'
import { SqliteRepo } from '../src/main/db/sqlite'
import { MIGRACOES } from '../src/main/db/migracoes'

vi.mock('electron', () => ({ nativeImage: {} }))
const { lerBiblioteca, pastaVencedorExiste } = await import('../src/main/biblioteca')

const INDEX = `| Rank | Format | Advertiser | Evidence | Aspect | Folder |
|---|---|---|---|---|---|
| 1 | Static | Alfa | AD-LEVEL 90 days running | 1:1 | 01-alfa |
| 2 | Static | Beta | AD-LEVEL 70 days running | 1:1 | 02-beta |
| 3 | Story | Gama | AD-LEVEL 5 days running | 9:16 | 03-gama |
`

function raizTeste(): string {
  const raiz = mkdtempSync(join(tmpdir(), 'ads-vencedor-'))
  const dir = join(raiz, 'referencias', 'vencedores')
  for (const p of ['01-alfa', '02-beta', '03-gama']) mkdirSync(join(dir, p), { recursive: true })
  writeFileSync(join(dir, 'INDEX.md'), INDEX)
  writeFileSync(join(dir, '01-alfa', 'ficha.json'), JSON.stringify({ estrutura: 'MM-4', inicio: '2026-11-14', texto_principal: 'Ola', cta: 'Saber mais', anunciante: { pagina: 'Marca Exemplo', fundador_que_aparece: 'Fundador Exemplo' } }))
  writeFileSync(join(dir, '03-gama', 'ficha.json'), '{ partido')
  return raiz
}

describe('ficha.json dos vencedores', () => {
  it('presente -> lida; ausente -> null; JSON partido -> null (sem rebentar)', () => {
    const raiz = raizTeste()
    const vs = lerBiblioteca(raiz, join(raiz, 'cerebro')).vencedores
    expect(vs).toHaveLength(3)
    expect(vs[0]?.ficha?.estrutura).toBe('MM-4')
    expect(vs[0]?.ficha?.anunciante.fundador).toBe('Fundador Exemplo')
    expect(vs[0]?.ficha?.titulo).toBe('')
    expect(vs[1]?.ficha).toBeNull()
    expect(vs[2]?.ficha).toBeNull()
  })
  it('parse tolerante: nao-objecto -> null', () => {
    expect(parseFichaVencedor('[]')).toBeNull()
    expect(parseFichaVencedor('null')).toBeNull()
    expect(parseFichaVencedor('')).toBeNull()
  })
  it('pasta so existe se estiver no INDEX', () => {
    const raiz = raizTeste()
    expect(pastaVencedorExiste(raiz, '02-beta')).toBe(true)
    expect(pastaVencedorExiste(raiz, '99-inventada')).toBe(false)
  })
})

describe('dias no ar', () => {
  const hoje = new Date(2026, 10, 17)
  it('conta dias inteiros desde o inicio', () => {
    expect(diasNoAr('2026-11-14', hoje)).toBe(3)
    expect(diasNoAr('2026-11-17', hoje)).toBe(0)
    expect(diasNoAr('2026-01-01', hoje)).toBe(320)
  })
  it('data invalida ou futura -> null', () => {
    expect(diasNoAr('', hoje)).toBeNull()
    expect(diasNoAr('2026-02-31', hoje)).toBeNull()
    expect(diasNoAr('14/11/2026', hoje)).toBeNull()
    expect(diasNoAr('2026-12-01', hoje)).toBeNull()
  })
})

describe('veredicto do vencedor', () => {
  let repo: SqliteRepo
  beforeEach(() => {
    repo = new SqliteRepo(':memory:')
    repo.migrar()
  })
  it('migracao 13 e aditiva: versao seguinte a 12, so cria tabela nova', () => {
    const i = MIGRACOES.findIndex((x) => x.versao === 13)
    const m = MIGRACOES[i]!
    expect(m.versao).toBe(MIGRACOES[i - 1]!.versao + 1)
    expect(m.sql).toMatch(/CREATE TABLE IF NOT EXISTS vencedor_veredicto/)
    expect(m.sql).not.toMatch(/ALTER|DROP|DELETE/i)
    repo.migrar()
    expect(repo.lerVeredictos()).toEqual({})
  })
  it('guardar -> ler faz roundtrip e a segunda gravacao substitui', () => {
    const r = repo.guardarVeredicto('01-alfa', 'sim', '  boa  ')
    expect(r).toMatchObject({ pasta: '01-alfa', veredicto: 'sim', nota: 'boa' })
    expect(repo.lerVeredictos()['01-alfa']).toMatchObject({ veredicto: 'sim', nota: 'boa' })
    repo.guardarVeredicto('01-alfa', 'nao', '')
    const todos = repo.lerVeredictos()
    expect(Object.keys(todos)).toEqual(['01-alfa'])
    expect(todos['01-alfa']).toMatchObject({ veredicto: 'nao', nota: '' })
  })
  it('rejeita valores maus', () => {
    expect(() => repo.guardarVeredicto('01-alfa', 'talvez', '')).toThrow()
    expect(() => repo.guardarVeredicto('../x', 'sim', '')).toThrow()
    expect(() => repo.guardarVeredicto(5, 'sim', '')).toThrow()
    expect(() => repo.guardarVeredicto('01-alfa', 'sim', 'x'.repeat(281))).toThrow()
    expect(() => repo.guardarVeredicto('01-alfa', 'sim', 7)).toThrow()
    expect(repo.lerVeredictos()).toEqual({})
  })
})
