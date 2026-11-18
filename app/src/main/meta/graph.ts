// Cliente Graph so de LEITURA (GET). A chave segue no cabecalho Authorization, nunca no URL: nao fica em logs de rede nem no registo.
export const GRAPH_VERSAO = 'v26.0' // changelog da Meta: 26.0 lancada em 2026-07-29 (verificado a 2026-11-17)
export const GRAPH_RAIZ = 'https://graph.facebook.com'

export interface RespostaHttp {
  status: number
  json(): Promise<unknown>
}
export type Fetcher = (url: string, init: { headers: Record<string, string> }) => Promise<RespostaHttp>

export interface EntradaRegistoMeta {
  quem: string
  espacoId: number | null
  metodo: 'GET'
  caminho: string
  status: number
  ok: boolean
  nota: string | null
}

export interface RespostaGraph {
  ok: boolean
  status: number
  dados: unknown
  erro?: string
}

/** Tira qualquer rasto da chave de um texto antes de ele sair (erro, registo). */
export const limpar = (s: string, token: string): string => (token ? s.split(token).join('***') : s)

function semSegredo(url: string, token: string): string {
  try {
    const u = new URL(url)
    u.searchParams.delete('access_token')
    return limpar(u.pathname + (u.search || ''), token)
  } catch {
    return '(url invalido)'
  }
}

export class ClienteGraph {
  constructor(
    private readonly fetcher: Fetcher,
    private readonly registar: (e: EntradaRegistoMeta) => void,
    private readonly versao: string = GRAPH_VERSAO,
  ) {}

  /** GET. `caminho` comeca por "/" (ex. "/me"). Cada chamada fica no registo (quem, quando, o que). */
  async get(token: string, caminho: string, params: Record<string, string>, ctx: { quem: string; espacoId: number | null }): Promise<RespostaGraph> {
    const u = new URL(`${GRAPH_RAIZ}/${this.versao}${caminho}`)
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
    return this.pedir(token, u.toString(), ctx)
  }

  /** Segue um `paging.next`, mas so se for o MESMO host e o MESMO caminho base (nunca sai da conta do espaco). */
  async seguir(token: string, urlSeguinte: string, prefixoPermitido: string, ctx: { quem: string; espacoId: number | null }): Promise<RespostaGraph> {
    let u: URL
    try {
      u = new URL(urlSeguinte)
    } catch {
      return { ok: false, status: 0, dados: null, erro: 'invalid paging url' }
    }
    if (u.origin !== GRAPH_RAIZ || !u.pathname.startsWith(`/${this.versao}${prefixoPermitido}`)) return { ok: false, status: 0, dados: null, erro: 'paging url outside the connected account' }
    return this.pedir(token, u.toString(), ctx)
  }

  private async pedir(token: string, url: string, ctx: { quem: string; espacoId: number | null }): Promise<RespostaGraph> {
    const caminho = semSegredo(url, token)
    let status = 0
    try {
      const r = await this.fetcher(url, { headers: { Authorization: `Bearer ${token}` } })
      status = r.status
      const dados = await r.json()
      const e = (dados as { error?: { message?: string; code?: number } } | null)?.error
      const ok = status >= 200 && status < 300 && !e
      const erro = ok ? undefined : limpar(e?.message ?? `HTTP ${status}`, token).slice(0, 300)
      this.registar({ quem: ctx.quem, espacoId: ctx.espacoId, metodo: 'GET', caminho, status, ok, nota: erro ?? null })
      return { ok, status, dados, erro }
    } catch (x) {
      const erro = limpar(x instanceof Error ? x.message : String(x), token).slice(0, 300)
      this.registar({ quem: ctx.quem, espacoId: ctx.espacoId, metodo: 'GET', caminho, status, ok: false, nota: erro })
      return { ok: false, status, dados: null, erro }
    }
  }
}

/** Fetcher real: so a sai do processo principal, com prazo de 20 s. */
export const fetcherReal: Fetcher = async (url, init) => {
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), 20000)
  try {
    const r = await fetch(url, { headers: init.headers, signal: ac.signal })
    return { status: r.status, json: () => r.json() as Promise<unknown> }
  } finally {
    clearTimeout(t)
  }
}
