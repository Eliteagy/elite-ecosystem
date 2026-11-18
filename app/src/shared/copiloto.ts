// Copiloto (C3): tipos partilhados e a politica dos modos. Pura: sem Electron, sem rede.
export type ModoCopiloto = 'ask' | 'accept' | 'bypass'
export const MODOS: ModoCopiloto[] = ['ask', 'accept', 'bypass']
export const proximoModo = (m: ModoCopiloto): ModoCopiloto => MODOS[(MODOS.indexOf(m) + 1) % MODOS.length] as ModoCopiloto
export const ehModo = (v: unknown): v is ModoCopiloto => typeof v === 'string' && (MODOS as string[]).includes(v)

/** read: nunca muda nada. edit: cria/edita (Review, autor=claude). gated: exportar, apagar, pesquisas grandes. */
export type ClasseFerramenta = 'read' | 'edit' | 'gated'
export const CLASSE: Record<string, ClasseFerramenta> = {
  list_creatives: 'read',
  get_creative: 'read',
  list_templates: 'read',
  read_copy_rules: 'read',
  get_business_profile: 'read',
  navigate: 'read',
  list_recommendations: 'read',
  update_recommendation_status: 'edit',
  create_creative: 'edit',
  update_creative_fields: 'edit',
  generate_variants: 'edit',
  search_winners: 'gated',
  export_creatives: 'gated',
  delete_creative: 'gated',
}
export const NOMES_FERRAMENTAS = Object.keys(CLASSE)

/**
 * Nomes que NUNCA existem, em modo nenhum: publicar na Meta, ligar anuncios, mexer em orcamento, gastar dinheiro.
 * A ponte recusa-os antes de olhar para o modo, mesmo com confirmacao.
 */
export const PROIBIDAS = /publish|publicar|meta_|_meta|go_?live|turn_?on|switch_?on|activate|ativar|enable_?ad|resume_?ad|budget|orcamento|spend|gastar|boost|pay\b|payment|purchase|launch|set_?status|campaign|adset|ad_?account/i
export const ehProibida = (nome: string): boolean => PROIBIDAS.test(nome)

export type Decisao = 'executar' | 'confirmar' | 'recusar'
/** A unica funcao que decide o que cada modo deixa passar. */
export function decidir(modo: ModoCopiloto, nome: string): Decisao {
  if (ehProibida(nome)) return 'recusar'
  const c = CLASSE[nome]
  if (!c) return 'recusar'
  if (c === 'read') return 'executar'
  if (modo === 'bypass') return 'executar'
  if (modo === 'accept') return c === 'edit' ? 'executar' : 'confirmar'
  return 'confirmar'
}

export interface ContextoCopiloto {
  espacoId: number
  espaco: string
  tela: string
  criativoId: number | null
  criativoCodigo: string | null
  modelo: string | null
}

export interface ItemCartao {
  id: number
  codigo: string
  modelo?: string
  nicho?: string
  formato?: string
}
export interface Cartao {
  ferramenta: string
  titulo: string
  itens: ItemCartao[]
  nota?: string
}

export type EventoCopiloto =
  | { tipo: 'texto'; pedido: number; texto: string }
  | { tipo: 'cartao'; pedido: number; cartao: Cartao }
  | { tipo: 'confirmar'; pedido: number; id: string; ferramenta: string; resumo: string }
  | { tipo: 'confirmado'; pedido: number; id: string; ok: boolean; cartao?: Cartao; erro?: string }
  | { tipo: 'limite'; pedido: number; gasto: number; limite: number }
  | { tipo: 'navegar'; tela: string; id: number | null }
  | { tipo: 'fim'; pedido: number; custoUsd: number | null; tokens: number; erro?: string }

export interface MensagemCopiloto {
  id: number
  papel: 'user' | 'assistant' | 'card' | 'confirm'
  conteudo: string
  /** JSON do Cartao / da confirmacao quando papel e card/confirm. */
  extra: string | null
  custoUsd: number | null
  tokens: number | null
  criadoEm: string
}

export interface ResumoCustos {
  hoje: number
  d7: number
  d30: number
  porEspaco: Array<{ espaco: string; usd: number; n: number }>
  porTipo: Array<{ tipo: string; usd: number; n: number }>
  porMotor: Array<{ motor: string; usd: number; n: number }>
  aprovados: number
  custoPorAprovado: number | null
  ultimas: Array<{ id: number; quando: string; motor: string; tipo: string; espaco: string | null; tokens: number; usd: number | null; ok: boolean }>
  limiteDiario: number | null
}
