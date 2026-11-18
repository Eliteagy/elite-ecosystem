import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Criativo, FiltroCriativo } from '../../shared/tipos'

export interface DepsExportar {
  repo: {
    obterCriativo(id: number): Criativo | null
    podeExportar(id: number): { ok: true } | { ok: false; erro: string }
    ligarPngCriativo(id: number, caminho: string | null): void
  }
  /** Filtro PT-PT do criativo (a marca vem de quem chama). */
  filtrar(c: Criativo): FiltroCriativo
  /** HTML -> PNG (Electron em producao; um falso nos testes). */
  render(c: Criativo): Promise<{ png: Buffer; problemas: string[] }>
  dados: string
  seguro(t: string): string
}

/** Export de um criativo. A validacao (so Aprovado) corre ANTES de qualquer outra coisa, no processo principal. */
export const criarHandlerExportar = (d: DepsExportar) => async (id: unknown): Promise<Record<string, unknown>> => {
  const c = typeof id === 'number' ? d.repo.obterCriativo(id) : null
  if (!c) return { ok: false, erro: 'creative not found' }
  const gate = d.repo.podeExportar(c.id)
  if (!gate.ok) return { ok: false, erro: gate.erro }
  const f = d.filtrar(c)
  if (f.bloqueado) return { ok: false, erro: 'blocked by the PT-PT filter', filtro: f }
  const { png, problemas } = await d.render(c)
  const pasta = join(d.dados, 'criativos', d.seguro(c.nicho))
  mkdirSync(pasta, { recursive: true })
  const caminho = join(pasta, `${d.seguro(c.codigo)}.png`)
  writeFileSync(caminho, png)
  d.repo.ligarPngCriativo(c.id, caminho)
  return { ok: true, caminho, filtro: f, transbordo: problemas }
}
