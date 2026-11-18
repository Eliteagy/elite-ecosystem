import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { carregarFiltro } from '../src/main/filtro'
import { criativosSemente } from '../src/main/criativos/semente'
import { verificarCriativo } from '../src/main/criativos/verificar'
import { SqliteRepo } from '../src/main/db/sqlite'
import { rico, semMarcacao } from '../src/shared/criativos/rico'
import { camposDeTexto, camposPorOmissao, DIMENSOES, MEDIR_JS, MEDIR_LINHAS_JS, MODELOS, modeloPorId } from '../src/shared/criativos/templates'

const cerebro = join(__dirname, '..', '..', 'cerebro')
const imgs = join(__dirname, '..', '..', 'imgs')
// Os testes que dependem do filtro (cerebro/ do dono) so correm se essa pasta existir (ADS_ROOT); o repositorio nao a traz.
const TEM = existsSync(join(cerebro, 'conhecimento', 'proibidas-pt.json'))
const filtro = TEM ? carregarFiltro(cerebro) : (null as never)

describe.skipIf(!TEM)('texto rico', () => {
  it('converte a marcacao minima em spans', () => {
    expect(rico('a **b** ==c== [[d]] {{e}}')).toBe('a <b>b</b> <mark class="hy">c</mark> <span class="chip">d</span> <span class="ac">e</span>')
  })
  it('escapa HTML e quebra linhas', () => {
    expect(rico('<i>x</i> & y\nz')).toBe('&lt;i&gt;x&lt;/i&gt; &amp; y<br>z')
  })
  it('o filtro le o texto SEM a marcacao', () => {
    expect(semMarcacao('a **b** ==c== [[d]] {{e}}')).toBe('a b c d e')
  })
})

describe.skipIf(!TEM)('semente e base de dados', () => {
  let repo: SqliteRepo
  let lr: number
  beforeEach(() => {
    repo = new SqliteRepo(':memory:')
    repo.migrar()
    repo.semear()
    lr = repo.listarEspacos().find((e) => e.nome === 'Espaço Exemplo')!.id
  })
  it('semeia 17 vet (A-D + 7 novos, 2 chats, 6 copiados de vencedores) e 20 do banco, tudo draft', () => {
    const l = repo.listarCriativos(lr)
    expect(l).toHaveLength(37)
    expect(l.filter((c) => c.nicho === 'vet').map((c) => c.codigo).sort()).toEqual(
      ['VET_EST_A1', 'VET_EST_B1', 'VET_EST_C1', 'VET_EST_D1', 'VET_EST_E1', 'VET_EST_F1', 'VET_EST_G1', 'VET_EST_H1', 'VET_EST_H2', 'VET_EST_I1', 'VET_EST_J1', 'VET_VEN_091', 'VET_VEN_111', 'VET_VEN_121', 'VET_VEN_161', 'VET_VEN_181', 'VET_VEN_201'].sort(),
    )
    expect(l.some((c) => c.codigo === 'OFI_EST_A1')).toBe(true)
    expect(l.every((c) => c.estado === 'draft')).toBe(true)
    expect(new Set(l.map((c) => c.modelo))).toEqual(new Set(MODELOS.map((m) => m.id)))
  })
  it('semear e idempotente e nao toca no que o utilizador editou', () => {
    const c = repo.listarCriativos(lr).find((x) => x.codigo === 'VET_EST_A1')!
    repo.guardarCriativo({ id: c.id, espacoId: lr, nicho: c.nicho, codigo: c.codigo, modelo: c.modelo, formato: c.formato, campos: { ...c.campos, pergunta: 'EDITADO' }, estado: 'ready', notas: 'x' })
    repo.semear()
    repo.semear()
    expect(repo.listarCriativos(lr)).toHaveLength(37)
    expect(repo.obterCriativo(c.id)!.campos.pergunta).toBe('EDITADO')
    expect(repo.obterCriativo(c.id)!.estado).toBe('ready')
  })
  it('semente revista: linha nunca editada acompanha a semente actual; a editada nao', () => {
    const db = (repo as unknown as { db: { prepare(s: string): { run(...a: unknown[]): void } } }).db
    db.prepare("UPDATE criativos SET campos = '{}' WHERE codigo = 'VET_EST_A1'").run()
    const b = repo.listarCriativos(lr).find((x) => x.codigo === 'VET_EST_B1')!
    repo.guardarCriativo({ id: b.id, espacoId: lr, nicho: b.nicho, codigo: b.codigo, modelo: b.modelo, formato: b.formato, campos: { a: 'MEU' }, estado: 'draft', notas: '' })
    repo.semear()
    const l = repo.listarCriativos(lr)
    expect(l.find((x) => x.codigo === 'VET_EST_A1')!.campos.pergunta).toContain('200.000€')
    expect(l.find((x) => x.codigo === 'VET_EST_B1')!.campos).toEqual({ a: 'MEU' })
  })
  it('duplicar da o codigo seguinte e nasce draft', () => {
    const c = repo.listarCriativos(lr).find((x) => x.codigo === 'VET_EST_A1')!
    expect(repo.duplicarCriativo(c.id)!.codigo).toBe('VET_EST_A2')
    expect(repo.duplicarCriativo(c.id)!.codigo).toBe('VET_EST_A3')
    expect(repo.duplicarCriativo(c.id)!.estado).toBe('draft')
  })
  it('ligar PNG e mudar estado persistem', () => {
    const c = repo.listarCriativos(lr)[0]!
    repo.ligarPngCriativo(c.id, 'C:/x/a.png')
    expect(repo.definirEstadoCriativo(c.id, 'live')!.estado).toBe('live')
    expect(repo.obterCriativo(c.id)!.pngPath).toBe('C:/x/a.png')
  })
})

