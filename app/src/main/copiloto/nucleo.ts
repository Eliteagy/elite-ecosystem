// Nucleo da ponte do Copiloto: as ferramentas que o Claude pode chamar, ligadas as MESMAS funcoes do repo que a UI usa.
// Sem rede e sem Electron: testavel com fixtures. A decisao por modo vive em shared/copiloto.ts (decidir).
import type { Ficha } from '../../shared/ficha'
import type { Recomendacao } from '../../shared/spy'
import type { Cartao, ContextoCopiloto, ItemCartao, ModoCopiloto } from '../../shared/copiloto'
import { CLASSE, decidir, ehProibida } from '../../shared/copiloto'
import { codigoLivre, gerarVariantes } from '../../shared/criativos/editor'
import { camposPorOmissao, MODELOS, modeloPorId } from '../../shared/criativos/templates'
import type { CamposCriativo, Criativo, CriativoEntrada, EstadoCriativo, EstadoValidacao, FormatoCriativo, ResultadoLote } from '../../shared/tipos'

export interface RepoCopiloto {
  listarCriativos(espacoId: number): Criativo[]
  obterCriativo(id: number): Criativo | null
  guardarCriativo(c: CriativoEntrada): Criativo
  guardarVersao(id: number, rotulo?: string): void
  definirEstadoCriativo(id: number, e: EstadoCriativo): Criativo | null
  estadosValidacao(espacoId: number): Record<number, EstadoValidacao>
  lerFicha(espacoId: number): Ficha
}
export interface DepsNucleo {
  repo: RepoCopiloto
  modo: () => ModoCopiloto
  contexto: () => ContextoCopiloto | null
  lerRegras: () => string
  listarFotos: () => string[]
  exportarLote: (ids: number[]) => Promise<ResultadoLote>
  gravarRecomendacao: (r: Record<string, unknown>) => string
  /** Spy (Fase E): a MESMA lista que o ecra mostra. Opcional: sem ele as duas ferramentas respondem erro. */
  spy?: { listar: (espacoId: number) => Recomendacao[]; mudarEstado: (espacoId: number, id: string, estado: string) => Recomendacao }
  /** Avisos do filtro PT-PT para um criativo (vazio se nao ha filtro). */
  avisos?: (c: Criativo) => string[]
  emitir: (e: { tipo: 'navegar'; tela: string; id: number | null }) => void
}

export type RespostaPonte =
  | { status: 'ok'; resultado: unknown; cartao?: Cartao }
  | { status: 'needs_confirmation'; id: string; resumo: string }
  | { status: 'refused'; motivo: string }
  | { status: 'error'; erro: string }

export interface Pendente {
  id: string
  nome: string
  args: Record<string, unknown>
  resumo: string
  espacoId: number
}

interface Def {
  name: string
  description: string
  inputSchema: object
}
const obj = (properties: Record<string, unknown>, required: string[] = []): object => ({ type: 'object', properties, required, additionalProperties: false })

