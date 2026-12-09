// Cliente mínimo da API oficial do Notion (token de integração interna). Respeita o limite de ~3 pedidos/s:
// os pedidos vão em fila, 350 ms entre cada um, e um 429 espera o Retry-After antes de tentar de novo.
import type { Fetcher } from '../publicar/oauth'

export const VERSAO_NOTION = '2022-06-28'
const BASE = 'https://api.notion.com/v1'
const INTERVALO_MS = 350

type Obj = Record<string, unknown>

export class ErroNotion extends Error {
  constructor(
    readonly estado: number,
    readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem)
  }
}

/** Mensagens que o Gui percebe, em vez do texto em inglês da API. */
export function explicar(e: unknown): string {
  if (!(e instanceof ErroNotion)) return e instanceof Error ? e.message : String(e)
  if (e.estado === 401) return 'O token do Notion não é válido. Cria outro na integração e volta a ligar.'
  if (e.estado === 404 || e.codigo === 'object_not_found') return 'A integração não vê esta página. No Notion: ⋯ → Connections → adiciona a integração.'
  if (e.estado === 403) return 'A integração não tem permissão para isto. Dá-lhe acesso de leitura e escrita nas definições da integração.'
  if (e.estado === 429) return 'O Notion pediu para abrandar. Tenta de novo daqui a pouco.'
  if (e.estado >= 500) return 'O Notion está com problemas agora. Tenta de novo daqui a pouco.'
  return `Notion: ${e.message}`
}

export interface ClienteNotion {
  pedir(metodo: 'GET' | 'POST' | 'PATCH', caminho: string, corpo?: Obj): Promise<Obj>
  /** Percorre todas as páginas de um resultado paginado (start_cursor / has_more). */
  todos(metodo: 'GET' | 'POST', caminho: string, corpo?: Obj): Promise<unknown[]>
}

export function criarCliente(token: string, fetcher: Fetcher, esperar: (ms: number) => Promise<void>, agora: () => number = Date.now): ClienteNotion {
  let fila: Promise<unknown> = Promise.resolve()
  let ultimo = 0

  const uma = async (metodo: string, caminho: string, corpo?: Obj): Promise<Obj> => {
    for (let tentativa = 0; ; tentativa++) {
      const falta = ultimo + INTERVALO_MS - agora()
      if (falta > 0) await esperar(falta)
      ultimo = agora()
      const r = await fetcher(`${BASE}${caminho}`, {
        method: metodo,
        headers: { Authorization: `Bearer ${token}`, 'Notion-Version': VERSAO_NOTION, 'Content-Type': 'application/json' },
        body: corpo ? JSON.stringify(corpo) : undefined,
      })
      const j = (await r.json().catch(() => ({}))) as Obj
      if (r.ok) return j
      if ((r.status === 429 || r.status >= 500) && tentativa < 3) {
        const s = Number(r.headers.get('retry-after'))
        await esperar(Number.isFinite(s) && s > 0 ? Math.min(s, 30) * 1000 : 1000 * 2 ** tentativa)
        continue
      }
      throw new ErroNotion(r.status, typeof j['code'] === 'string' ? j['code'] : '', typeof j['message'] === 'string' ? j['message'] : `erro ${r.status}`)
    }
  }

  const pedir: ClienteNotion['pedir'] = (metodo, caminho, corpo) => {
    const p = fila.then(() => uma(metodo, caminho, corpo))
    fila = p.catch(() => undefined)
    return p
  }

  const todos: ClienteNotion['todos'] = async (metodo, caminho, corpo) => {
    const out: unknown[] = []
    let cursor: string | undefined
    for (let i = 0; i < 50; i++) {
      const j =
        metodo === 'GET'
          ? await pedir('GET', `${caminho}${caminho.includes('?') ? '&' : '?'}page_size=100${cursor ? `&start_cursor=${encodeURIComponent(cursor)}` : ''}`)
          : await pedir('POST', caminho, { ...corpo, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) })
      out.push(...(Array.isArray(j['results']) ? j['results'] : []))
      if (!j['has_more'] || typeof j['next_cursor'] !== 'string') break
      cursor = j['next_cursor']
    }
    return out
  }

  return { pedir, todos }
}

const CONTENTORES = new Set(['column_list', 'column', 'toggle', 'synced_block', 'callout', 'tab'])

/** Ids das bases de dados dentro da página (também dentro de colunas e toggles), pela ordem em que aparecem. */
export async function basesDaPagina(c: ClienteNotion, paginaId: string, nivel = 0): Promise<string[]> {
  const blocos = await c.todos('GET', `/blocks/${paginaId}/children`)
  const ids: string[] = []
  for (const b of blocos) {
    const x = b as Obj
    if (x['type'] === 'child_database' && typeof x['id'] === 'string') ids.push(x['id'])
    else if (x['has_children'] && nivel < 3 && CONTENTORES.has(String(x['type']))) ids.push(...(await basesDaPagina(c, String(x['id']), nivel + 1)))
  }
  return ids
}