describe.skipIf(!TEM)('semente verbatim e filtrada', () => {
  const semente = criativosSemente()
  it('todos os campos de texto da semente passam o filtro (zero bloqueios)', () => {
    const maus: string[] = []
    for (const s of semente) {
      const r = verificarCriativo(filtro, s.modelo, s.campos, 'espaco-exemplo')
      for (const [k, f] of Object.entries(r.campos)) if (f.bloqueado) maus.push(`${s.codigo}.${k}: ${f.bloqueios.map((b) => b.id).join(',')} ${f.exclamacoes}`)
    }
    expect(maus).toEqual([])
  })
  it('respeita o max de cada campo', () => {
    const maus: string[] = []
    for (const s of semente) {
      const m = modeloPorId(s.modelo)!
      for (const f of camposDeTexto(m)) {
        const v = s.campos[f.id]
        const itens = Array.isArray(v) ? v : [typeof v === 'string' ? v : '']
        for (const t of itens) if (t.length > f.max) maus.push(`${s.codigo}.${f.id} ${t.length}>${f.max}`)
      }
    }
    expect(maus).toEqual([])
  })
  it('o texto dos vencedores de exemplo e verbatim', () => {
    const a = semente.find((s) => s.codigo === 'VET_EST_A1')!
    expect(semMarcacao(String(a.campos.pergunta))).toBe('Se és dono de um negócio local que fatura mais de 200.000€ por ano, tens este problema?')
    expect(a.campos.frase).toBe('ENTÃO PÁRA AQUI, ISTO É PARA TI.')
  })

  // Referencias do dono (16-11): cada formato tem a sua voz. A mesma frase colada em 7 de 10 anuncios
  // vet foi o defeito. Frases curtas (< 25 car.: "Isto é para ti.", o CTA "Preenche o formulário") sao estrutura obrigatoria e ficam de fora.
  // Linhas FIXAS das estruturas do dono (cerebro/conhecimento/copy-dono.md): repetem-se por definicao,
  // como o CTA. So a frase EXACTA; qualquer outra frase longa repetida continua a contar.
  const FRASES_FIXAS_DONO = new Set(['então pára aqui, isto é para ti.'])
  const repetidas = (lista: { codigo: string; nicho: string; modelo: string; campos: Record<string, unknown> }[]): string[] => {
    const onde = new Map<string, Set<string>>()
    for (const s of lista) {
      for (const f of camposDeTexto(modeloPorId(s.modelo)!)) {
        const v = s.campos[f.id]
        for (const t of Array.isArray(v) ? v : [typeof v === 'string' ? v : '']) {
          for (const frase of semMarcacao(String(t)).replace(/^>\s*/, '').split(/(?<=[.?!])\s+|\n/)) {
            const n = frase.replace(/\s+/g, ' ').trim().toLowerCase()
            if (n.length < 25 || FRASES_FIXAS_DONO.has(n)) continue
            const k = `${s.nicho}|${n}`
            onde.set(k, (onde.get(k) ?? new Set()).add(s.codigo))
          }
        }
      }
    }
    return [...onde].filter(([, c]) => c.size > 2).map(([k, c]) => `${k} -> ${[...c].join(',')}`)
  }
  it('nenhuma frase igual em mais de 2 anuncios do mesmo nicho', () => {
    expect(repetidas(semente)).toEqual([])
  })
  it('PLANTA: a mesma frase em 3 anuncios vet fica vermelho', () => {
    const f = 'Pomos os donos a marcar sozinhos, por WhatsApp.'
    const p = semente.map((s) => (['VET_EST_F1', 'VET_EST_G1', 'VET_EST_I1'].includes(s.codigo) && s.modelo === 'post-tweet' ? { ...s, campos: { ...s.campos, texto: f } } : s))
      .map((s) => (s.codigo === 'VET_EST_F1' ? { ...s, campos: { ...s.campos, respostas: [f] } } : s))
      .map((s) => (s.codigo === 'VET_EST_I1' ? { ...s, campos: { ...s.campos, legendas: [f] } } : s))
    expect(repetidas(p).length).toBeGreaterThan(0)
  })
})

