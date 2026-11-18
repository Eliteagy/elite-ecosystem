// Servico das ligacoes a Meta. A chave: entra por guardarToken, sai cifrada para a BD, e so e decifrada
// DENTRO de uma chamada ao Graph. Nunca e devolvida, nunca e registada, nunca fica numa variavel de instancia.
import type { SqliteRepo } from '../db/sqlite'
import { agregarPorCodigo, codigoDoNome, nomeEstadoConta, normalizarContaId, normalizarId, normalizarInsights, SCOPES_FASE1, type EstadoLigacao, type IdsLigacao, type LigacaoMeta, type LinhaInsight, type MetricaCriativo, type ResultadoExtra, type ResultadoLeitura, type ResultadoTeste } from '../../shared/meta'
import { montarPainel, normalizarAnuncios, normalizarCampanhas, normalizarConjuntos, normalizarInsightsExtra, type EntAnuncio, type EntCampanha, type EntConjunto, type LinhaInsightExtra, type PainelMeta } from '../../shared/painel'
import { ClienteGraph, GRAPH_VERSAO, limpar, type Fetcher } from './graph'

export interface Cofre {
  disponivel(): Promise<boolean>
  cifrar(texto: string): Promise<Buffer>
  /** recifrar = o sistema pede para voltar a cifrar (chave rodada); o servico regrava o token. */
  decifrar(b: Buffer): Promise<{ texto: string; recifrar: boolean }>
}

const MAX_PAGINAS = 20
const FORMATO_TOKEN = /^[A-Za-z0-9_\-|.]{20,600}$/

export interface DepsMeta {
  repo: SqliteRepo
  cofre: Cofre
  fetcher: Fetcher
  agora?: () => string
}

export class ServicoMeta {
  private readonly graph: ClienteGraph
  private readonly agora: () => string

  constructor(private readonly d: DepsMeta) {
    this.agora = d.agora ?? (() => new Date().toISOString())
    this.graph = new ClienteGraph(d.fetcher, (e) => d.repo.registarMeta(e))
  }

  private publica(l: Record<string, unknown> & { espaco: string }): LigacaoMeta {
    const contaId = (l.conta_id as string | null) ?? null
    const temChave = l.token_cifrado != null
    const teste = (l.teste as 'ligada' | 'erro' | null) ?? null
    const estado: EstadoLigacao = !contaId ? 'sem_conta' : !temChave ? 'sem_chave' : (teste ?? 'guardada')
    return {
      espacoId: l.espaco_id as number,
      espaco: l.espaco,
      businessId: (l.business_id as string | null) ?? null,
      contaId,
      paginaId: (l.pagina_id as string | null) ?? null,
      instagramId: (l.instagram_id as string | null) ?? null,
      pixelId: (l.pixel_id as string | null) ?? null,
      estado,
      temChave,
      contaNome: (l.conta_nome as string | null) ?? null,
      contaEstado: (l.conta_estado as string | null) ?? null,
      moeda: (l.moeda as string | null) ?? null,
      scopes: JSON.parse((l.scopes as string) || '[]') as string[],
      erro: (l.erro as string | null) ?? null,
      testadaEm: (l.testada_em as string | null) ?? null,
      ultimaLeitura: (l.ultima_leitura as string | null) ?? null,
    }
  }

  ligacoes(): LigacaoMeta[] {
    return this.d.repo.listarLigacoesMetaRaw().map((l) => this.publica(l))
  }
  ligacao(espacoId: number): LigacaoMeta | null {
    const l = this.d.repo.obterLigacaoMetaRaw(espacoId)
    return l ? this.publica(l) : null
  }

  guardarIds(espacoId: number, ids: Partial<Record<keyof IdsLigacao, unknown>>): LigacaoMeta {
    const l = this.d.repo.obterLigacaoMetaRaw(espacoId)
    if (!l) throw new Error('unknown space')
    const contaId = normalizarContaId(ids.contaId)
    // uma conta de anuncios pertence a UM espaco: impede apontar o espaco A para a conta do B
    if (contaId && this.d.repo.listarLigacoesMetaRaw().some((x) => x.espaco_id !== espacoId && x.conta_id === contaId)) throw new Error('that ad account is already connected to another space')
    this.d.repo.guardarIdsMeta(espacoId, {
      businessId: normalizarId(ids.businessId),
      contaId,
      paginaId: normalizarId(ids.paginaId),
      instagramId: normalizarId(ids.instagramId),
      pixelId: normalizarId(ids.pixelId),
    })
    return this.ligacao(espacoId)!
  }

