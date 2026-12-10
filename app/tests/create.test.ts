import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { guardarImagem, pastaUploads } from '../src/main/criativos/upload'
import { SqliteRepo } from '../src/main/db/sqlite'
import { codigoLivre, encaixar, envolver, exemploDe, fotosDoEspaco, frasesDono, gerarVariantes, Historico, htmlParaMarcacao } from '../src/shared/criativos/editor'
import { escreverLayout, lerLayout } from '../src/shared/criativos/layout'
import { rico, semMarcacao } from '../src/shared/criativos/rico'
import { camposPorOmissao, DIMENSOES, IDS_VENCEDORES, MODELOS, modeloPorId } from '../src/shared/criativos/templates'
import type { CamposCriativo } from '../src/shared/tipos'

const textoDe = (c: CamposCriativo, ids: string[]): Record<string, unknown> => Object.fromEntries(ids.map((i) => [i, c[i]]))

describe('Create: layout fica dentro do quadro', () => {
  it('para qualquer deslocamento/escala o bloco inteiro fica em [0,W]x[0,H]', () => {
    for (const quadro of [DIMENSOES.feed, DIMENSOES.story]) {
      let n = 0
      for (let i = 0; i < 400; i++) {
        const base = { w: 80 + ((i * 37) % 900), h: 30 + ((i * 53) % 500), cx: 0, cy: 0 }
        base.cx = base.w / 2 + ((i * 71) % Math.max(1, quadro.w - base.w))
        base.cy = base.h / 2 + ((i * 29) % Math.max(1, quadro.h - base.h))
        const l = encaixar(base, { dx: ((i * 97) % 3000) - 1500, dy: ((i * 131) % 4000) - 2000, s: 0.1 + ((i * 7) % 60) / 10 }, quadro)
        const mw = (base.w * l.s) / 2
        const mh = (base.h * l.s) / 2
        expect(base.cx + l.dx - mw).toBeGreaterThanOrEqual(-0.001)
        expect(base.cx + l.dx + mw).toBeLessThanOrEqual(quadro.w + 0.001)
        expect(base.cy + l.dy - mh).toBeGreaterThanOrEqual(-0.001)
        expect(base.cy + l.dy + mh).toBeLessThanOrEqual(quadro.h + 0.001)
        n++
      }
      expect(n).toBe(400)
    }
  })
  it('layout vai e volta de campos._layout e aparece no HTML renderizado', () => {
    const m = modeloPorId('vencedor-cor')!
    const c = { ...camposPorOmissao(m), nicho: 'Nicho' }
    const html0 = m.render(c, { formato: 'feed', fotos: {} })
    expect(html0).toContain('data-campo="nicho"')
    const c2 = escreverLayout(c, { nicho: { dx: 40, dy: -20, s: 1.2 } })
    expect(lerLayout(c2).nicho).toEqual({ dx: 40, dy: -20, s: 1.2 })
    expect(m.render(c2, { formato: 'feed', fotos: {} })).toContain('[data-campo="nicho"]{transform:translate(40px,-20px) scale(1.2)')
    expect('_layout' in escreverLayout(c2, {})).toBe(false)
  })
})