export const DEFINICOES: Def[] = [
  { name: 'list_creatives', description: 'List creatives of the active space (newest first). Filter by validacao (por_validar|aprovado|a_refazer|morto), estado, nicho, modelo.', inputSchema: obj({ validacao: { type: 'string' }, estado: { type: 'string' }, nicho: { type: 'string' }, modelo: { type: 'string' }, limit: { type: 'integer' } }) },
  { name: 'get_creative', description: 'Get one creative with all its fields.', inputSchema: obj({ id: { type: 'integer' } }, ['id']) },
  { name: 'list_templates', description: 'List available templates (id, name, fields).', inputSchema: obj({}) },
  { name: 'get_business_profile', description: "Read the 'Ficha do negócio' of the active space (offer, price, audience, pain, result, allowed proofs, difference, objections, forbidden claims, tone, destination, objective, budget, links, visual). Call before writing any copy; only filled fields are non-empty.", inputSchema: obj({}) },
  { name: 'read_copy_rules', description: "Read the owner's copy rules (copy-dono.md) and the validation rules (VALIDACAO.md). Call before writing any copy.", inputSchema: obj({}) },
  { name: 'navigate', description: 'Open a screen in the app: review, ads, create, scripts, templates, winners, brand, costs, trends (world trends), viral (viral script generator), crm, agents (Agent Floor). Optional creative id.', inputSchema: obj({ screen: { type: 'string' }, id: { type: 'integer' } }, ['screen']) },
  { name: 'create_creative', description: 'Create a new creative (draft, autor=claude) that lands in Review. Copy you composed yourself must be marked rascunho (notas).', inputSchema: obj({ template: { type: 'string' }, campos: { type: 'object' }, formato: { type: 'string', enum: ['feed', 'story'] }, nicho: { type: 'string' }, notas: { type: 'string' } }, ['template', 'campos', 'formato', 'nicho']) },
  { name: 'update_creative_fields', description: 'Change some fields of an existing creative (merged over the current ones).', inputSchema: obj({ id: { type: 'integer' }, campos: { type: 'object' } }, ['id', 'campos']) },
  { name: 'generate_variants', description: 'Generate up to 5 style/photo variants of a creative (new drafts, autor=claude).', inputSchema: obj({ id: { type: 'integer' } }, ['id']) },
  { name: 'list_recommendations', description: "List the owner's recommendations (Spy) of the active space, newest first. Filter by estado (novo|a_analisar|virou_template|virou_guiao|em_teste) or tipo (estatico|video|carrossel).", inputSchema: obj({ estado: { type: 'string' }, tipo: { type: 'string' }, limit: { type: 'integer' } }) },
  { name: 'update_recommendation_status', description: 'Change the status of one recommendation of the active space: novo|a_analisar|virou_template|virou_guiao|em_teste.', inputSchema: obj({ id: { type: 'string' }, estado: { type: 'string' } }, ['id', 'estado']) },
  { name: 'search_winners', description: 'Save a recommendation stub for a winner ad found with WebSearch/WebFetch. Only ads of the SAME ad type as the space (see ESCOLHA.md).', inputSchema: obj({ tipo: { type: 'string' }, url: { type: 'string' }, anunciante: { type: 'string' }, estilos: { type: 'array', items: { type: 'string' } }, nota: { type: 'string' } }, ['tipo', 'nota']) },
  { name: 'export_creatives', description: 'Export approved creatives (feed + story PNG). Only approved ones pass.', inputSchema: obj({ ids: { type: 'array', items: { type: 'integer' } } }, ['ids']) },
  { name: 'delete_creative', description: 'Remove a creative from the working list. It is ARCHIVED (paused, nothing is erased).', inputSchema: obj({ id: { type: 'integer' } }, ['id']) },
]

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) ? v : null)
const txt = (v: unknown): string => (typeof v === 'string' ? v : '')
const resumoItem = (c: Criativo): ItemCartao => ({ id: c.id, codigo: c.codigo, modelo: c.modelo, nicho: c.nicho, formato: c.formato })
const TELAS = ['review', 'ads', 'create', 'scripts', 'templates', 'winners', 'spy', 'brand', 'costs', 'settings', 'trends', 'viral', 'crm', 'agents']

export class NucleoCopiloto {
  private pendentes = new Map<string, Pendente>()
  private seq = 0
  constructor(private d: DepsNucleo) {}

  ferramentas(): Def[] {
    return DEFINICOES
  }

  /** Chamada vinda do MCP. Aplica a politica do modo ANTES de tocar em qualquer coisa. */
  async chamar(nome: string, args: Record<string, unknown>): Promise<RespostaPonte> {
    if (ehProibida(nome)) return { status: 'refused', motivo: `"${nome}" does not exist: this app never publishes to Meta, turns ads on, changes budgets or spends money.` }
    if (!(nome in CLASSE)) return { status: 'refused', motivo: `unknown tool "${nome}"` }
    const cx = this.d.contexto()
    if (!cx) return { status: 'error', erro: 'no active space' }
    const dec = decidir(this.d.modo(), nome)
    if (dec === 'recusar') return { status: 'refused', motivo: `"${nome}" is not allowed` }
    if (dec === 'confirmar') {
      const id = `c${++this.seq}-${Date.now().toString(36)}`
      const resumo = this.resumir(nome, args)
      this.pendentes.set(id, { id, nome, args, resumo, espacoId: cx.espacoId })
      return { status: 'needs_confirmation', id, resumo }
    }
    return this.executar(nome, args, cx.espacoId)
  }

  pendente(id: string): Pendente | undefined {
    return this.pendentes.get(id)
  }

  /** O o dono aprovou no cartao: executa AGORA, nunca antes. Um pendente so serve uma vez. */
  async aprovar(id: string): Promise<RespostaPonte> {
    const p = this.pendentes.get(id)
    if (!p) return { status: 'error', erro: 'nothing waiting for that approval' }
    this.pendentes.delete(id)
    if (ehProibida(p.nome)) return { status: 'refused', motivo: 'forbidden' }
    return this.executar(p.nome, p.args, p.espacoId)
  }

  recusar(id: string): boolean {
    return this.pendentes.delete(id)
  }

