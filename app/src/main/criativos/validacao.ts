import type Database from 'better-sqlite3'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { AutorCriativo, Criativo, Dimensao, EstadoCriativo, EstadoValidacao, FiltroFila, LinhaPlacar, OrigemValidacao, Validacao, Veredicto } from '../../shared/tipos'
import { calcularEstado, CODIGOS_DIMENSAO, DIMENSOES, ehDimensao } from '../../shared/validacao'

export { DIMENSOES, calcularEstado, CODIGOS_DIMENSAO }

type Linha = Record<string, unknown>
export interface EntradaVeredicto {
  criativoId: number
  dimensao: Dimensao
  veredicto: Veredicto
  motivo?: string | null | undefined
  texto?: string | null | undefined
  origem: OrigemValidacao
}

const validacaoDe = (l: Linha): Validacao => ({
  id: l.id as number,
  criativoId: l.criativo_id as number,
  dimensao: l.dimensao as Dimensao,
  veredicto: l.veredicto as Veredicto,
  motivo: (l.motivo as string | null) ?? null,
  texto: (l.texto as string | null) ?? null,
  origem: l.origem as OrigemValidacao,
  em: l.em as string,
})

/** Ultimo veredicto de cada dimensao (id mais alto) -> estado. */
export function estadoValidacao(db: Database.Database, criativoId: number): EstadoValidacao {
  const ls = db
    .prepare('SELECT dimensao, veredicto FROM validacao WHERE id IN (SELECT MAX(id) FROM validacao WHERE criativo_id = ? GROUP BY dimensao)')
    .all(criativoId) as Linha[]
  const ultimos: Partial<Record<Dimensao, Veredicto>> = {}
  for (const l of ls) ultimos[l.dimensao as Dimensao] = l.veredicto as Veredicto
  return calcularEstado(ultimos)
}

/** Aprovado -> ready (so a partir de draft); qualquer outro estado -> se estava ready, volta a draft. live/paused nunca se tocam. */
function sincronizarEstado(db: Database.Database, criativoId: number, ev: EstadoValidacao): void {
  const atual = (db.prepare('SELECT estado FROM criativos WHERE id = ?').get(criativoId) as { estado: EstadoCriativo } | undefined)?.estado
  const alvo: EstadoCriativo | null = ev === 'aprovado' ? (atual === 'draft' ? 'ready' : null) : atual === 'ready' ? 'draft' : null
  if (alvo) db.prepare("UPDATE criativos SET estado = ?, updated_at = datetime('now') WHERE id = ?").run(alvo, criativoId)
}

/** Acrescenta um veredicto (append-only). 'nao' sem motivo e recusado. */
export function registarVeredicto(db: Database.Database, e: EntradaVeredicto): { validacao: Validacao; estado: EstadoValidacao } {
  if (!ehDimensao(e.dimensao)) throw new Error(`unknown dimension ${String(e.dimensao)}`)
  if (e.veredicto !== 'ok' && e.veredicto !== 'nao') throw new Error('verdict must be ok or nao')
  if (e.origem !== 'app' && e.origem !== 'telegram') throw new Error('origin must be app or telegram')
  const motivo = (e.motivo ?? '').trim()
  if (e.veredicto === 'nao' && !motivo) throw new Error('a rejection needs a reason (motivo)')
  if (!db.prepare('SELECT 1 FROM criativos WHERE id = ?').get(e.criativoId)) throw new Error('creative not found')
  const texto = (e.texto ?? '').trim()
  return db.transaction(() => {
    const info = db
      .prepare('INSERT INTO validacao (criativo_id, dimensao, veredicto, motivo, texto, origem) VALUES (?, ?, ?, ?, ?, ?)')
      .run(e.criativoId, e.dimensao, e.veredicto, motivo || null, texto || null, e.origem)
    const estado = estadoValidacao(db, e.criativoId)
    sincronizarEstado(db, e.criativoId, estado)
    const l = db.prepare('SELECT * FROM validacao WHERE id = ?').get(Number(info.lastInsertRowid)) as Linha
    return { validacao: validacaoDe(l), estado }
  })()
}

