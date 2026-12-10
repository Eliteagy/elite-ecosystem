import type Database from 'better-sqlite3'
import {
  TIPOS_HOOK,
  type Carrossel,
  type DiaEstrategia,
  type Estrategia,
  type EstruturaAnuncio,
  type Hook,
  type HookEntrada,
  type PassoEstrutura,
  type Slide,
  type TipoHook,
} from '../../shared/conteudo'
import { ESTRUTURAS_SEMENTE, HOOKS_SEMENTE } from './semente'

const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const json = <T>(s: string, def: T): T => {
  try {
    return JSON.parse(s) as T
  } catch {
    return def
  }
}

/** Valida um hook vindo do renderer ou da IA. Erro claro em vez de ignorar. */
export function validarHook(x: unknown): HookEntrada {
  const o = (x ?? {}) as Record<string, unknown>
  const texto = txt(o['texto'], 400)
  if (texto.length < 5) throw new Error('O hook tem de ter pelo menos 5 letras.')
  const tipo = TIPOS_HOOK.includes(o['tipo'] as TipoHook) ? (o['tipo'] as TipoHook) : 'curiosidade'
  const id = o['id']
  return {
    ...(typeof id === 'number' && Number.isInteger(id) ? { id } : {}),
    texto,
    tipo,
    papel: txt(o['papel'], 40),
    nicho: txt(o['nicho'], 80),
    perfil: txt(o['perfil'], 80),
    fonte: txt(o['fonte'], 120),
    funcionou: o['funcionou'] === true,
    nota: txt(o['nota'], 300),
  }
}

export function validarSlides(x: unknown): Slide[] {
  if (!Array.isArray(x) || x.length < 1 || x.length > 12) throw new Error('Um carrossel tem de 1 a 12 slides.')
  return x.map((s) => {
    const o = (s ?? {}) as Record<string, unknown>
    const consulta = txt(o['consulta'], 60)
    return { titulo: txt(o['titulo'], 160), texto: txt(o['texto'], 400), imagem: txt(o['imagem'], 300), ...(consulta ? { consulta } : {}) }
  })
}

type LinhaHook = { id: number; texto: string; tipo: TipoHook; papel: string; nicho: string; perfil: string; fonte: string; funcionou: number; nota: string; criado_em: string }
const paraHook = (l: LinhaHook): Hook => ({
  id: l.id,
  texto: l.texto,
  tipo: l.tipo,
  papel: l.papel,
  nicho: l.nicho,
  perfil: l.perfil,
  fonte: l.fonte,
  funcionou: l.funcionou === 1,
  nota: l.nota,
  criadoEm: l.criado_em,
})

type LinhaEstr = { id: number; modelo: string; cliente: string; mantra: string; interesses: string; ao_vivo: string; semana: string; criado_em: string }
const paraEstrategia = (l: LinhaEstr): Estrategia => ({
  id: l.id,
  modelo: l.modelo,
  cliente: l.cliente,
  mantra: l.mantra,
  interesses: json<string[]>(l.interesses, []),
  aoVivo: json<string[]>(l.ao_vivo, []),
  semana: json<DiaEstrategia[]>(l.semana, []),
  criadoEm: l.criado_em,
})

type LinhaCar = { id: number; template: string; cliente: string; tema: string; handle: string; slides: string; exportado_em: string | null; pasta: string | null; criado_em: string }
const paraCarrossel = (l: LinhaCar): Carrossel => ({
  id: l.id,
  template: l.template,
  cliente: l.cliente,
  tema: l.tema,
  handle: l.handle,
  slides: json<Slide[]>(l.slides, []),
  exportadoEm: l.exportado_em,
  pasta: l.pasta,
  criadoEm: l.criado_em,
})

export class ConteudoRepo {
  constructor(private readonly db: Database.Database) {}

  /** Semente idempotente: hooks pelo texto (índice único), estruturas pelo nome. */
  semear(): void {
    const insH = this.db.prepare('INSERT OR IGNORE INTO hook (texto, tipo, papel, nicho, perfil, fonte) VALUES (?, ?, ?, ?, ?, ?)')
    const insE = this.db.prepare('INSERT OR IGNORE INTO estrutura_anuncio (nome, resumo, formato, passos, fonte) VALUES (?, ?, ?, ?, ?)')
    this.db.transaction(() => {
      for (const h of HOOKS_SEMENTE) insH.run(h.texto, h.tipo, h.papel ?? '', h.nicho ?? '', h.perfil ?? '', h.fonte ?? '')
      for (const e of ESTRUTURAS_SEMENTE) insE.run(e.nome, e.resumo, e.formato, JSON.stringify(e.passos), e.fonte)
    })()
  }

