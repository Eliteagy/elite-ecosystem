import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { NICHOS_IMPORTADOS, NOTA_RONDA_BANCO, type Banco } from '../src/main/db/banco-import'

const COPIA = join(process.cwd(), 'src', 'main', 'db', 'banco-criativos.json')
const ORIGEM = join(process.cwd(), '..', 'campanhas', 'banco', 'banco.json')
const banco = JSON.parse(readFileSync(COPIA, 'utf8')) as Banco

let repo: SqliteRepo
let lr: number
beforeEach(() => {
  repo = new SqliteRepo(':memory:')
  repo.migrar()
  repo.semear()
  lr = repo.listarEspacos().find((e) => e.nome === 'Espaço Exemplo')!.id
})

const porPrefixo = (p: string) => repo.listarScripts(lr).find((s) => s.prefixo === p)!

describe('import do banco criativo', () => {
  it('a copia embutida e identica ao banco.json de campanhas (quando a origem existe)', () => {
    if (!existsSync(ORIGEM)) return
    expect(readFileSync(COPIA)).toEqual(readFileSync(ORIGEM))
  })

  it('cria 5 scripts no espaco Espaço Exemplo (7 com os 2 guioes vet), 15 variantes, tudo Draft video-split', () => {
    const todos = repo.listarScripts(lr)
    expect(todos).toHaveLength(7)
    expect(todos[0]!.prefixo).toBe('VET')
    const novos = todos.filter((s) => s.prefixo !== 'VET' && s.prefixo !== 'VJ')
    expect(novos.map((s) => s.prefixo)).toEqual(['OFI', 'OTI', 'FIS', 'GIN', 'SEG'])
    expect(novos.map((s) => s.titulo)).toEqual(NICHOS_IMPORTADOS.map((n) => n.titulo))
    expect(novos.every((s) => s.formato === 'video-split' && s.estado === 'draft' && s.videoPath === null)).toBe(true)
    expect(novos.flatMap((s) => s.variantes)).toHaveLength(15)
    expect(repo.listarScripts(repo.listarEspacos().find((e) => e.nome === 'Espaço Terceiro')!.id)).toHaveLength(0)
  })

  it('variantes da ronda 1: <P>_G1..G3_B1_C1 com Test=on e to-record', () => {
    for (const p of ['OFI', 'OTI', 'FIS', 'GIN', 'SEG']) {
      const s = porPrefixo(p)
      expect(s.variantes.map((v) => v.codigo)).toEqual([`${p}_G1_B1_C1`, `${p}_G2_B1_C1`, `${p}_G3_B1_C1`])
      expect(s.variantes.every((v) => v.testar && v.estado === 'to-record' && v.corpo === 'B1' && v.cta === 'C1')).toBe(true)
    }
  })

  it('o texto PT-PT fica verbatim igual ao banco.json', () => {
    for (const m of NICHOS_IMPORTADOS) {
      const n = banco.nichos[m.chave]!
      const s = porPrefixo(m.prefixo)
      expect(s.ganchos).toEqual(n.ganchos.map((g) => ({ id: g.id, texto: g.fala, angulo: g.angulo, motion: g.motion })))
      expect(s.corpos).toHaveLength(1)
      expect(s.corpos[0]!.id).toBe('B1')
      expect(s.corpos[0]!.blocos).toEqual(n.corpos[0]!.blocos)
      expect(s.corpos[0]!.blocos).toHaveLength(4)
      expect(s.blocos).toEqual(n.corpos[0]!.blocos)
      expect(s.ctas).toEqual(n.ctas.map((c) => ({ id: c.id, texto: c.fala, motion: c.motion })))
      expect(s.ctas).toHaveLength(2)
      expect(s.notas).toContain(n.primario)
      for (const f of n.form) {
        expect(s.notas).toContain(f.pergunta)
        for (const o of f.opcoes) expect(s.notas).toContain(o)
      }
      expect(s.notas).toContain('Texto principal')
      expect(s.notas).toContain('Perguntas do formulário')
      expect(s.notas).toContain('Ronda 1: 3 ganchos com B1 e C1. Ronda 2: o gancho vencedor com C1 vs C2.')
    }
    expect(NOTA_RONDA_BANCO).toBe('Ronda 1: 3 ganchos com B1 e C1. Ronda 2: o gancho vencedor com C1 vs C2.')
  })

  it('e idempotente e nunca sobrescreve edicoes (nem renomear cria duplicado)', () => {
    const antes = repo.listarScripts(lr)
    repo.semear()
    repo.migrar()
    repo.semear()
    expect(repo.listarScripts(lr)).toEqual(antes)

    const o = porPrefixo('OFI')
    repo.guardarScript({ ...o, titulo: 'Oficinas (meu titulo)', ganchos: o.ganchos.map((g) => (g.id === 'G1' ? { ...g, texto: 'EDITADO' } : g)) })
    const t = porPrefixo('OTI')
    repo.guardarScript({ ...t, titulo: 'Oticas renomeadas' })
    repo.semear()
    repo.semear()
    expect(repo.listarScripts(lr)).toHaveLength(7)
    expect(porPrefixo('OFI').titulo).toBe('Oficinas (meu titulo)')
    expect(porPrefixo('OFI').ganchos[0]!.texto).toBe('EDITADO')
    expect(porPrefixo('OFI').ganchos[0]!.angulo).toBe(banco.nichos.oficinas!.ganchos[0]!.angulo)
    expect(porPrefixo('OTI').titulo).toBe('Oticas renomeadas')
  })

  it('o script exemplo fica intacto', () => {
    const v = porPrefixo('VET')
    expect(v.titulo).toBe('Negócio Exemplo — vídeo split (anúncio)')
    expect(v.ctas.map((c) => c.id)).toEqual(['C1', 'C2', 'C3'])
    expect(v.variantes.map((x) => x.codigo)).toEqual(['VET_G1_B1_C1', 'VET_G2_B1_C1', 'VET_G3_B1_C1'])
    expect(v.corpos[0]!.blocos).toHaveLength(4)
  })

  it('o gravado e o motion do gancho sobrevivem a guardar', () => {
    const o = porPrefixo('GIN')
    const r = repo.guardarScript({ ...o, ganchos: o.ganchos.map((g) => (g.id === 'G2' ? { ...g, gravado: true } : g)) })
    expect(r.ganchos[1]!.gravado).toBe(true)
    expect(r.ganchos[1]!.motion).toBe(banco.nichos.ginasios!.ganchos[1]!.motion)
  })
})