  async guardarToken(espacoId: number, token: unknown): Promise<LigacaoMeta> {
    const l = this.d.repo.obterLigacaoMetaRaw(espacoId)
    if (!l) throw new Error('unknown space')
    if (!(await this.d.cofre.disponivel())) throw new Error('secure storage unavailable on this PC: token not saved')
    const t = typeof token === 'string' ? token.trim() : ''
    if (!FORMATO_TOKEN.test(t)) throw new Error('that does not look like a Meta access token')
    this.d.repo.guardarTokenCifradoMeta(espacoId, await this.d.cofre.cifrar(t))
    return this.ligacao(espacoId)!
  }
  removerToken(espacoId: number): LigacaoMeta {
    this.d.repo.guardarTokenCifradoMeta(espacoId, null)
    return this.ligacao(espacoId)!
  }

  /** Token e conta do MESMO espaco, ou nada. E aqui que se garante que o token da Segundo nunca toca na conta da LR. */
  private async credenciais(espacoId: number): Promise<{ token: string; contaId: string } | { erro: string }> {
    const l = this.d.repo.obterLigacaoMetaRaw(espacoId)
    if (!l) return { erro: 'unknown space' }
    const contaId = (l.conta_id as string | null) ?? null
    if (!contaId) return { erro: 'this space has no ad account' }
    if (l.token_cifrado == null) return { erro: 'no token saved for this space' }
    try {
      const d = await this.d.cofre.decifrar(l.token_cifrado as Buffer)
      // Tokens cifrados pela API sincrona antiga lem-se aqui tal e qual (mesmo formato). Chave rodada: regrava.
      if (d.recifrar) { try { this.d.repo.guardarTokenCifradoMeta(espacoId, await this.d.cofre.cifrar(d.texto)) } catch { /* fica o antigo, continua legivel */ } }
      return { token: d.texto, contaId }
    } catch {
      return { erro: 'could not decrypt the saved token (saved by another Windows user?). Paste it again.' }
    }
  }

  async testar(espacoId: number): Promise<ResultadoTeste> {
    const c = await this.credenciais(espacoId)
    if ('erro' in c) return { ok: false, erro: c.erro, scopes: [], scopesLidos: false, faltam: SCOPES_FASE1, ligacao: this.ligacao(espacoId) ?? undefined }
    const ctx = { quem: 'app:testar', espacoId }
    const falha = (erro: string): ResultadoTeste => {
      const e = limpar(erro, c.token)
      this.d.repo.guardarTesteMeta(espacoId, { teste: 'erro', contaNome: null, contaEstado: null, moeda: null, scopes: [], erro: e, quando: this.agora() })
      return { ok: false, erro: e, scopes: [], scopesLidos: false, faltam: SCOPES_FASE1, ligacao: this.ligacao(espacoId) ?? undefined }
    }
    const me = await this.graph.get(c.token, '/me', { fields: 'id,name' }, ctx)
    if (!me.ok) return falha(me.erro ?? 'GET /me failed')
    const conta = await this.graph.get(c.token, `/${c.contaId}`, { fields: 'name,account_status,currency' }, ctx)
    if (!conta.ok) return falha(conta.erro ?? 'GET account failed')
    const perm = await this.graph.get(c.token, '/me/permissions', {}, ctx)
    const scopesLidos = perm.ok
    const scopes = scopesLidos ? (((perm.dados as { data?: Array<{ permission: string; status: string }> })?.data ?? []).filter((p) => p.status === 'granted').map((p) => p.permission)) : []
    const faltam = scopesLidos ? SCOPES_FASE1.filter((s) => !scopes.includes(s)) : []
    const cd = conta.dados as { name?: string; account_status?: number; currency?: string }
    const info = { nome: cd.name ?? '', estado: nomeEstadoConta(cd.account_status), moeda: cd.currency ?? '' }
    const ok = faltam.length === 0
    const erro = ok ? null : `missing permission: ${faltam.join(', ')}`
    this.d.repo.guardarTesteMeta(espacoId, { teste: ok ? 'ligada' : 'erro', contaNome: info.nome, contaEstado: info.estado, moeda: info.moeda, scopes, erro, quando: this.agora() })
    return { ok, erro: erro ?? undefined, utilizador: (me.dados as { name?: string })?.name, conta: info, scopes, scopesLidos, faltam, ligacao: this.ligacao(espacoId) ?? undefined }
  }

