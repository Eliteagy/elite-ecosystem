// "Ligar com Facebook" (Facebook Login for Business, PKCE, SEM segredo da app). Miolo puro e testavel: sem Electron, sem rede real.
// A chave sai da troca do codigo e entra DIRECTO no cofre (ServicoMeta.guardarToken). Nunca volta ao renderer, nunca e registada.
// A janela de login (Electron) vive em login-janela.ts.
import { createHash, randomBytes } from 'node:crypto'
import type { EspacoLogin, ResultadoLogin } from '../../shared/meta'
import { ClienteGraph, GRAPH_RAIZ, GRAPH_VERSAO, limpar, type Fetcher } from './graph'
import type { ServicoMeta } from './servico'

// Cada utilizador regista a sua app Meta (Facebook Login for Business) e define ADS_META_APP_ID / ADS_META_CONFIG_ID. Nada vem no repositorio.
export const APP_ID = process.env.ADS_META_APP_ID ?? ''
/** Facebook Login for Business: a configuracao "AdscaleAI leitura" substitui `scope=`. */
export const CONFIG_ID = process.env.ADS_META_CONFIG_ID ?? ''
export const REDIRECT_URI = 'https://www.facebook.com/connect/login_success.html'
/** Loopback (RFC 8252): o login abre no browser do sistema e a Meta devolve o codigo a este endereco local. */
export const PORTAS_LOOPBACK = [53682, 53683, 53684, 53685]
export const redirectLoopback = (porta: number): string => `http://localhost:${porta}/fb`
/** So para mostrar/testar: o que a configuracao pede. Nunca vai ao URL (a Meta usa o config_id). Sem ads_management. */
export const PERMISSOES_ESPERADAS = ['ads_read', 'business_management', 'leads_retrieval', 'pages_show_list', 'pages_read_engagement']
export const DIALOGO = `https://www.facebook.com/${GRAPH_VERSAO}/dialog/oauth`
const MAX_PAGINAS_CONTAS = 5

const b64url = (b: Buffer): string => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** RFC 7636 s4.2: BASE64URL(SHA256(verifier)). */
export const desafioS256 = (verifier: string): string => b64url(createHash('sha256').update(verifier, 'ascii').digest())

export interface Pkce { verifier: string; challenge: string; state: string }
export function gerarPkce(rand: (n: number) => Buffer = randomBytes): Pkce {
  const verifier = b64url(rand(48)) // 64 chars, dentro de 43..128
  return { verifier, challenge: desafioS256(verifier), state: b64url(rand(24)) }
}

export function urlAutorizacao(p: { state: string; challenge: string }, redirectUri: string = REDIRECT_URI): string {
  const u = new URL(DIALOGO)
  u.searchParams.set('client_id', APP_ID)
  u.searchParams.set('redirect_uri', redirectUri)
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('config_id', CONFIG_ID)
  u.searchParams.set('state', p.state)
  u.searchParams.set('code_challenge', p.challenge)
  u.searchParams.set('code_challenge_method', 'S256')
  return u.toString()
}