describe('Create: variantes', () => {
  it('geram ate 5, distintas, e o texto fica VERBATIM', () => {
    const m = modeloPorId('vencedor-cor')!
    const c: CamposCriativo = { ...camposPorOmissao(m), nicho: 'Negocio local', pergunta: 'Tens a agenda cheia de buracos?' }
    const fotos = ['vet/a.jpg', 'vet/b.jpg', 'vet/c.jpg', 'x/d.jpg']
    const vs = gerarVariantes(m, c, 'feed', fotos, 5)
    expect(vs.length).toBeGreaterThan(0)
    expect(vs.length).toBeLessThanOrEqual(5)
    expect(new Set(vs.map((v) => JSON.stringify(v))).size).toBe(vs.length)
    for (const v of vs) {
      const mv = modeloPorId(v.modelo)!
      const ids = m.campos.filter((f) => f.tipo === 'texto' || f.tipo === 'texto-rico' || f.tipo === 'lista').map((f) => f.id).filter((i) => c[i] && mv.campos.some((x) => x.id === i))
      expect(textoDe(v.campos, ids)).toEqual(textoDe(c, ids))
      expect(ids.length).toBeGreaterThan(0)
    }
  })
  it('em todos os modelos nenhum texto muda', () => {
    for (const m of MODELOS) {
      const c = camposPorOmissao(m)
      for (const v of gerarVariantes(m, c, m.formatos[0]!, ['a/1.jpg', 'a/2.jpg'], 5)) {
        for (const f of m.campos.filter((x) => (x.tipo === 'texto' || x.tipo === 'texto-rico') && c[x.id])) {
          if (modeloPorId(v.modelo)!.campos.some((x) => x.id === f.id)) expect(v.campos[f.id]).toBe(c[f.id])
        }
      }
    }
  })
})

describe('Create: desfazer/refazer', () => {
  it('ida e volta e agrupa escrita seguida', () => {
    const h = new Historico({ n: 0 })
    h.empurrar({ n: 1 })
    h.empurrar({ n: 2 })
    expect(h.desfazer()).toEqual({ n: 1 })
    expect(h.desfazer()).toEqual({ n: 0 })
    expect(h.desfazer()).toBeNull()
    expect(h.refazer()).toEqual({ n: 1 })
    expect(h.refazer()).toEqual({ n: 2 })
    expect(h.refazer()).toBeNull()
    const g = new Historico({ t: '' })
    g.empurrar({ t: 'a' }, 'f', 1000)
    g.empurrar({ t: 'ab' }, 'f', 1200)
    g.empurrar({ t: 'abc' }, 'f', 1300)
    expect(g.desfazer()).toEqual({ t: '' })
    g.refazer()
    g.empurrar({ t: 'x' })
    expect(h.podeRefazer).toBe(false)
  })
})

describe('Create: template guardado reabre identico', () => {
  it('campos + layout fazem ida e volta pela BD e renderizam o mesmo HTML', () => {
    const repo = new SqliteRepo(':memory:')
    repo.migrar()
    repo.semear()
    const esp = repo.listarEspacos()[0]!.id
    const m = modeloPorId('vencedor-cor')!
    const campos = escreverLayout({ ...camposPorOmissao(m), nicho: 'O MEU NEGOCIO' }, { nicho: { dx: 12, dy: 30, s: 1.1 } })
    const t = repo.guardarMeuTemplate({ espacoId: esp, nome: 'O meu', modelo: m.id, formato: 'story', campos })
    const lido = repo.listarMeusTemplates(esp)[0]!
    expect(lido.id).toBe(t.id)
    expect(lido.campos).toEqual(campos)
    expect(m.render(lido.campos, { formato: lido.formato, fotos: {} })).toBe(m.render(campos, { formato: 'story', fotos: {} }))
  })
  it('Create grava autor=dono e pai_id; cada Guardar cria uma versao', () => {
    const repo = new SqliteRepo(':memory:')
    repo.migrar()
    repo.semear()
    const esp = repo.listarEspacos()[0]!.id
    const m = modeloPorId('vencedor-cor')!
    const pai = repo.guardarCriativo({ espacoId: esp, nicho: 'vet', codigo: 'VET_J_1', modelo: m.id, formato: 'feed', campos: camposPorOmissao(m), estado: 'draft', notas: '', autor: 'dono' })
    const v = repo.guardarCriativo({ espacoId: esp, nicho: 'vet', codigo: 'VET_J_1_V1', modelo: m.id, formato: 'feed', campos: camposPorOmissao(m), estado: 'draft', notas: '', autor: 'dono', paiId: pai.id })
    expect(pai.autor).toBe('dono')
    expect(v.paiId).toBe(pai.id)
    repo.guardarVersao(pai.id)
    repo.guardarVersao(pai.id)
    expect(repo.listarVersoes(pai.id)).toHaveLength(2)
    const un = repo.listarEspacos().find((e) => e.nome === 'Espaço Terceiro')!
    expect(repo.listarMarcas(un.id)[0]?.lingua).toBe('en')
  })
})