  /** Fase 1, so leitura: insights por anuncio dos ultimos 30 dias, ligados ao criativo pelo codigo no NOME do anuncio. */
  async lerAgora(espacoId: number): Promise<ResultadoLeitura> {
    const c = await this.credenciais(espacoId)
    if ('erro' in c) return { ok: false, erro: c.erro, anuncios: 0, ligados: 0, semCodigo: 0 }
    const ctx = { quem: 'app:ler', espacoId }
    const linhas: LinhaInsight[] = []
    let r = await this.graph.get(c.token, `/${c.contaId}/insights`, { level: 'ad', fields: 'ad_id,ad_name,spend,impressions,clicks,ctr,actions,cost_per_action_type', date_preset: 'last_30d', limit: '200' }, ctx)
    for (let pag = 1; ; pag++) {
      if (!r.ok) return { ok: false, erro: r.erro, anuncios: 0, ligados: 0, semCodigo: 0 }
      linhas.push(...normalizarInsights(r.dados))
      const next = (r.dados as { paging?: { next?: string } } | null)?.paging?.next
      if (!next || pag >= MAX_PAGINAS) break
      r = await this.graph.seguir(c.token, next, `/${c.contaId}/insights`, ctx)
    }
    const codigos = this.d.repo.listarCriativos(espacoId).map((x) => x.codigo)
    const moeda = this.ligacao(espacoId)?.moeda ?? null
    const lidoEm = this.agora()
    const mapeadas = linhas.map((l) => ({ ...l, codigo: codigoDoNome(l.anuncioNome, codigos) }))
    this.d.repo.gravarMetricasAnuncios(lidoEm, espacoId, moeda, mapeadas)
    this.d.repo.marcarLeituraMeta(espacoId, lidoEm)
    const ligados = mapeadas.filter((m) => m.codigo).length
    const extra = await this.lerExtra(c, ctx, espacoId, lidoEm)
    return { ok: true, anuncios: mapeadas.length, ligados, semCodigo: mapeadas.length - ligados, ligacao: this.ligacao(espacoId) ?? undefined, extra }
  }

  /** Le TODAS as paginas de uma lista (ate MAX_PAGINAS). Atingir o tecto com mais paginas por ler e falha (nunca guardar a meio). */
  /** Como paginar, mas se a Meta recusar o filtro de estados ('Invalid parameter'), repete UMA vez sem ele (estados por omissao da Meta). */
  private async paginarFiltro<T>(c: { token: string; contaId: string }, caminho: string, params: Record<string, string>, ctx: { quem: string; espacoId: number }, normalizar: (resp: unknown) => T[]): Promise<{ ok: true; itens: T[] } | { ok: false; erro: string }> {
    const r = await this.paginar(c, caminho, params, ctx, normalizar)
    if (r.ok || !/invalid parameter/i.test(r.erro) || !('effective_status' in params || 'filtering' in params)) return r
    const { effective_status: _e, filtering: _f, ...sem } = params
    return this.paginar(c, caminho, sem, ctx, normalizar)
  }

  private async paginar<T>(c: { token: string; contaId: string }, caminho: string, params: Record<string, string>, ctx: { quem: string; espacoId: number }, normalizar: (resp: unknown) => T[]): Promise<{ ok: true; itens: T[] } | { ok: false; erro: string }> {
    const itens: T[] = []
    let r = await this.graph.get(c.token, caminho, { ...params, limit: '200' }, ctx)
    for (let pag = 1; ; pag++) {
      if (!r.ok) return { ok: false, erro: r.erro ?? 'request failed' }
      itens.push(...normalizar(r.dados))
      const next = (r.dados as { paging?: { next?: string } } | null)?.paging?.next
      if (!next) return { ok: true, itens }
      if (pag >= MAX_PAGINAS) return { ok: false, erro: `more than ${MAX_PAGINAS} pages (truncated)` }
      r = await this.graph.seguir(c.token, next, caminho, ctx)
    }
  }