/** A janela de login so pode ir a dominios da Meta. */
export function hostPermitido(url: string): boolean {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:') return false
    return ['facebook.com', 'fb.com', 'meta.com'].some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`))
  } catch {
    return false
  }
}

export type LeituraRedirect = { ok: true; code: string } | { ok: false; erro: string }

/** null = este URL nao e o nosso redirect (ignorar). Senao: codigo valido, ou erro claro. O `state` tem de bater SEMPRE. */
export function lerRedirect(url: string, stateEsperado: string, redirectUri: string = REDIRECT_URI): LeituraRedirect | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.origin + u.pathname !== redirectUri) return null
  const q = u.searchParams
  if (q.get('state') !== stateEsperado) return { ok: false, erro: 'login rejected: the state did not match (possible forged redirect)' }
  const err = q.get('error')
  if (err) {
    if (err === 'access_denied') return { ok: false, erro: 'Facebook login was cancelled or denied: nothing was connected' }
    return { ok: false, erro: `Facebook login failed: ${q.get('error_description') ?? err}`.slice(0, 200) }
  }
  const code = q.get('code')
  if (!code) return { ok: false, erro: 'Facebook login returned no code' }
  return { ok: true, code }
}

/** Troca o codigo pela chave. SEM client_secret e SEM cabecalhos: a prova e o code_verifier (PKCE). */
export async function trocarCodigo(fetcher: Fetcher, code: string, verifier: string, redirectUri: string = REDIRECT_URI): Promise<{ ok: true; token: string; expiraEm: number | null } | { ok: false; erro: string }> {
  const u = new URL(`${GRAPH_RAIZ}/${GRAPH_VERSAO}/oauth/access_token`)
  u.searchParams.set('client_id', APP_ID)
  u.searchParams.set('redirect_uri', redirectUri)
  u.searchParams.set('code_verifier', verifier)
  u.searchParams.set('code', code)
  try {
    const r = await fetcher(u.toString(), { headers: {} })
    const d = (await r.json()) as { access_token?: unknown; expires_in?: unknown; error?: { message?: string } } | null
    const token = typeof d?.access_token === 'string' ? d.access_token : ''
    if (r.status < 200 || r.status >= 300 || !token) return { ok: false, erro: limpar(`token exchange failed: ${d?.error?.message ?? `HTTP ${r.status}`}`, code).slice(0, 300) }
    return { ok: true, token, expiraEm: typeof d?.expires_in === 'number' && d.expires_in > 0 ? d.expires_in : null }
  } catch (x) {
    return { ok: false, erro: limpar(`token exchange failed: ${x instanceof Error ? x.message : String(x)}`, code).slice(0, 300) }
  }
}

const CTX = { quem: 'app:login', espacoId: null }

/** Contas de anuncios do utilizador cujo Business e `businessId` (a primeira, estavel por id). */
async function descobrirConta(graph: ClienteGraph, token: string, businessId: string): Promise<string | null> {
  let r = await graph.get(token, '/me/adaccounts', { fields: 'id,name,business', limit: '200' }, CTX)
  for (let pag = 1; ; pag++) {
    if (!r.ok) return null
    const lista = ((r.dados as { data?: Array<{ id?: string; business?: { id?: string } }> } | null)?.data ?? []).filter((c) => typeof c.id === 'string' && c.business?.id === businessId)
    if (lista.length) return lista.map((c) => c.id as string).sort()[0]!
    const next = (r.dados as { paging?: { next?: string } } | null)?.paging?.next
    if (!next || pag >= MAX_PAGINAS_CONTAS) return null
    r = await graph.seguir(token, next, '/me/adaccounts', CTX)
  }
}

/** Reparte a chave pelos espacos que tem conta (ou business, para descobrir a conta). Quem nao tem nenhum dos dois NUNCA recebe chave. */
export async function distribuir(servico: ServicoMeta, graph: ClienteGraph, token: string): Promise<EspacoLogin[]> {
  const out: EspacoLogin[] = []
  for (const l of servico.ligacoes()) {
    if (!l.contaId && !l.businessId) {
      out.push({ espacoId: l.espacoId, espaco: l.espaco, estado: 'ignorado', contaNome: null })
      continue
    }
    try {
      if (!l.contaId) {
        const conta = await descobrirConta(graph, token, l.businessId!)
        if (!conta) {
          out.push({ espacoId: l.espacoId, espaco: l.espaco, estado: 'sem_conta', contaNome: null, erro: 'no ad account of this business is visible to this Facebook user' })
          continue
        }
        servico.guardarIds(l.espacoId, { businessId: l.businessId, contaId: conta, paginaId: l.paginaId, instagramId: l.instagramId, pixelId: l.pixelId })
      }
      await servico.guardarToken(l.espacoId, token)
      await servico.testar(l.espacoId)
      const n = servico.ligacao(l.espacoId)!
      out.push({ espacoId: l.espacoId, espaco: l.espaco, estado: n.estado, contaNome: n.contaNome, erro: n.erro ?? undefined })
    } catch (x) {
      out.push({ espacoId: l.espacoId, espaco: l.espaco, estado: 'erro', contaNome: null, erro: limpar(x instanceof Error ? x.message : String(x), token).slice(0, 300) })
    }
  }
  return out
}

export type AbrirJanela = (url: string, state: string) => Promise<LeituraRedirect>
/** Loopback: o redirect_uri so se conhece depois de a porta estar a escutar, por isso recebe o construtor do URL. */
export type AbrirLoopback = (construirUrl: (redirectUri: string) => string, state: string) => Promise<LeituraRedirect & { redirectUri: string }>

export interface DepsLogin {
  servico: ServicoMeta
  graph: ClienteGraph
  fetcher: Fetcher
  /** Um dos dois: loopback (botao principal, browser do sistema) ou janela (renovar silencioso). */
  abrirJanela?: AbrirJanela
  abrirLoopback?: AbrirLoopback
  rand?: (n: number) => Buffer
}

/** Fluxo inteiro. O que devolve e seguro para o renderer: sem chave, sem codigo, sem verifier. */
export async function executarLogin(d: DepsLogin): Promise<ResultadoLogin> {
  const pkce = gerarPkce(d.rand)
  let red: LeituraRedirect
  let redirectUri = REDIRECT_URI
  if (d.abrirLoopback) {
    const l = await d.abrirLoopback((ru) => urlAutorizacao(pkce, ru), pkce.state)
    red = l
    redirectUri = l.redirectUri
  } else if (d.abrirJanela) red = await d.abrirJanela(urlAutorizacao(pkce), pkce.state)
  else return { ok: false, erro: 'no login opener configured', espacos: [] }
  if (!red.ok) return { ok: false, erro: red.erro, espacos: [] }
  const t = await trocarCodigo(d.fetcher, red.code, pkce.verifier, redirectUri)
  if (!t.ok) return { ok: false, erro: t.erro, espacos: [] }
  const me = await d.graph.get(t.token, '/me', { fields: 'name' }, CTX)
  const utilizador = me.ok ? (me.dados as { name?: string } | null)?.name : undefined
  const espacos = await distribuir(d.servico, d.graph, t.token)
  const ligados = espacos.filter((e) => e.estado === 'ligada').length
  return { ok: ligados > 0, erro: ligados > 0 ? undefined : (espacos.find((e) => e.erro)?.erro ?? 'no space could be connected'), utilizador, expiraEm: t.expiraEm, espacos }
}
