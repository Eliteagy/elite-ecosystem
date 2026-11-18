// Leitura completa para o painel: estrutura + insights totais e diarios (formato real da Graph API; numeros em string). So fixtures, nunca rede.

export const CAMPANHAS = {
  data: [
    { id: '120200000000001', name: 'VET | Leads exemplo', objective: 'OUTCOME_LEADS', status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget: '1500', start_time: '2026-10-18T09:00:00+0000', created_time: '2026-10-17T18:00:00+0000' },
    { id: '120200000000002', name: 'Teste antigo', objective: 'OUTCOME_TRAFFIC', status: 'PAUSED', effective_status: 'PAUSED', lifetime_budget: '30000', start_time: '2026-09-01T09:00:00+0000', stop_time: '2026-09-30T23:00:00+0000', created_time: '2026-08-30T10:00:00+0000' },
  ],
}
export const CONJUNTOS = {
  data: [
    { id: '120201000000001', name: 'Vet PT 25-55', campaign_id: '120200000000001', status: 'ACTIVE', effective_status: 'ACTIVE', optimization_goal: 'LEAD_GENERATION', destination_type: 'ON_AD', daily_budget: '1500', start_time: '2026-10-18T09:00:00+0000' },
    { id: '120201000000002', name: 'Vet Lisboa', campaign_id: '120200000000001', status: 'ACTIVE', effective_status: 'ACTIVE', optimization_goal: 'LEAD_GENERATION', destination_type: 'ON_AD', start_time: '2026-10-25T09:00:00+0000' },
    { id: '120201000000003', name: 'Trafego frio', campaign_id: '120200000000002', status: 'PAUSED', effective_status: 'CAMPAIGN_PAUSED', optimization_goal: 'LINK_CLICKS', destination_type: 'WEBSITE', start_time: '2026-09-01T09:00:00+0000', end_time: '2026-09-30T23:00:00+0000' },
  ],
}
const criativo = (id: string, titulo: string): Record<string, unknown> => ({ id, title: titulo, body: 'Mais marcacoes na tua loja.', thumbnail_url: `https://scontent.example/${id}.jpg`, object_type: 'SHARE', call_to_action_type: 'SIGN_UP' })
export const ANUNCIOS = {
  data: [
    { id: '120210000000001', name: 'VET_EST_E1 | negocio local | feed', adset_id: '120201000000001', campaign_id: '120200000000001', status: 'ACTIVE', effective_status: 'ACTIVE', created_time: '2026-10-17T18:10:00+0000', creative: criativo('9001', 'Loja cheia') },
    { id: '120210000000002', name: 'VET_EST_E2 | negocio local | feed', adset_id: '120201000000001', campaign_id: '120200000000001', status: 'ACTIVE', effective_status: 'ACTIVE', created_time: '2026-10-17T18:12:00+0000', creative: criativo('9002', 'Agenda vazia?') },
    { id: '120210000000003', name: 'VET_EST_E10 | negocio local | story', adset_id: '120201000000002', campaign_id: '120200000000001', status: 'PAUSED', effective_status: 'PAUSED', created_time: '2026-10-25T10:00:00+0000', creative: criativo('9003', 'Story') },
    { id: '120210000000004', name: 'VET_EST_E1 | negocio local | story', adset_id: '120201000000002', campaign_id: '120200000000001', status: 'ACTIVE', effective_status: 'ACTIVE', created_time: '2026-10-25T10:05:00+0000', creative: criativo('9004', 'Loja cheia') },
    { id: '120210000000005', name: 'Publicacao impulsionada antiga', adset_id: '120201000000003', campaign_id: '120200000000002', status: 'ARCHIVED', effective_status: 'ARCHIVED', created_time: '2026-08-31T10:00:00+0000', creative: criativo('9005', 'Post antigo') },
  ],
}

const hier = (id: string, adset: string, camp: string, nome: string): Record<string, unknown> => ({
  campaign_id: camp,
  campaign_name: camp.endsWith('1') ? 'VET | Leads exemplo' : 'Teste antigo',
  adset_id: adset,
  adset_name: adset.endsWith('1') ? 'Vet PT 25-55' : adset.endsWith('2') ? 'Vet Lisboa' : 'Trafego frio',
  ad_id: id,
  ad_name: nome,
})
// `lead`, `lead_grouped` e `fb_pixel_lead` descrevem os MESMOS leads (sobrepoem-se): so o maior conta.
const acoesExtra = (leads: number, linkClick: number): unknown[] => [
  { action_type: 'link_click', value: String(linkClick) },
  ...(leads > 0 ? [{ action_type: 'lead', value: String(leads) }, { action_type: 'onsite_conversion.lead_grouped', value: String(leads) }, { action_type: 'offsite_conversion.fb_pixel_lead', value: String(Math.max(leads - 1, 0)) }] : []),
]
const insX = (h: Record<string, unknown>, spend: string, impr: string, reach: string, clk: string, link: string | undefined, leads: number, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  ...h,
  spend,
  impressions: impr,
  reach,
  frequency: (Number(impr) / Math.max(Number(reach), 1)).toFixed(2),
  clicks: clk,
  ...(link === undefined ? {} : { inline_link_clicks: link }),
  ctr: ((Number(clk) / Math.max(Number(impr), 1)) * 100).toFixed(4),
  cpc: (Number(spend) / Math.max(Number(clk), 1)).toFixed(4),
  cpm: ((Number(spend) / Math.max(Number(impr), 1)) * 1000).toFixed(4),
  actions: acoesExtra(leads, Number(link ?? clk) - 3),
  ...extra,
})
const H1 = hier('120210000000001', '120201000000001', '120200000000001', 'VET_EST_E1 | negocio local | feed')
const H2 = hier('120210000000002', '120201000000001', '120200000000001', 'VET_EST_E2 | negocio local | feed')
const H3 = hier('120210000000003', '120201000000002', '120200000000001', 'VET_EST_E10 | negocio local | story')
const H4 = hier('120210000000004', '120201000000002', '120200000000001', 'VET_EST_E1 | negocio local | story')
const H5 = hier('120210000000005', '120201000000003', '120200000000002', 'Publicacao impulsionada antiga')

export const INSIGHTS_TOTAL = {
  data: [
    insX(H1, '86.40', '9120', '7400', '171', '150', 12),
    insX(H2, '44.10', '5230', '4600', '61', '55', 3),
    insX(H3, '20.00', '2400', '2100', '30', '27', 2),
    insX(H4, '13.60', '1480', '1300', '29', undefined, 2), // sem inline_link_clicks: cai para a accao link_click
    insX(H5, '9.90', '1100', '1000', '8', '7', 0),
  ],
}
export const INSIGHTS_DIAS = {
  data: [
    ...['2026-11-14', '2026-11-15', '2026-11-16'].flatMap((d, i) => [
      insX(H1, String(10 + i), String(1000 + i * 100), String(900 + i * 80), String(20 + i), String(18 + i), 1 + i, { date_start: d, date_stop: d }),
      insX(H2, String(5 + i), String(600 + i * 50), String(550 + i * 40), String(8 + i), String(7 + i), i, { date_start: d, date_stop: d }),
    ]),
    insX(H5, '2.00', '200', '190', '2', '2', 0, { date_start: '2026-09-02', date_stop: '2026-09-02' }),
  ],
}