describe.skipIf(!TEM)('o filtro bloqueia o Export', () => {
  it('"você" num campo bloqueia o criativo e nomeia o campo e a regra', () => {
    const base = criativosSemente().find((s) => s.codigo === 'VET_EST_A1')!
    const limpo = verificarCriativo(filtro, base.modelo, base.campos, 'espaco-exemplo')
    expect(limpo.bloqueado).toBe(false)
    const r = verificarCriativo(filtro, base.modelo, { ...base.campos, pergunta: 'Você está perdendo clientes?' }, 'espaco-exemplo')
    expect(r.bloqueado).toBe(true)
    expect(r.campos.pergunta?.bloqueios.map((b) => b.id)).toContain('ptbr-voce')
  })
  it('a marcacao nao esconde o bloqueio', () => {
    const r = verificarCriativo(filtro, 'muro', { a: '**Você** aqui', b: [], c: '', cor: 'verde' })
    expect(r.bloqueado).toBe(true)
  })
  it('template desconhecido falha fechado', () => {
    expect(verificarCriativo(filtro, 'nao-existe', {}).bloqueado).toBe(true)
  })
})

describe.skipIf(!TEM)('cada template renderiza sem transbordar (layout medido no Electron)', () => {
  it('texto mais longo da semente, feed e story, sem corte nem fora do quadro', { timeout: 180000 }, () => {
    const fotos: Record<string, string> = {}
    const andar = (d: string, pre: string): void => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        if (e.isDirectory()) andar(join(d, e.name), `${pre}${e.name}/`)
        else if (/\.(jpe?g|png)$/i.test(e.name)) fotos[`${pre}${e.name}`] = `data:image/${/png$/i.test(e.name) ? 'png' : 'jpeg'};base64,${readFileSync(join(d, e.name)).toString('base64')}`
      }
    }
    andar(imgs, '')
    const semente = criativosSemente()
    const dir = mkdtempSync(join(tmpdir(), 'adscale-overflow-'))
    const itens: Array<{ id: string; file: string; w: number; h: number }> = []
    for (const m of MODELOS) {
      const tam = (c: Record<string, unknown>): number => JSON.stringify(c).length
      const doModelo = semente.filter((s) => s.modelo === m.id).sort((a, b) => tam(b.campos) - tam(a.campos))
      expect(doModelo.length, m.id).toBeGreaterThan(0)
      const pior = doModelo[0]!
      for (const formato of ['feed', 'story'] as const) {
        const campos = { ...camposPorOmissao(m), ...pior.campos }
        const html = m.render(campos, { formato, fotos })
        const file = join(dir, `${m.id}-${formato}.html`)
        writeFileSync(file, html, 'utf8')
        itens.push({ id: `${m.id}/${formato}/${pior.codigo}`, file, w: DIMENSOES[formato].w, h: DIMENSOES[formato].h })
      }
    }
    const man = join(dir, 'manifest.json')
    const out = join(dir, 'out.json')
    writeFileSync(man, JSON.stringify({ out, medir: MEDIR_JS, itens }))
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(NODE_|VITEST|VITE_|TINYPOOL|ELECTRON_RUN)/i.test(k)))
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as unknown as string
    const r = spawnSync(electron, [join(__dirname, '..', 'scripts', 'medir-html.cjs'), man], { env, timeout: 150000, stdio: 'ignore', windowsHide: true })
    expect(r.status, String(r.error)).toBe(0)
    const res = JSON.parse(readFileSync(out, 'utf8')) as Array<{ id: string; problemas: string[] }>
    expect(res).toHaveLength(itens.length)
    expect(res.filter((x) => x.problemas.length).map((x) => `${x.id}: ${x.problemas.join(' | ')}`)).toEqual([])
  })
  it('PLANTA: titulo maior que o cartao (cortado la dentro, mas dentro do quadro) fica vermelho', { timeout: 120000 }, () => {
    const j = criativosSemente().find((s) => s.codigo === 'VET_EST_J1')!
    const m = modeloPorId(j.modelo)!
    const dir = mkdtempSync(join(tmpdir(), 'adscale-recorte-'))
    const itens = [
      { id: 'controlo', campos: j.campos },
      { id: 'planta', campos: { ...j.campos, titulo: 'Vacinas marcadas {{sem telefonemas}} nunca mais, todos os meses. Vacinas marcadas {{sem telefonemas}} nunca mais, todos os meses. Vacinas marcadas sem telefonemas nunca mais' } },
    ].map((x) => {
      const file = join(dir, `${x.id}.html`)
      writeFileSync(file, m.render({ ...camposPorOmissao(m), ...x.campos }, { formato: 'feed', fotos: {} }), 'utf8')
      return { id: x.id, file, w: DIMENSOES.feed.w, h: DIMENSOES.feed.h }
    })
    const out = join(dir, 'out.json')
    const man = join(dir, 'manifest.json')
    writeFileSync(man, JSON.stringify({ out, medir: MEDIR_JS, itens }))
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(NODE_|VITEST|VITE_|TINYPOOL|ELECTRON_RUN)/i.test(k)))
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as unknown as string
    const r = spawnSync(electron, [join(__dirname, '..', 'scripts', 'medir-html.cjs'), man], { env, timeout: 100000, stdio: 'ignore', windowsHide: true })
    expect(r.status, String(r.error)).toBe(0)
    const res = JSON.parse(readFileSync(out, 'utf8')) as Array<{ id: string; problemas: string[] }>
    expect(res.find((x) => x.id === 'controlo')!.problemas).toEqual([])
    expect(res.find((x) => x.id === 'planta')!.problemas.join(' ')).toContain('recortado')
  })
})

