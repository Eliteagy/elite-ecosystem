import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type Database from 'better-sqlite3'
import type { Vigia } from '../../shared/pesquisa'

/**
 * Vigiar sites de concorrentes: de X em X dias lê a página com o Obscura (sem Claude), compara o texto
 * com a última leitura e, se mudou, guarda as diferenças. Barato: só há Claude quando há mudança.
 */

type Linha = { id: number; url: string; nome: string; intervalo_dias: number; ativo: number; ultimo_em: string | null; ultimo_hash: string | null; ultima_mudanca_em: string | null; erro: string | null }
const paraVigia = (l: Linha): Vigia => ({ id: l.id, url: l.url, nome: l.nome, intervaloDias: l.intervalo_dias, ativo: l.ativo === 1, ultimoEm: l.ultimo_em, ultimaMudancaEm: l.ultima_mudanca_em, erro: l.erro })

export class RepoVigia {
  constructor(private readonly db: Database.Database) {}
  listar(): Vigia[] {
    return (this.db.prepare('SELECT * FROM vigia ORDER BY id').all() as Linha[]).map(paraVigia)
  }
  linha(id: number): Linha | null {
    return (this.db.prepare('SELECT * FROM vigia WHERE id = ?').get(id) as Linha | undefined) ?? null
  }
  adicionar(url: string, nome: string, dias: number): void {
    this.db.prepare('INSERT INTO vigia (url, nome, intervalo_dias) VALUES (?, ?, ?) ON CONFLICT(url) DO UPDATE SET intervalo_dias = excluded.intervalo_dias, ativo = 1').run(url, nome, dias)
  }
  remover(id: number): void {
    this.db.prepare('DELETE FROM vigia WHERE id = ?').run(id)
  }
  /** Os que já passaram o intervalo (ou nunca foram lidos). */
  devidos(): Linha[] {
    return this.db.prepare("SELECT * FROM vigia WHERE ativo = 1 AND (ultimo_em IS NULL OR julianday('now') - julianday(ultimo_em) >= intervalo_dias)").all() as Linha[]
  }
  registar(id: number, hash: string | null, mudou: boolean, erro: string | null): void {
    this.db
      .prepare(`UPDATE vigia SET ultimo_em = datetime('now'), erro = ?${hash ? ', ultimo_hash = ?' : ''}${mudou ? ", ultima_mudanca_em = datetime('now')" : ''} WHERE id = ?`)
      .run(...(hash ? [erro, hash, id] : [erro, id]))
  }
}

/** Texto comparável: sem espaços a mais, sem números que mudam sempre (contadores, datas, horas). */
export function normalizar(md: string): string {
  return md
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l && !/^\d{1,2}:\d{2}(:\d{2})?$/.test(l))
    .join('\n')
}
export const hashDe = (t: string): string => createHash('sha256').update(t).digest('hex')

/** Diferença por linhas (o que saiu e o que entrou), limitada para caber num prompt. */
export function diferencas(antes: string, depois: string, max = 120): { saiu: string[]; entrou: string[] } {
  const a = new Set(antes.split('\n'))
  const b = new Set(depois.split('\n'))
  return { saiu: [...a].filter((l) => !b.has(l)).slice(0, max), entrou: [...b].filter((l) => !a.has(l)).slice(0, max) }
}

export function lerPagina(obscura: string, url: string, timeoutMs = 90_000): Promise<string> {
  return new Promise((ok, falha) => {
    let saida = ''
    let erro = ''
    const f = spawn(obscura, ['fetch', url, '--dump', 'markdown'], { shell: false, windowsHide: true })
    const t = setTimeout(() => f.kill(), timeoutMs)
    f.stdout.on('data', (d: Buffer) => (saida += d.toString('utf8')))
    f.stderr.on('data', (d: Buffer) => (erro += d.toString('utf8')))
    f.on('error', (e) => (clearTimeout(t), falha(e)))
    f.on('close', (c) => {
      clearTimeout(t)
      // O Obscura escreve "Fetching…"/"Page loaded…" antes do conteúdo; fica só o conteúdo.
      const corpo = saida.replace(/^(Fetching|Page loaded)[^\n]*\n/gm, '').trim()
      if (corpo.length > 50) ok(corpo)
      else falha(new Error(c === 0 ? 'A página veio vazia.' : erro.slice(-200) || `obscura saiu com ${String(c)}`))
    })
  })
}

/** Instantâneo guardado em disco (o texto completo não vai para a base de dados). */
export const pastaInstantaneos = (dados: string): string => join(dados, 'vigia')
export function lerInstantaneo(dir: string, id: number): string | null {
  const f = join(dir, `${id}.md`)
  return existsSync(f) ? readFileSync(f, 'utf8') : null
}
export function gravarInstantaneo(dir: string, id: number, texto: string): void {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${id}.md`), texto, 'utf8')
}