export function historicoValidacao(db: Database.Database, criativoId: number): Validacao[] {
  return (db.prepare('SELECT * FROM validacao WHERE criativo_id = ? ORDER BY id').all(criativoId) as Linha[]).map(validacaoDe)
}

/** Gate do Export: so um criativo Aprovado se exporta (VALIDACAO.md §1). */
export function podeExportar(db: Database.Database, criativoId: number): { ok: true } | { ok: false; erro: string } {
  const e = estadoValidacao(db, criativoId)
  return e === 'aprovado' ? { ok: true } : { ok: false, erro: `export refused: creative is "${e}"; only an approved (validated) creative can be exported` }
}

/** Estado calculado de todos os criativos de um espaco. */
export function estadosValidacao(db: Database.Database, espacoId: number): Record<number, EstadoValidacao> {
  const ids = db.prepare('SELECT id FROM criativos WHERE espaco_id = ?').all(espacoId) as Array<{ id: number }>
  const ultimos = new Map<number, Partial<Record<Dimensao, Veredicto>>>()
  const ls = db
    .prepare(
      `SELECT v.criativo_id, v.dimensao, v.veredicto FROM validacao v JOIN criativos c ON c.id = v.criativo_id
       WHERE c.espaco_id = ? AND v.id IN (SELECT MAX(id) FROM validacao GROUP BY criativo_id, dimensao)`,
    )
    .all(espacoId) as Linha[]
  for (const l of ls) {
    const m = ultimos.get(l.criativo_id as number) ?? {}
    m[l.dimensao as Dimensao] = l.veredicto as Veredicto
    ultimos.set(l.criativo_id as number, m)
  }
  const out: Record<number, EstadoValidacao> = {}
  for (const { id } of ids) out[id] = calcularEstado(ultimos.get(id) ?? {})
  return out
}

/** Fila Por validar do espaco (filtros opcionais por nicho, template, autor), pela ordem de criacao. */
export function filaValidacao(db: Database.Database, f: FiltroFila, criativoDe: (l: Linha) => Criativo): Criativo[] {
  const where = ['espaco_id = ?']
  const args: Array<string | number> = [f.espacoId]
  if (f.nicho) {
    where.push('nicho = ?')
    args.push(f.nicho)
  }
  if (f.modelo) {
    where.push('modelo = ?')
    args.push(f.modelo)
  }
  if (f.autor) {
    where.push('autor = ?')
    args.push(f.autor)
  }
  const estados = estadosValidacao(db, f.espacoId)
  return (db.prepare(`SELECT * FROM criativos WHERE ${where.join(' AND ')} ORDER BY id`).all(...args) as Linha[])
    .filter((l) => estados[l.id as number] === 'por_validar')
    .map(criativoDe)
}

/** Taxa de aprovacao por dimensao x template x autor, sobre o ultimo veredicto de cada (criativo, dimensao). */
export function placarValidacao(db: Database.Database, espacoId: number): LinhaPlacar[] {
  const ls = db
    .prepare(
      `SELECT v.dimensao, c.modelo, c.autor,
              SUM(v.veredicto = 'ok') AS ok, SUM(v.veredicto = 'nao') AS nao
       FROM validacao v JOIN criativos c ON c.id = v.criativo_id
       WHERE c.espaco_id = ? AND v.id IN (SELECT MAX(id) FROM validacao GROUP BY criativo_id, dimensao)
       GROUP BY v.dimensao, c.modelo, c.autor ORDER BY c.modelo, v.dimensao, c.autor`,
    )
    .all(espacoId) as Linha[]
  return ls.map((l) => {
    const ok = Number(l.ok)
    const nao = Number(l.nao)
    return { dimensao: l.dimensao as Dimensao, modelo: l.modelo as string, autor: l.autor as AutorCriativo, ok, nao, total: ok + nao, taxa: ok / (ok + nao) }
  })
}

