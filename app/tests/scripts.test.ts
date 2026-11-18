import Database from 'better-sqlite3'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { SEMENTE_SCRIPTS } from '../src/main/db/semente-scripts'
import { codigoVariante, gerarEmFalta, legadoParaMatriz, pecasEmTeste, pecasPorGravar, totalPossivel } from '../src/shared/scripts'
import type { BlocoScript, ScriptEntrada } from '../src/shared/tipos'

let repo: SqliteRepo
let lr: number
let ud: number
beforeEach(() => {
  repo = new SqliteRepo(':memory:')
  repo.migrar()
  repo.semear()
  const esp = repo.listarEspacos()
  lr = esp.find((e) => e.nome === 'Espaço Exemplo')!.id
  ud = esp.find((e) => e.nome === 'Espaço Terceiro')!.id
})

const novo = (espacoId: number, extra: Partial<ScriptEntrada> = {}): ScriptEntrada => ({
  espacoId,
  titulo: 'Teste',
  formato: 'video-split',
  estado: 'draft',
  prefixo: 'tst',
  ganchos: [{ id: 'G1', texto: 'Olá, ação!' }],
  corpos: [{ id: 'B1', nome: 'Corpo principal', blocos: [{ tempo: '0–3 s', fala: 'Fala PT-PT', motion: 'Mapa' }] }],
  ctas: [{ id: 'C1', texto: 'Liga já', motion: 'Botão' }],
  variantes: [],
  notas: 'nota',
  ...extra,
})

describe('scripts: semente da matriz', () => {
  it('semear e migrar 2x nao duplica', () => {
    repo.semear()
    repo.migrar()
    repo.semear()
    expect(repo.listarScripts(lr)).toHaveLength(7) // vet + guiao do dono + 5 nichos do banco
    expect(repo.listarScripts(ud)).toHaveLength(0)
  })
  it('o guiao do negocio exemplo fica verbatim: B1 com 4 blocos, C1-C3, 3 variantes a testar', () => {
    const s = repo.listarScripts(lr)[0]!
    const src = SEMENTE_SCRIPTS[0]!
    expect(s.titulo).toBe('Negócio Exemplo — vídeo split (anúncio)')
    expect(s.prefixo).toBe('VET')
    expect(s.ganchos).toEqual(src.ganchos)
    expect(s.corpos).toEqual(src.corpos)
    expect(s.corpos).toHaveLength(1)
    expect(s.corpos[0]!.nome).toBe('Corpo principal')
    expect(s.corpos[0]!.blocos).toHaveLength(4)
    expect(s.corpos[0]!.blocos[2]!.fala).toContain('Sem a receção pegar no telefone.')
    expect(s.blocos).toEqual(s.corpos[0]!.blocos)
    expect(s.ctas.map((c) => c.id)).toEqual(['C1', 'C2', 'C3'])
    expect(s.ctas[0]!.texto).toBe('Carrega no botão, responde a quatro perguntas, e eu ligo-te.')
    expect(s.ctas[1]!.texto).toBe('Carrega no botão e diz-me quantos clientes tens no programa. Eu faço-te a conta do que estás a perder.')
    expect(s.ctas[2]!.motion).toBe('Cronómetro 0:30 + formulário.')
    expect(s.variantes.map((v) => v.codigo)).toEqual(['VET_G1_B1_C1', 'VET_G2_B1_C1', 'VET_G3_B1_C1'])
    expect(s.variantes.every((v) => v.testar && v.estado === 'to-record' && v.videoPath === null)).toBe(true)
    expect(s.notas).toContain('Guardar na pasta de vídeos do anúncio.')
    expect(s.notas).toContain('Ronda 1: testar os 3 ganchos com o mesmo corpo e o C1. Ronda 2: o gancho vencedor com C1 vs C2 vs C3.')
  })
})