  /**
   * Leitura completa para o painel: estrutura (campanhas, conjuntos, anuncios) + insights por anuncio (total desde sempre e por dia, 90 dias).
   * Tudo ou nada: so grava (substituindo o snapshot do espaco) se TODAS as chamadas correrem bem. Nunca lanca e nunca estraga a leitura base.
   */
  private async lerExtra(c: { token: string; contaId: string }, ctx: { quem: string; espacoId: number }, espacoId: number, lidoEm: string): Promise<ResultadoExtra> {
    const falhou = (erro: string): ResultadoExtra => ({ ok: false, erro: limpar(erro, c.token), campanhas: 0, conjuntos: 0, anuncios: 0, dias: 0 })
    try {
      const act = `/${c.contaId}`
      // Por omissao a Meta so devolve parte dos estados: pedimos TODOS (pausados, arquivados, concluidos...).
      const estados = (...e: string[]): string => JSON.stringify(e)
      // Sem DELETED: a Meta (v26) recusa-o misturado com os outros estados (medido 17-11: 400 'Invalid parameter').
      const base = ['ACTIVE', 'PAUSED', 'ARCHIVED']
      const conj = [...base, 'CAMPAIGN_PAUSED', 'IN_PROCESS', 'WITH_ISSUES']
      const anun = [...conj, 'ADSET_PAUSED', 'PENDING_REVIEW', 'DISAPPROVED', 'PREAPPROVED', 'PENDING_BILLING_INFO']
      const filtroAnuncios = JSON.stringify([{ field: 'ad.effective_status', operator: 'IN', value: anun }])
      const camposInsight = 'campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions,cost_per_action_type'
      const campanhas = await this.paginarFiltro<EntCampanha>(c, `${act}/campaigns`, { fields: 'id,name,objective,status,effective_status,daily_budget,lifetime_budget,start_time,stop_time,created_time', effective_status: estados(...base) }, ctx, normalizarCampanhas)
      if (!campanhas.ok) return falhou(`campaigns: ${campanhas.erro}`)
      const conjuntos = await this.paginarFiltro<EntConjunto>(c, `${act}/adsets`, { fields: 'id,name,campaign_id,status,effective_status,optimization_goal,destination_type,daily_budget,lifetime_budget,start_time,end_time', effective_status: estados(...conj) }, ctx, normalizarConjuntos)
      if (!conjuntos.ok) return falhou(`adsets: ${conjuntos.erro}`)
      const anuncios = await this.paginarFiltro<EntAnuncio>(c, `${act}/ads`, { fields: 'id,name,adset_id,campaign_id,status,effective_status,created_time,creative{id,title,body,thumbnail_url,object_type,call_to_action_type}', effective_status: estados(...anun) }, ctx, normalizarAnuncios)
      if (!anuncios.ok) return falhou(`ads: ${anuncios.erro}`)
      const totais = await this.paginarFiltro<LinhaInsightExtra>(c, `${act}/insights`, { level: 'ad', fields: camposInsight, date_preset: 'maximum', filtering: filtroAnuncios }, ctx, normalizarInsightsExtra)
      if (!totais.ok) return falhou(`insights (lifetime): ${totais.erro}`)
      const dias = await this.paginarFiltro<LinhaInsightExtra>(c, `${act}/insights`, { level: 'ad', fields: camposInsight, date_preset: 'last_90d', time_increment: '1', filtering: filtroAnuncios }, ctx, normalizarInsightsExtra)
      if (!dias.ok) return falhou(`insights (daily): ${dias.erro}`)
      this.d.repo.substituirMetaPainel(espacoId, lidoEm, { campanhas: campanhas.itens, conjuntos: conjuntos.itens, anuncios: anuncios.itens, totais: totais.itens, dias: dias.itens })
      return { ok: true, campanhas: campanhas.itens.length, conjuntos: conjuntos.itens.length, anuncios: anuncios.itens.length, dias: dias.itens.length }
    } catch (x) {
      return falhou(x instanceof Error ? x.message : String(x))
    }
  }

  /** Painel de desempenho de UM espaco, a partir da cache da ultima leitura completa (sem rede). */
  painel(espacoId: number): PainelMeta {
    const l = this.ligacao(espacoId)
    return montarPainel({ conta: { nome: l?.contaNome ?? null, moeda: l?.moeda ?? null }, ...this.d.repo.lerMetaPainel(espacoId) })
  }

  /** Metricas da ultima leitura, uma linha por criativo (codigo). */
  metricas(espacoId: number): MetricaCriativo[] {
    return agregarPorCodigo(this.d.repo.ultimasMetricasAnuncios(espacoId))
  }

  versaoGraph(): string {
    return GRAPH_VERSAO
  }
}