describe.skipIf(!TEM)('sem interface desenhada que parece clicavel mas nao e', () => {
  it('nenhum template da semente desenha input, botao de enviar, "Patrocinado", acoes ou seta de swipe', () => {
    for (const c of criativosSemente()) {
      const m = modeloPorId(c.modelo)!
      const html = m.render({ ...camposPorOmissao(m), ...c.campos }, { formato: c.formato, fotos: {} })
      const corpo = html.slice(html.indexOf('<body>'))
      for (const proibido of ['Patrocinado', 'Escreve uma mensagem', 'Responder', 'Partilhar', 'Guardar', '↑', 'class="inp"', 'class="lk f"><svg'])
        expect(corpo.includes(proibido), `${c.codigo} contem ${proibido}`).toBe(false)
      // Autocolante de link falso (icone de corrente), com QUALQUER atributo pelo meio: a Meta proibe
      // UI que parece clicavel e nao e. O teste de string acima foi contornado assim a 16-11.
      expect(corpo.includes('M10 14a4.5 4.5 0 0 0 6.4 0'), `${c.codigo} desenha o icone de link (corrente)`).toBe(false)
    }
  })
})

describe.skipIf(!TEM)('quebras de linha de TODOS os criativos semeados (medidas no Electron)', () => {
  const fotos = (): Record<string, string> => {
    const out: Record<string, string> = {}
    const andar = (d: string, pre: string): void => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        if (e.isDirectory()) andar(join(d, e.name), `${pre}${e.name}/`)
        else if (/\.(jpe?g|png)$/i.test(e.name)) out[`${pre}${e.name}`] = `data:image/${/png$/i.test(e.name) ? 'png' : 'jpeg'};base64,${readFileSync(join(d, e.name)).toString('base64')}`
      }
    }
    andar(imgs, '')
    return out
  }
  const correr = (paginas: Array<{ id: string; html: string; formato: 'feed' | 'story' }>): Array<{ id: string; problemas: string[] }> => {
    const dir = mkdtempSync(join(tmpdir(), 'adscale-linhas-'))
    const itens = paginas.map((p, i) => {
      const file = join(dir, `${i}.html`)
      writeFileSync(file, p.html, 'utf8')
      return { id: p.id, file, w: DIMENSOES[p.formato].w, h: DIMENSOES[p.formato].h }
    })
    const man = join(dir, 'manifest.json')
    const out = join(dir, 'out.json')
    writeFileSync(man, JSON.stringify({ out, medir: '[]', linhas: MEDIR_LINHAS_JS, itens }))
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(NODE_|VITEST|VITE_|TINYPOOL|ELECTRON_RUN)/i.test(k)))
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const r = spawnSync(require('electron') as unknown as string, [join(__dirname, '..', 'scripts', 'medir-html.cjs'), man], { env, timeout: 170000, stdio: 'ignore', windowsHide: true })
    expect(r.status, String(r.error)).toBe(0)
    return JSON.parse(readFileSync(out, 'utf8')) as Array<{ id: string; problemas: string[] }>
  }
  const pagina = (c: ReturnType<typeof criativosSemente>[number], f: Record<string, string>): { id: string; html: string; formato: 'feed' | 'story' } => {
    const m = modeloPorId(c.modelo)!
    return { id: c.codigo, html: m.render({ ...camposPorOmissao(m), ...c.campos }, { formato: c.formato, fotos: f }), formato: c.formato }
  }

  it('nenhuma orfa/viuva, numero separado da unidade ou destaque curto partido (37 criativos)', { timeout: 200000 }, () => {
    const semente = criativosSemente()
    expect(semente).toHaveLength(37)
    const f = fotos()
    const res = correr(semente.map((c) => pagina(c, f)))
    expect(res).toHaveLength(37)
    expect(res.filter((x) => x.problemas.length).map((x) => `${x.id}: ${x.problemas.join(' | ')}`)).toEqual([])
  })

  it('PLANTA: "200 mil" partido por uma largura estreita faz o teste ficar vermelho', { timeout: 120000 }, () => {
    const c = criativosSemente().find((s) => s.codigo === 'VET_EST_G1')!
    const m = modeloPorId(c.modelo)!
    const html = m.render({ ...camposPorOmissao(m), ...c.campos }, { formato: c.formato, fotos: {} })
    // desfaz a cola (nbsp -> espaco) e estreita o texto ate "200 | mil" cair em linhas diferentes
    const partido = html.replace(/ /g, ' ').replace('</style>', '.m-post-tweet .tx{width:640px}</style>')
    const res = correr([{ id: 'planta', html: partido, formato: c.formato }, { id: 'controlo', html, formato: c.formato }])
    expect(res.find((x) => x.id === 'controlo')!.problemas).toEqual([])
    expect(res.find((x) => x.id === 'planta')!.problemas.join(' ')).toMatch(/separado|orfa/)
  })
})
