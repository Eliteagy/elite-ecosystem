// Respostas gravadas no formato real da Graph API (campos e tipos como a Meta os devolve: numeros em string).
// Servem os testes e o modo de demonstracao (so fora do pacote instalado). Nunca ha rede aqui.
import { GRAPH_RAIZ, GRAPH_VERSAO, type Fetcher } from './graph'
import { ANUNCIOS, CAMPANHAS, CONJUNTOS, INSIGHTS_DIAS, INSIGHTS_TOTAL } from './fixtures-painel'
export * from './fixtures-painel'

export const CONTA_LR = 'act\u005f2200000000000001'

export const ME = { name: 'AdscaleAI Reader', id: '61561234500001' }
export const CONTA = { name: 'Espaço Exemplo', account_status: 1, currency: 'EUR', id: CONTA_LR }
export const PERMISSOES = { data: [{ permission: 'ads_read', status: 'granted' }, { permission: 'business_management', status: 'granted' }, { permission: 'leads_retrieval', status: 'declined' }] }

const acoes = (leads: number): unknown[] => (leads > 0 ? [{ action_type: 'link_click', value: '40' }, { action_type: 'lead', value: String(leads) }, { action_type: 'onsite_conversion.lead_grouped', value: String(leads) }] : [{ action_type: 'link_click', value: '12' }])
const linha = (id: string, nome: string, spend: string, impr: string, clk: string, ctr: string, leads: number): Record<string, unknown> => ({
  ad_id: id,
  ad_name: nome,
  spend,
  impressions: impr,
  clicks: clk,
  ctr,
  actions: acoes(leads),
  cost_per_action_type: leads > 0 ? [{ action_type: 'lead', value: (Number(spend) / leads).toFixed(2) }] : undefined,
  date_start: '2026-10-18',
  date_stop: '2026-11-16',
})

export const INSIGHTS_PAG1 = {
  data: [
    linha('120210000000001', 'VET_EST_E1 | negocio local | feed', '86.40', '9120', '171', '1.875', 12),
    linha('120210000000002', 'VET_EST_E2 | negocio local | feed', '44.10', '5230', '61', '1.166', 3),
    linha('120210000000003', 'VET_EST_E10 | negocio local | story', '20.00', '2400', '30', '1.25', 2),
  ],
  paging: { cursors: { before: 'MAZDZD', after: 'MjQZD' }, next: `${GRAPH_RAIZ}/${GRAPH_VERSAO}/${CONTA_LR}/insights?level=ad&limit=3&after=MjQZD` },
}
export const INSIGHTS_PAG2 = {
  data: [
    // segundo anuncio do mesmo criativo E1 (outro conjunto): soma-se
    linha('120210000000004', 'VET_EST_E1 | negocio local | story', '13.60', '1480', '29', '1.959', 2),
    linha('120210000000005', 'Publicacao impulsionada antiga', '9.90', '1100', '8', '0.727', 0),
  ],
  paging: { cursors: { before: 'MjQZD', after: 'NDgZD' } },
}

/** Fetcher gravado. `regista` (opcional) ve cada chamada: url + Authorization, para os testes provarem isolamento. */
export function fetcherFixture(regista?: (url: string, auth: string) => void, contaPermitida: string | string[] = CONTA_LR): Fetcher {
  const contas = ([] as string[]).concat(contaPermitida)
  return async (url, init) => {
    const auth = init.headers.Authorization ?? ''
    regista?.(url, auth)
    const u = new URL(url)
    const p = u.pathname.replace(`/${GRAPH_VERSAO}`, '')
    const resp = (status: number, corpo: unknown) => ({ status, json: async () => corpo })
    if (!/^Bearer \S{10,}$/.test(auth)) return resp(401, { error: { message: 'Invalid OAuth access token - Cannot parse access token', type: 'OAuthException', code: 190 } })
    if (p === '/me') return resp(200, ME)
    if (p === '/me/permissions') return resp(200, PERMISSOES)
    const conta = contas.find((c) => p === `/${c}` || p === `/${c}/insights` || p === `/${c}/campaigns` || p === `/${c}/adsets` || p === `/${c}/ads`)
    if (conta && p === `/${conta}`) return resp(200, { ...CONTA, id: conta })
    if (conta && p === `/${conta}/campaigns`) return resp(200, CAMPANHAS)
    if (conta && p === `/${conta}/adsets`) return resp(200, CONJUNTOS)
    if (conta && p === `/${conta}/ads`) return resp(200, ANUNCIOS)
    if (conta && u.searchParams.get('time_increment')) return resp(200, INSIGHTS_DIAS)
    if (conta && u.searchParams.get('date_preset') === 'maximum') return resp(200, INSIGHTS_TOTAL)
    if (conta) return resp(200, u.searchParams.get('after') ? INSIGHTS_PAG2 : { ...INSIGHTS_PAG1, paging: { ...INSIGHTS_PAG1.paging, next: INSIGHTS_PAG1.paging.next.replace(CONTA_LR, conta) } })
    return resp(400, { error: { message: `(#100) Unsupported get request: ${p}`, type: 'GraphMethodException', code: 100 } })
  }
}

// ---- Login com Facebook (PKCE): resposta gravada da troca do codigo e de /me/adaccounts ----
export const BUSINESS_JA = '1100000000000003'
export const CONTA_JA = 'act\u005f5550001112223'
export const CONTAS_UTILIZADOR = {
  data: [
    { id: 'act\u005f9990000000001', name: 'Outro cliente', business: { id: '7770000000001', name: 'Outro BM' } },
    { id: CONTA_JA, name: 'Espaço Pessoal', business: { id: BUSINESS_JA, name: 'Espaço Pessoal BM' } },
    { id: 'act\u005f2200000000000002', name: 'Espaço Segundo', business: { id: '1100000000000002', name: 'Segundo BM' } },
    { id: CONTA_LR, name: 'Espaço Exemplo', business: { id: '1100000000000001', name: 'LR BM' } },
  ],
}

/** Fetcher do login: troca de codigo SEM segredo (exige code_verifier, recusa client_secret e Authorization) + contas do utilizador + o resto gravado. */
export function fetcherLogin(o: { token: string; code: string; verifier?: (v: string) => void; regista?: (url: string, auth: string) => void; expiresIn?: number }): Fetcher {
  const base = fetcherFixture(o.regista, [CONTA_LR, 'act\u005f2200000000000002', CONTA_JA])
  return async (url, init) => {
    const u = new URL(url)
    const p = u.pathname.replace(`/${GRAPH_VERSAO}`, '')
    const resp = (status: number, corpo: unknown) => ({ status, json: async () => corpo })
    if (p === '/oauth/access_token') {
      o.regista?.(url, init.headers.Authorization ?? '')
      const v = u.searchParams.get('code_verifier') ?? ''
      o.verifier?.(v)
      if (u.searchParams.has('client_secret') || u.searchParams.get('code') !== o.code || v.length < 43) return resp(400, { error: { message: 'Error validating verification code.', code: 100 } })
      return resp(200, { access_token: o.token, token_type: 'bearer', expires_in: o.expiresIn ?? 5183944 })
    }
    if (p === '/me/adaccounts') {
      o.regista?.(url, init.headers.Authorization ?? '')
      return init.headers.Authorization === `Bearer ${o.token}` ? resp(200, CONTAS_UTILIZADOR) : resp(401, { error: { message: 'Invalid OAuth access token', code: 190 } })
    }
    return base(url, init)
  }
}