// ---------------------------------------------------------------- aprender (VALIDACAO.md §7)
const FICHEIRO_REGRAS: Record<Dimensao, string> = { c: 'copy-dono.md', e: 'copy-dono.md', d: 'design-dono.md', r: 'design-dono.md', i: 'ideias-dono.md', x: 'ideias-dono.md' }
const nomeDim = (d: string): string => DIMENSOES.find((x) => x.codigo === d)?.nome ?? d
const norm = (m: string): string => m.trim().toLowerCase().replace(/\s+/g, ' ')

/** Markdown com as 20 rejeicoes mais recentes, os 10 aprovados mais recentes e as regras propostas (motivo repetido >= 2x na mesma dimensao). */
export function gerarAprendizagem(db: Database.Database): string {
  const rej = db
    .prepare(
      `SELECT v.id, v.dimensao, v.motivo, v.texto, v.em, c.codigo, c.modelo, c.nicho, c.autor
       FROM validacao v JOIN criativos c ON c.id = v.criativo_id WHERE v.veredicto = 'nao' ORDER BY v.id DESC`,
    )
    .all() as Linha[]
  const aprovados: Array<{ l: Linha; ult: number }> = []
  for (const l of db.prepare('SELECT id, codigo, modelo, nicho, autor FROM criativos ORDER BY id').all() as Linha[]) {
    const id = l.id as number
    if (estadoValidacao(db, id) !== 'aprovado') continue
    aprovados.push({ l, ult: (db.prepare('SELECT MAX(id) AS m FROM validacao WHERE criativo_id = ?').get(id) as { m: number }).m })
  }
  aprovados.sort((a, b) => b.ult - a.ult)

  const linhas: string[] = ['# Validações do dono (gerado da BD, não editar à mão)', '', '## Rejeições mais recentes (até 20)', '']
  if (rej.length === 0) linhas.push('_Nenhuma ainda._')
  for (const r of rej.slice(0, 20)) {
    const extra = r.texto ? ` (${String(r.texto)})` : ''
    linhas.push(`- **${nomeDim(String(r.dimensao))}** · ${String(r.codigo)} (${String(r.modelo)}, ${String(r.autor)}): ${String(r.motivo)}${extra}`)
  }
  linhas.push('', '## Aprovados mais recentes (até 10)', '')
  if (aprovados.length === 0) linhas.push('_Nenhum ainda._')
  for (const { l } of aprovados.slice(0, 10)) linhas.push(`- ${String(l.codigo)} (${String(l.modelo)}, ${String(l.nicho)}, ${String(l.autor)})`)

  const contagem = new Map<string, { dim: Dimensao; motivo: string; n: number; codigos: Set<string> }>()
  for (const r of rej) {
    const motivo = norm(String(r.motivo))
    const chave = `${String(r.dimensao)}|${motivo}`
    const c = contagem.get(chave) ?? { dim: r.dimensao as Dimensao, motivo, n: 0, codigos: new Set<string>() }
    c.n++
    c.codigos.add(String(r.codigo))
    contagem.set(chave, c)
  }
  const regras = [...contagem.values()].filter((c) => c.n >= 2).sort((a, b) => b.n - a.n)
  linhas.push('', '## Regras propostas (o mesmo motivo 2× ou mais na mesma dimensão)', '')
  if (regras.length === 0) linhas.push('_Nenhuma ainda._')
  for (const r of regras) linhas.push(`- **${nomeDim(r.dim)}**: evitar "${r.motivo}" (${r.n}×: ${[...r.codigos].join(', ')}). Passar para \`${FICHEIRO_REGRAS[r.dim]}\` depois de o dono confirmar.`)
  linhas.push('')
  return linhas.join('\n')
}

export function escreverAprendizagem(db: Database.Database, ficheiro: string): string {
  const md = gerarAprendizagem(db)
  mkdirSync(dirname(ficheiro), { recursive: true })
  writeFileSync(ficheiro, md, 'utf8')
  return md
}