  private resumir(nome: string, a: Record<string, unknown>): string {
    switch (nome) {
      case 'create_creative': return `Create ${txt(a.template)} (${txt(a.formato)}) in ${txt(a.nicho)}`
      case 'update_creative_fields': return `Edit fields of creative #${num(a.id)}: ${Object.keys((a.campos as object) ?? {}).join(', ')}`
      case 'generate_variants': return `Generate variants of creative #${num(a.id)}`
      case 'export_creatives': return `Export ${Array.isArray(a.ids) ? a.ids.length : 0} creative(s)`
      case 'delete_creative': return `Archive creative #${num(a.id)}`
      case 'update_recommendation_status': return `Set recommendation ${txt(a.id)} to ${txt(a.estado)}`
      case 'search_winners': return `Save winner recommendation: ${txt(a.nota).slice(0, 80)}`
      default: return nome
    }
  }

  private async executar(nome: string, a: Record<string, unknown>, espacoId: number): Promise<RespostaPonte> {
    try {
      return await this.corpo(nome, a, espacoId)
    } catch (e) {
      return { status: 'error', erro: e instanceof Error ? e.message : String(e) }
    }
  }

  private async corpo(nome: string, a: Record<string, unknown>, espacoId: number): Promise<RespostaPonte> {
    const r = this.d.repo
    const doEspaco = (id: number | null): Criativo => {
      const c = id === null ? null : r.obterCriativo(id)
      if (!c || c.espacoId !== espacoId) throw new Error('creative not found in this space')
      return c
    }
    switch (nome) {
      case 'list_creatives': {
        const est = r.estadosValidacao(espacoId)
        const lim = Math.min(Math.max(num(a.limit) ?? 20, 1), 100)
        const ls = r
          .listarCriativos(espacoId)
          .filter((c) => (!a.validacao || (est[c.id] ?? 'por_validar') === a.validacao) && (!a.estado || c.estado === a.estado) && (!a.nicho || c.nicho === a.nicho) && (!a.modelo || c.modelo === a.modelo))
          .sort((x, y) => y.id - x.id)
          .slice(0, lim)
        return { status: 'ok', resultado: ls.map((c) => ({ id: c.id, codigo: c.codigo, nicho: c.nicho, modelo: c.modelo, formato: c.formato, estado: c.estado, validacao: est[c.id] ?? 'por_validar', autor: c.autor })), cartao: { ferramenta: nome, titulo: `${ls.length} creative(s)`, itens: ls.map(resumoItem) } }
      }
      case 'get_creative': {
        const c = doEspaco(num(a.id))
        return { status: 'ok', resultado: c, cartao: { ferramenta: nome, titulo: c.codigo, itens: [resumoItem(c)] } }
      }
      case 'list_templates':
        return { status: 'ok', resultado: MODELOS.map((m) => ({ id: m.id, nome: m.nome, campos: m.campos.map((c) => ({ id: c.id, tipo: c.tipo })) })) }
      case 'get_business_profile':
        return { status: 'ok', resultado: r.lerFicha(espacoId) }
      case 'read_copy_rules':
        return { status: 'ok', resultado: this.d.lerRegras() }
      case 'navigate': {
        const tela = txt(a.screen)
        if (!TELAS.includes(tela)) throw new Error(`unknown screen "${tela}"`)
        const id = num(a.id)
        this.d.emitir({ tipo: 'navegar', tela, id })
        return { status: 'ok', resultado: `opened ${tela}` }
      }
      case 'create_creative': {
        const m = modeloPorId(txt(a.template))
        if (!m) throw new Error(`unknown template "${txt(a.template)}"`)
        const formato = a.formato === 'story' ? 'story' : a.formato === 'feed' ? 'feed' : null
        if (!formato) throw new Error('formato must be feed or story')
        const campos = { ...camposPorOmissao(m), ...((typeof a.campos === 'object' && a.campos ? a.campos : {}) as CamposCriativo) }
        const existentes = new Set(r.listarCriativos(espacoId).map((c) => c.codigo))
        const codigo = codigoLivre(`COP_${m.id}_`, existentes)
        const notas = txt(a.notas).trim() || 'rascunho'
        const c = r.guardarCriativo({ espacoId, nicho: txt(a.nicho) || 'geral', codigo, modelo: m.id, formato: formato as FormatoCriativo, campos, estado: 'draft', notas: /rascunho/i.test(notas) ? notas : `rascunho. ${notas}`, autor: 'claude' })
        r.guardarVersao(c.id, 'copiloto')
        return { status: 'ok', resultado: { id: c.id, codigo: c.codigo, avisosFiltro: this.d.avisos?.(c) ?? [], lugar: 'Review (por validar)' }, cartao: { ferramenta: nome, titulo: 'Created', itens: [resumoItem(c)], nota: 'rascunho' } }
      }
      case 'update_creative_fields': {
        const c = doEspaco(num(a.id))
        if (typeof a.campos !== 'object' || !a.campos) throw new Error('campos must be an object')
        const n = r.guardarCriativo({ espacoId, id: c.id, nicho: c.nicho, codigo: c.codigo, modelo: c.modelo, formato: c.formato, campos: { ...c.campos, ...(a.campos as CamposCriativo) }, estado: c.estado, notas: c.notas })
        r.guardarVersao(n.id, 'copiloto')
        return { status: 'ok', resultado: { id: n.id, codigo: n.codigo, avisosFiltro: this.d.avisos?.(n) ?? [] }, cartao: { ferramenta: nome, titulo: 'Edited', itens: [resumoItem(n)] } }
      }
      case 'generate_variants': {
        const c = doEspaco(num(a.id))
        const m = modeloPorId(c.modelo)
        if (!m) throw new Error('template of this creative no longer exists')
        const vs = gerarVariantes(m, { ...camposPorOmissao(m), ...c.campos }, c.formato, this.d.listarFotos(), 5)
        const existentes = new Set(r.listarCriativos(espacoId).map((x) => x.codigo))
        const novos: Criativo[] = []
        for (const v of vs) {
          const codigo = codigoLivre(`${c.codigo}_V`, existentes)
          existentes.add(codigo)
          novos.push(r.guardarCriativo({ espacoId, nicho: c.nicho, codigo, modelo: v.modelo, formato: v.formato, campos: v.campos, estado: 'draft', notas: '', autor: 'claude', paiId: c.id }))
        }
        return { status: 'ok', resultado: { criadas: novos.map((x) => x.codigo) }, cartao: { ferramenta: nome, titulo: `${novos.length} variants`, itens: novos.map(resumoItem) } }
      }
      case 'list_recommendations': {
        if (!this.d.spy) throw new Error('Spy is not available')
        const lim = Math.min(Math.max(num(a.limit) ?? 30, 1), 100)
        const ls = this.d.spy.listar(espacoId).filter((x) => (!a.estado || x.estado === a.estado) && (!a.tipo || x.tipo === a.tipo)).slice(0, lim)
        return { status: 'ok', resultado: ls.map((x) => ({ id: x.id, anunciante: x.anunciante, dias: x.dias, tipo: x.tipo, estilos: x.estilos, nota: x.nota, estado: x.estado, origem: x.origem })), cartao: { ferramenta: nome, titulo: `${ls.length} recommendation(s)`, itens: [] } }
      }
      case 'update_recommendation_status': {
        if (!this.d.spy) throw new Error('Spy is not available')
        const x = this.d.spy.mudarEstado(espacoId, txt(a.id), txt(a.estado))
        return { status: 'ok', resultado: { id: x.id, estado: x.estado }, cartao: { ferramenta: nome, titulo: 'Status changed', itens: [], nota: `${x.anunciante || x.id}: ${x.estado}` } }
      }
      case 'search_winners': {
        const caminho = this.d.gravarRecomendacao({ tipo: txt(a.tipo), url: txt(a.url), anunciante: txt(a.anunciante), estilos: Array.isArray(a.estilos) ? a.estilos : [], nota: txt(a.nota), espacoId, estado: 'novo', criadoEm: new Date().toISOString() })
        return { status: 'ok', resultado: { guardada: caminho }, cartao: { ferramenta: nome, titulo: 'Recommendation saved', itens: [], nota: txt(a.nota).slice(0, 140) } }
      }
      case 'export_creatives': {
        const ids = (Array.isArray(a.ids) ? a.ids : []).map(num).filter((x): x is number => x !== null)
        for (const id of ids) doEspaco(id)
        const res = await this.d.exportarLote(ids)
        const ok = res.itens.filter((i) => i.ok)
        return { status: 'ok', resultado: res, cartao: { ferramenta: nome, titulo: `${ok.length}/${res.itens.length} exported`, itens: ok.map((i) => ({ id: i.id, codigo: i.codigo })), nota: res.itens.filter((i) => !i.ok).map((i) => `${i.codigo}: ${i.erro ?? ''}`).join('; ') || undefined } as Cartao }
      }
      case 'delete_creative': {
        const c = doEspaco(num(a.id))
        const n = r.definirEstadoCriativo(c.id, 'paused')
        return { status: 'ok', resultado: { arquivado: c.codigo }, cartao: { ferramenta: nome, titulo: 'Archived', itens: [resumoItem(n ?? c)] } }
      }
    }
    return { status: 'refused', motivo: `unknown tool "${nome}"` }
  }
}
