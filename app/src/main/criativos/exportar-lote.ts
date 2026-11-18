import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Criativo, FiltroCriativo, FormatoCriativo, ItemLote, ResultadoLote } from '../../shared/tipos'

export interface DepsLote {
  repo: {
    obterCriativo(id: number): Criativo | null
    podeExportar(id: number): { ok: true } | { ok: false; erro: string }
  }
  filtrar(c: Criativo): FiltroCriativo
  render(c: Criativo): Promise<{ png: Buffer; problemas: string[] }>
  dados: string
  seguro(t: string): string
  agora?: () => Date
}

const FORMATOS: FormatoCriativo[] = ['feed', 'story']

/**
 * Export em lote: <dados>/exportacoes/<carimbo>/{feed,story}/<codigo>.png (o codigo e o nome do anuncio na Meta).
 * A mesma porta do export simples: so Aprovado (validado no processo principal) e sem bloqueios do filtro PT-PT.
 * Quem falha a porta fica de fora e vem nomeado no resultado; nunca e exportado em silencio.
 */
export const criarHandlerLote = (d: DepsLote) => async (ids: unknown): Promise<ResultadoLote> => {
  const lista = Array.isArray(ids) ? ids.filter((x): x is number => typeof x === 'number').slice(0, 200) : []
  const carimbo = (d.agora?.() ?? new Date()).toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const raiz = join(d.dados, 'exportacoes', carimbo)
  const itens: ItemLote[] = []
  let escreveu = false
  for (const id of lista) {
    const c = d.repo.obterCriativo(id)
    if (!c) {
      itens.push({ id, codigo: String(id), ok: false, erro: 'creative not found' })
      continue
    }
    const gate = d.repo.podeExportar(id)
    if (!gate.ok) {
      itens.push({ id, codigo: c.codigo, ok: false, erro: gate.erro })
      continue
    }
    if (d.filtrar(c).bloqueado) {
      itens.push({ id, codigo: c.codigo, ok: false, erro: 'blocked by the PT-PT filter' })
      continue
    }
    try {
      for (const formato of FORMATOS) {
        const { png } = await d.render({ ...c, formato })
        const pasta = join(raiz, formato)
        mkdirSync(pasta, { recursive: true })
        writeFileSync(join(pasta, `${d.seguro(c.codigo)}.png`), png)
        escreveu = true
      }
      itens.push({ id, codigo: c.codigo, ok: true })
    } catch (e) {
      itens.push({ id, codigo: c.codigo, ok: false, erro: e instanceof Error ? e.message : String(e) })
    }
  }
  return { pasta: escreveu ? raiz : null, itens }
}