describe('scripts: migracao do formato antigo (corpo unico)', () => {
  const blocosAntigos: BlocoScript[] = [
    { tempo: '3–9 s', fala: 'um', motion: 'm1' },
    { tempo: '9–13 s', fala: 'dois', motion: 'm2' },
    { tempo: '13–22 s', fala: 'tres', motion: 'm3' },
    { tempo: '22–27 s', fala: 'quatro', motion: 'm4' },
    { tempo: '27–32 s', fala: 'Carrega no botão, responde a quatro perguntas, e eu ligo-te.', motion: 'Botão do formulário a pulsar.' },
  ]

  it('legadoParaMatriz: ultimo bloco vira o CTA C1 e o resto fica em B1', () => {
    const m = legadoParaMatriz(blocosAntigos)
    expect(m.corpos).toEqual([{ id: 'B1', nome: 'Corpo principal', blocos: blocosAntigos.slice(0, 4) }])
    expect(m.ctas).toEqual([{ id: 'C1', texto: blocosAntigos[4]!.fala, motion: blocosAntigos[4]!.motion }])
    expect(legadoParaMatriz([blocosAntigos[0]!]).ctas).toEqual([])
    expect(legadoParaMatriz([])).toEqual({ corpos: [], ctas: [] })
  })

  it('uma base antiga e convertida no sitio, enriquecida uma so vez, sem apagar edicoes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'adscale-mig-'))
    const ficheiro = join(dir, 'x.db')
    const a = new SqliteRepo(ficheiro)
    a.migrar()
    a.semear()
    a.fechar()
    // devolve o script semeado ao formato antigo (corpos vazios, 5 blocos, sem prefixo, nao semeado)
    const raw = new Database(ficheiro)
    raw.prepare("UPDATE scripts SET corpos = '[]', ctas = '[]', variantes = '[]', prefixo = '', semente_v3 = 0, blocos = ?, notas = ? WHERE prefixo = 'VET'").run(
      JSON.stringify(blocosAntigos),
      'nota antiga',
    )
    raw.close()

    const b = new SqliteRepo(ficheiro)
    b.migrar()
    b.migrar()
    let s = b.listarScripts(b.listarEspacos()[0]!.id)[0]!
    expect(s.corpos).toHaveLength(1)
    expect(s.corpos[0]!.blocos).toHaveLength(4)
    expect(s.ctas.map((c) => c.id)).toEqual(['C1'])
    expect(s.ctas[0]!.texto).toBe(blocosAntigos[4]!.fala)

    b.semear()
    b.semear()
    s = b.listarScripts(b.listarEspacos()[0]!.id)[0]!
    expect(s.prefixo).toBe('VET')
    expect(s.ctas.map((c) => c.id)).toEqual(['C1', 'C2', 'C3'])
    expect(s.variantes).toHaveLength(3)
    expect(s.notas.startsWith('nota antiga')).toBe(true)
    expect(s.notas.match(/Ronda 1:/g)).toHaveLength(1)

    // edicoes do utilizador sobrevivem a novos arranques
    b.guardarScript({ ...s, ctas: s.ctas.filter((c) => c.id !== 'C2'), variantes: s.variantes.slice(0, 1) })
    b.migrar()
    b.semear()
    s = b.listarScripts(b.listarEspacos()[0]!.id)[0]!
    expect(s.ctas.map((c) => c.id)).toEqual(['C1', 'C3'])
    expect(s.variantes).toHaveLength(1)
    b.fechar()
  })
})

describe('scripts: gerar variantes sem duplicar', () => {
  it('gera so as combinacoes em falta e e idempotente', () => {
    const s = repo.listarScripts(lr)[0]!
    expect(totalPossivel(s)).toBe(9)
    const novas = gerarEmFalta(s)
    expect(novas).toHaveLength(6)
    expect(novas.every((v) => v.estado === 'idea' && !v.testar && v.videoPath === null)).toBe(true)
    expect(new Set(novas.map((v) => v.codigo)).size).toBe(6)
    expect(novas.map((v) => v.codigo)).toContain('VET_G2_B1_C3')
    const completo = { ...s, variantes: [...s.variantes, ...novas] }
    expect(gerarEmFalta(completo)).toEqual([])
    expect(codigoVariante(' vet ', 'G1', 'B1', 'C2')).toBe('VET_G1_B1_C2')
    expect(codigoVariante('', 'G1', 'B1', 'C2')).toBe('VAR_G1_B1_C2')
  })
})