  // ── hooks ──
  listarHooks(): Hook[] {
    return (this.db.prepare('SELECT * FROM hook ORDER BY funcionou DESC, id DESC').all() as LinhaHook[]).map(paraHook)
  }
  obterHook(id: number): Hook | null {
    const l = this.db.prepare('SELECT * FROM hook WHERE id = ?').get(id) as LinhaHook | undefined
    return l ? paraHook(l) : null
  }
  guardarHook(h: HookEntrada): Hook {
    if (h.id) {
      this.db
        .prepare('UPDATE hook SET texto = ?, tipo = ?, papel = ?, nicho = ?, perfil = ?, fonte = ?, funcionou = ?, nota = ? WHERE id = ?')
        .run(h.texto, h.tipo, h.papel ?? '', h.nicho ?? '', h.perfil ?? '', h.fonte ?? '', h.funcionou ? 1 : 0, h.nota ?? '', h.id)
      const r = this.obterHook(h.id)
      if (!r) throw new Error('Hook não encontrado.')
      return r
    }
    const existe = this.db.prepare('SELECT id FROM hook WHERE texto = ?').get(h.texto) as { id: number } | undefined
    if (existe) return this.obterHook(existe.id)!
    const r = this.db
      .prepare('INSERT INTO hook (texto, tipo, papel, nicho, perfil, fonte, funcionou, nota) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(h.texto, h.tipo, h.papel ?? '', h.nicho ?? '', h.perfil ?? '', h.fonte ?? '', h.funcionou ? 1 : 0, h.nota ?? '')
    return this.obterHook(Number(r.lastInsertRowid))!
  }
  marcarHook(id: number, funcionou: boolean, nota: string): Hook {
    this.db.prepare('UPDATE hook SET funcionou = ?, nota = ? WHERE id = ?').run(funcionou ? 1 : 0, nota.slice(0, 300), id)
    const r = this.obterHook(id)
    if (!r) throw new Error('Hook não encontrado.')
    return r
  }
  apagarHook(id: number): boolean {
    return this.db.prepare('DELETE FROM hook WHERE id = ?').run(id).changes > 0
  }
  /** Hooks marcados como "funcionou" primeiro: entram no prompt como exemplos preferidos. */
  exemplosHooks(perfil: string, n = 8): string[] {
    const ls = this.db
      .prepare("SELECT texto FROM hook WHERE funcionou = 1 AND (perfil = ? OR perfil = '') ORDER BY (perfil = ?) DESC, id DESC LIMIT ?")
      .all(perfil, perfil, n) as Array<{ texto: string }>
    return ls.map((l) => l.texto)
  }

  // ── estruturas ──
  listarEstruturas(): EstruturaAnuncio[] {
    const ls = this.db.prepare('SELECT * FROM estrutura_anuncio ORDER BY id').all() as Array<{ id: number; nome: string; resumo: string; formato: string; passos: string; fonte: string }>
    return ls.map((l) => ({ id: l.id, nome: l.nome, resumo: l.resumo, formato: l.formato, fonte: l.fonte, passos: json<PassoEstrutura[]>(l.passos, []) }))
  }

  // ── estratégias ──
  listarEstrategias(): Estrategia[] {
    return (this.db.prepare('SELECT * FROM estrategia ORDER BY id DESC').all() as LinhaEstr[]).map(paraEstrategia)
  }
  obterEstrategia(id: number): Estrategia | null {
    const l = this.db.prepare('SELECT * FROM estrategia WHERE id = ?').get(id) as LinhaEstr | undefined
    return l ? paraEstrategia(l) : null
  }
  guardarEstrategia(e: Omit<Estrategia, 'id' | 'criadoEm'>): Estrategia {
    const r = this.db
      .prepare('INSERT INTO estrategia (modelo, cliente, mantra, interesses, ao_vivo, semana) VALUES (?, ?, ?, ?, ?, ?)')
      .run(e.modelo, e.cliente, e.mantra, JSON.stringify(e.interesses), JSON.stringify(e.aoVivo), JSON.stringify(e.semana))
    return this.obterEstrategia(Number(r.lastInsertRowid))!
  }
  apagarEstrategia(id: number): boolean {
    return this.db.prepare('DELETE FROM estrategia WHERE id = ?').run(id).changes > 0
  }

  // ── carrosséis ──
  listarCarrosseis(): Carrossel[] {
    return (this.db.prepare('SELECT * FROM carrossel ORDER BY id DESC').all() as LinhaCar[]).map(paraCarrossel)
  }
  obterCarrossel(id: number): Carrossel | null {
    const l = this.db.prepare('SELECT * FROM carrossel WHERE id = ?').get(id) as LinhaCar | undefined
    return l ? paraCarrossel(l) : null
  }
  criarCarrossel(c: { template: string; cliente: string; tema: string; handle: string; slides: Slide[] }): Carrossel {
    const r = this.db
      .prepare('INSERT INTO carrossel (template, cliente, tema, handle, slides) VALUES (?, ?, ?, ?, ?)')
      .run(c.template, c.cliente, c.tema, c.handle, JSON.stringify(c.slides))
    return this.obterCarrossel(Number(r.lastInsertRowid))!
  }
  guardarSlides(id: number, slides: Slide[], handle: string): Carrossel {
    this.db.prepare('UPDATE carrossel SET slides = ?, handle = ? WHERE id = ?').run(JSON.stringify(slides), handle, id)
    const r = this.obterCarrossel(id)
    if (!r) throw new Error('Carrossel não encontrado.')
    return r
  }
  marcarExportado(id: number, pasta: string): void {
    this.db.prepare("UPDATE carrossel SET exportado_em = datetime('now'), pasta = ? WHERE id = ?").run(pasta, id)
  }
  apagarCarrossel(id: number): boolean {
    return this.db.prepare('DELETE FROM carrossel WHERE id = ?').run(id).changes > 0
  }
}
