// Cliente do agendador na nuvem (Cloudflare Worker em adscaleai/app/agendador). Instagram e LinkedIn não agendam
// do lado da rede: com o agendador ligado, o vídeo e as tarefas vão para o Worker e saem à hora com o PC desligado.
import { readFile } from 'node:fs/promises'
import type { Rede } from '../../shared/publicar'
import type { Fetcher } from './oauth'

export const REDES_NUVEM: readonly Rede[] = ['instagram', 'linkedin']
export const MAX_VIDEO_NUVEM = 95 * 1024 * 1024

export interface ConfigNuvem {
  url: string
  segredo: string
  /** Prefixo aleatório desta instalação: torna os ids das tarefas únicos no Worker. */
  prefixo: string
}

export function lerConfigNuvem(t: string | null): ConfigNuvem | null {
  if (!t) return null
  try {
    const c = JSON.parse(t) as Partial<ConfigNuvem>
    if (typeof c.url !== 'string' || !/^https:\/\/[^\s/]+/.test(c.url) || typeof c.segredo !== 'string' || c.segredo.length < 20 || typeof c.prefixo !== 'string' || !/^[a-z0-9]{6,20}$/.test(c.prefixo)) return null
    return { url: c.url.replace(/\/$/, ''), segredo: c.segredo, prefixo: c.prefixo }
  } catch {
    return null
  }
}

export const idVideo = (c: ConfigNuvem, pubId: number): string => `${c.prefixo}-v${pubId}`
export const idTarefa = (c: ConfigNuvem, pubId: number, rede: Rede): string => `${c.prefixo}-p${pubId}-${rede}`

export interface EstadoNuvem {
  id: string
  estado: 'agendado' | 'a_publicar' | 'publicado' | 'erro' | 'cancelado'
  link: string | null
  erro: string | null
}

export function clienteNuvem(c: ConfigNuvem, f: Fetcher) {
  const h = { Authorization: `Bearer ${c.segredo}` }
  const pedir = async (caminho: string, init: RequestInit = {}): Promise<Record<string, unknown>> => {
    const r = await f(`${c.url}${caminho}`, { ...init, headers: { ...h, ...(init.headers as Record<string, string> | undefined) } })
    const t = await r.text().catch(() => '')
    let d: Record<string, unknown> = {}
    try {
      d = JSON.parse(t) as Record<string, unknown>
    } catch {
      d = { erro: t.slice(0, 200) }
    }
    if (!r.ok) throw new Error(`Agendador na nuvem: ${typeof d['erro'] === 'string' ? d['erro'] : `HTTP ${r.status}`}`)
    return d
  }
  return {
    saude: async (): Promise<boolean> => (await pedir('/saude'))['ok'] === true,
    enviarVideo: async (id: string, caminho: string): Promise<void> => {
      const b = await readFile(caminho)
      if (b.length > MAX_VIDEO_NUVEM) throw new Error('Vídeo maior que 95 MB: fica na fila do PC.')
      await pedir(`/video/${id}`, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: new Uint8Array(b) })
    },
    criar: async (videoId: string, quando: string, tarefas: Array<{ id: string; rede: Rede; texto: { titulo: string; texto: string }; opcoes: unknown; conta: { token: string; alvo: string } }>): Promise<void> => {
      await pedir('/tarefas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ videoId, quando, tarefas }) })
    },
    estados: async (ids: string[]): Promise<EstadoNuvem[]> => {
      if (!ids.length) return []
      return ((await pedir(`/tarefas?ids=${ids.map(encodeURIComponent).join(',')}`))['tarefas'] as EstadoNuvem[]) ?? []
    },
    cancelar: async (id: string): Promise<void> => {
      await pedir(`/tarefas/${id}`, { method: 'DELETE' })
    },
  }
}