describe('Create: uploads', () => {
  it('imagem cai em imgs/<espaco>/uploads/, sem sobrescrever e sem sair de imgs/', () => {
    const imgs = mkdtempSync(join(tmpdir(), 'adscale-imgs-'))
    const a = guardarImagem(imgs, 'Espaço Exemplo', 'Foto Minha.JPG', new Uint8Array([1, 2, 3]))
    const b = guardarImagem(imgs, 'Espaço Exemplo', 'Foto Minha.JPG', new Uint8Array([4]))
    expect(a).toBe('espaco-exemplo/uploads/Foto_Minha.JPG')
    expect(b).toBe('espaco-exemplo/uploads/Foto_Minha-2.JPG')
    expect(existsSync(join(pastaUploads(imgs, 'Espaço Exemplo'), 'Foto_Minha.JPG'))).toBe(true)
    expect([...readFileSync(join(imgs, a))]).toEqual([1, 2, 3])
    expect(guardarImagem(imgs, 'Espaço Terceiro', '../../evil.png', new Uint8Array([9]))).toBe('espaco-terceiro/uploads/evil.png')
    expect(() => guardarImagem(imgs, 'Espaço Terceiro', 'x.exe', new Uint8Array([1]))).toThrow()
  })
})

describe('Create: utilitarios', () => {
  it.skipIf(!existsSync(join(__dirname, '..', '..', 'cerebro', 'conhecimento', 'copy-dono.md')))('envolver, codigoLivre e frases do dono', () => {
    expect(envolver('ola mundo', 4, 9, 'b').texto).toBe('ola **mundo**')
    expect(envolver('ola **mundo**', 6, 11, 'b').texto).toBe('ola mundo')
    expect(envolver('tudo', 2, 2, 'ac').texto).toBe('{{tudo}}')
    expect(codigoLivre('X_', new Set(['X_1', 'X_2']))).toBe('X_3')
    const md = readFileSync(join(__dirname, '..', '..', 'cerebro', 'conhecimento', 'copy-dono.md'), 'utf8')
    const f = frasesDono(md)
    expect(f.length).toBeGreaterThan(5)
    expect(f.some((x) => x.includes('negócio local'))).toBe(true)
  })
  it('taxa de campos de texto clicaveis no canvas (data-campo) em TODOS os criativos semeados', () => {
    const repo = new SqliteRepo(':memory:')
    repo.migrar()
    repo.semear()
    let total = 0
    let ok = 0
    const falhas: string[] = []
    for (const e of repo.listarEspacos()) {
      for (const c of repo.listarCriativos(e.id)) {
        const m = modeloPorId(c.modelo)
        if (!m) continue
        const campos = { ...camposPorOmissao(m), ...c.campos }
        const html = m.render(campos, { formato: c.formato, fotos: {} })
        for (const f of m.campos.filter((x) => x.tipo === 'texto' || x.tipo === 'texto-rico')) {
          const v = campos[f.id]
          if (typeof v !== 'string' || !semMarcacao(v).trim()) continue
          total++
          if (html.includes(`data-campo="${f.id}"`)) ok++
          else falhas.push(`${m.id}.${f.id}`)
        }
      }
    }
    const porModelo = [...new Set(falhas)].slice(0, 40)
    console.log(`MATCH data-campo: ${ok}/${total} (${((100 * ok) / total).toFixed(1)}%) | vencedores: ${IDS_VENCEDORES.size} | sem match: ${porModelo.join(', ')}`)
    expect(total).toBeGreaterThan(50)
    expect(ok / total).toBeGreaterThanOrEqual(0.9)
  })
})

