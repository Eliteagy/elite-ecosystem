// Rotas /ig/* do agendador na nuvem, com a mesma ligação (URL + segredo) do Publicar.
import { lerConfigNuvem } from '../publicar/nuvem'
import type { NumerosRegra, RegraIg } from '../../shared/ig-automacoes'

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>
const TEMPO_MS = 15_000

export function clienteNuvemIg(configTxt: string, f: Fetcher) {
  const c = lerConfigNuvem(configTxt)
  if (!c) throw new Error('A ligação ao agendador está incompleta. Volta a configurá-la em Conta → Ligações.')
  const pedir = async (caminho: string, init: RequestInit = {}): Promise<Record<string, unknown>> => {
    const r = await f(`${c.url}${caminho}`, {
      ...init,
      signal: AbortSignal.timeout(TEMPO_MS),
      headers: { Authorization: `Bearer ${c.segredo}`, 'Content-Type': 'application/json', ...(init.headers as Record<string, string> | undefined) },
    })
    const t = await r.text().catch(() => '')
    let d: Record<string, unknown> = {}
    try {
      d = JSON.parse(t) as Record<string, unknown>
    } catch {
      d = { erro: t.slice(0, 200) }
    }
    if (!r.ok) throw new Error(typeof d['erro'] === 'string' ? d['erro'] : `agendador respondeu HTTP ${r.status}`)
    return d
  }
  return {
    app: async (segredo: string): Promise<void> => void (await pedir('/ig/app', { method: 'PUT', body: JSON.stringify({ segredo }) })),
    /** Devolve o aviso do Worker (ex.: Página não subscrita) ou null. */
    conta: async (x: { id: string; nome: string; token: string; cliente: string }): Promise<string | null> => {
      const d = await pedir('/ig/contas', { method: 'PUT', body: JSON.stringify(x) })
      return typeof d['aviso'] === 'string' ? d['aviso'] : null
    },
    guardarRegra: async (r: RegraIg): Promise<void> => void (await pedir('/ig/regras', { method: 'PUT', body: JSON.stringify(r) })),
    apagarRegra: async (id: string): Promise<void> => void (await pedir(`/ig/regras/${encodeURIComponent(id)}`, { method: 'DELETE' })),
    regras: async (): Promise<Array<{ id: string; numeros: NumerosRegra }>> => {
      const l = ((await pedir('/ig/regras'))['regras'] as Array<{ id: string; numeros: Partial<NumerosRegra> }>) ?? []
      return l.map((r) => ({ id: r.id, numeros: { comentarios: r.numeros.comentarios ?? 0, dms: r.numeros.dms ?? 0, cliques: r.numeros.cliques ?? 0, emails: r.numeros.emails ?? 0, fila: r.numeros.fila ?? 0 } }))
    },
  }
}