describe('scripts: lista de gravacao', () => {
  it('pecas unicas das variantes a testar, e so as por gravar', () => {
    const s = repo.listarScripts(lr)[0]!
    expect(pecasEmTeste(s).map((p) => p.id)).toEqual(['G1', 'G2', 'G3', 'B1', 'C1'])
    const g2 = { ...s, ganchos: s.ganchos.map((g) => (g.id === 'G2' ? { ...g, gravado: true } : g)) }
    expect(pecasPorGravar(g2).map((p) => p.id)).toEqual(['G1', 'G3', 'B1', 'C1'])
    const sem = { ...s, variantes: s.variantes.map((v) => ({ ...v, testar: v.codigo === 'VET_G1_B1_C1' })) }
    expect(pecasEmTeste(sem).map((p) => p.id)).toEqual(['G1', 'B1', 'C1'])
    const outra = { ...sem, variantes: [...sem.variantes, ...gerarEmFalta(sem).map((v) => ({ ...v, testar: v.codigo === 'VET_G1_B1_C3' }))] }
    expect(pecasEmTeste(outra).map((p) => p.id)).toEqual(['G1', 'B1', 'C1', 'C3'])
  })
  it('o campo gravado persiste e nao e inventado', () => {
    const s = repo.listarScripts(lr)[0]!
    const r = repo.guardarScript({ ...s, ctas: s.ctas.map((c) => (c.id === 'C1' ? { ...c, gravado: true } : c)) })
    expect(r.ctas.find((c) => c.id === 'C1')!.gravado).toBe(true)
    expect(r.ctas.find((c) => c.id === 'C2')!.gravado).toBeUndefined()
  })
})

describe('scripts: guardar, obter, listar', () => {
  it('cria, le de volta e lista so o espaco pedido', () => {
    const c = repo.guardarScript(novo(ud))
    expect(c.id).toBeGreaterThan(0)
    expect(repo.obterScript(c.id)).toEqual(c)
    expect(c.prefixo).toBe('TST')
    expect(c.blocos).toEqual(c.corpos[0]!.blocos)
    expect(c.ganchos[0]!.texto).toBe('Olá, ação!')
    expect(repo.listarScripts(ud).map((s) => s.id)).toEqual([c.id])
  })
  it('actualizar mantem o video do script e o video de cada variante, e nao cria linha', () => {
    const c = repo.guardarScript(novo(ud, { variantes: [{ codigo: 'TST_G1_B1_C1', gancho: 'G1', corpo: 'B1', cta: 'C1', estado: 'idea', testar: true, videoPath: null, notas: '' }] }))
    repo.ligarVideo(c.id, 'C:\\v\\raw.mp4')
    expect(repo.ligarVideoVariante(c.id, 'TST_G1_B1_C1', 'C:\\v\\TST_G1_B1_C1.mp4')!.variantes[0]!.videoPath).toBe('C:\\v\\TST_G1_B1_C1.mp4')
    // o renderer manda videoPath antigo (null); a base nao o perde
    const u = repo.guardarScript({ ...novo(ud, { variantes: c.variantes }), id: c.id, titulo: 'Outro', estado: 'recorded' })
    expect(u.titulo).toBe('Outro')
    expect(u.estado).toBe('recorded')
    expect(u.videoPath).toBe('C:\\v\\raw.mp4')
    expect(u.variantes[0]!.videoPath).toBe('C:\\v\\TST_G1_B1_C1.mp4')
    expect(repo.listarScripts(ud)).toHaveLength(1)
    expect(repo.ligarVideoVariante(c.id, 'TST_G1_B1_C1', null)!.variantes[0]!.videoPath).toBeNull()
    expect(repo.ligarVideoVariante(c.id, 'NAO_EXISTE', 'x.mp4')).toBeNull()
  })
  it('estados invalidos caem em valores seguros; script inexistente devolve null', () => {
    const c = repo.guardarScript(novo(ud, { estado: 'xpto' as never, variantes: [{ codigo: 'A', gancho: 'G1', corpo: 'B1', cta: 'C1', estado: 'foo' as never, testar: 'sim' as never, videoPath: null, notas: '' }] }))
    expect(c.estado).toBe('draft')
    expect(c.variantes[0]!.estado).toBe('idea')
    expect(c.variantes[0]!.testar).toBe(false)
    expect(repo.obterScript(9999)).toBeNull()
  })
  it('titulo duplicado no mesmo espaco e recusado', () => {
    repo.guardarScript(novo(ud))
    expect(() => repo.guardarScript(novo(ud))).toThrow()
  })
})

describe('scripts: video do script', () => {
  it('liga e desliga; id inexistente devolve null', () => {
    const c = repo.guardarScript(novo(ud))
    expect(repo.ligarVideo(c.id, 'C:\\v\\gancho1.mov')!.videoPath).toBe('C:\\v\\gancho1.mov')
    expect(repo.ligarVideo(c.id, null)!.videoPath).toBeNull()
    expect(repo.ligarVideo(9999, 'x.mp4')).toBeNull()
  })
})