describe('Create: edicao WYSIWYG', () => {
  const casos = ['Tens uma **negocio** a faturar ==mais de 200.000€== por ano?', 'a [[caixa preta]] e {{vermelho}}\nsegunda linha', 'sem marcas', 'x ** y', 'A & B < C > "d"']
  it('marcacao -> HTML -> marcacao fica identica', () => {
    for (const c of casos) expect(htmlParaMarcacao(rico(c))).toBe(c.replace(/\u00a0/g, ' '))
  })
  it('HTML de browser (div/p/br, strong, nbsp, nested) vira marcacao valida', () => {
    expect(htmlParaMarcacao('ola<div>mundo</div><div><br></div>')).toBe('ola\nmundo')
    expect(htmlParaMarcacao('<strong>a</strong>&nbsp;b')).toBe('**a** b')
    expect(htmlParaMarcacao('<span class="chip">x <b>y</b></span>')).toBe('[[x y]]')
  })
})

describe('Create: exemplo e fotos por espaco', () => {
  it('o exemplo vem da seed do espaco/nicho (copy verbatim), nunca em branco', () => {
    const repo = new SqliteRepo(':memory:')
    repo.migrar()
    repo.semear()
    const lr = repo.listarEspacos().find((e) => e.nome === 'Espaço Exemplo')!
    const lista = repo.listarCriativos(lr.id)
    for (const m of MODELOS) {
      const e = exemploDe(m, lista, [], 'vet')
      const seed = lista.find((c) => c.modelo === m.id && c.nicho === 'vet') ?? lista.find((c) => c.modelo === m.id)
      expect(seed, m.id).toBeTruthy()
      for (const [k, v] of Object.entries(seed!.campos)) expect(e.campos[k]).toEqual(v)
      const texto = m.campos.filter((f) => f.tipo === 'texto' || f.tipo === 'texto-rico').some((f) => String(e.campos[f.id] ?? '').trim())
      expect(texto, m.id).toBe(true)
    }
  })
  it('um template aberto noutro espaco traz o nome desse espaco, nunca o da demo, nem o nicho da demo', () => {
    const repo = new SqliteRepo(':memory:')
    repo.migrar()
    repo.semear()
    const lr = repo.listarEspacos().find((e) => e.nome === 'Espaço Exemplo')!
    const outros = repo.listarCriativos(lr.id)
    for (const m of MODELOS) {
      const e = exemploDe(m, [], outros, 'Elite Agency', 'Elite Agency')
      expect(e.nicho, m.id).toBe('Elite Agency')
      const tudo = JSON.stringify(e.campos)
      expect(tudo, m.id).not.toMatch(/Espa[çc]o (Exemplo|Pessoal|Segundo|Terceiro)|Neg[óo]cio Exemplo/)
    }
  })
  it('fotos por defeito: uploads/ do espaco + fotos do nicho; sem 1..15.jpeg nem outros nichos', () => {
    const todas = ['1.jpeg', '15.jpeg', 'codex/vet-1.png', 'codex/vet-2.png', 'codex/fisio-1.png', 'codex/ginasio-2.png', 'espaco-exemplo/uploads/a.jpg', 'espaco-terceiro/uploads/b.jpg']
    expect(fotosDoEspaco(todas, 'Espaço Exemplo', 'vet')).toEqual(['codex/vet-1.png', 'codex/vet-2.png', 'espaco-exemplo/uploads/a.jpg'])
  })
})

describe('Create: frases da ficha da marca', () => {
  it('tira as frases entre aspas e as de Resultado/Diferenca/Dor/Oferta, nunca Proibido', async () => {
    const { frasesDaFicha, fichaVazia } = await import('../src/shared/ficha')
    const f = fichaVazia()
    f.objecoes = '"Não tenho tempo para gravar" → o guião é nosso.'
    f.resultado = 'Uma marca pessoal que a zona reconhece. Agenda cheia de avaliações.'
    f.proibido = '"Resultados garantidos"'
    const out = frasesDaFicha(f)
    expect(out).toContain('Não tenho tempo para gravar')
    expect(out).toContain('Uma marca pessoal que a zona reconhece')
    expect(out).toContain('Agenda cheia de avaliações')
    expect(out.join(' ')).not.toMatch(/garantidos/)
  })
})
