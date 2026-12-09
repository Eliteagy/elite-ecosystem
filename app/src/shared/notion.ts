// Agência → Semana: a página "Preparação da semana" do Notion dentro do Ecosystem.
// O Notion é a fonte da verdade: a app lê as bases de dados da página e escreve nelas pela API oficial.

export type TipoColuna =
  | 'title' | 'rich_text' | 'number' | 'select' | 'status' | 'multi_select' | 'date' | 'checkbox' | 'people'
  | 'url' | 'email' | 'phone_number' | 'formula' | 'rollup' | 'relation' | 'created_time' | 'last_edited_time' | 'outro'

/** Tipos que a app sabe escrever. Fórmulas, rollups e o resto são só de leitura. */
export const TIPOS_EDITAVEIS: readonly TipoColuna[] = ['title', 'rich_text', 'number', 'select', 'status', 'multi_select', 'date', 'checkbox', 'people', 'url', 'email', 'phone_number']

export interface Opcao {
  nome: string
  cor: string
  /** Só em colunas status: grupo do Notion (to_do, in_progress, complete). */
  grupo?: string
}

export interface Coluna {
  id: string
  nome: string
  tipo: TipoColuna
  editavel: boolean
  opcoes?: Opcao[]
}

export interface Pessoa {
  id: string
  nome: string
}

export interface Data {
  inicio: string
  fim?: string | null
}

export type Valor = string | number | boolean | null | string[] | Data | Pessoa[]

export interface Linha {
  id: string
  url: string
  editadoEm: string
  valores: Record<string, Valor>
}

export interface Base {
  id: string
  titulo: string
  colunas: Coluna[]
  linhas: Linha[]
}

export interface EstadoNotion {
  /** Há token guardado. */
  ligado: boolean
  paginaId: string | null
  paginaTitulo: string | null
  paginaUrl: string | null
  bases: Base[]
  /** Pessoas vistas nas bases (para escolher o Responsável). */
  pessoas: Pessoa[]
  sincronizadoEm: string | null
  aSincronizar: boolean
  erro: string | null
}

export type EventoNotion = { tipo: 'estado'; estado: EstadoNotion }

export interface ApiNotion {
  notion: {
    estado(): Promise<EstadoNotion>
    /** Guarda o token (cifrado) e a página; valida os dois antes de guardar. */
    ligar(token: string, pagina: string): Promise<EstadoNotion>
    desligar(): Promise<EstadoNotion>
    sincronizar(): Promise<EstadoNotion>
    /** Muda um campo de uma linha; vai já para o Notion. */
    atualizar(baseId: string, linhaId: string, colunaId: string, valor: Valor): Promise<EstadoNotion>
    criar(baseId: string, valores: Record<string, Valor>): Promise<EstadoNotion>
    /** Manda a linha para o lixo do Notion (recuperável lá durante 30 dias). */
    arquivar(baseId: string, linhaId: string): Promise<EstadoNotion>
    abrir(url: string): Promise<void>
    aoEvento(cb: (e: EventoNotion) => void): () => void
  }
}

/** Aceita o link da página ("…/Nome-377900fb…") ou só o id; devolve o id com hífens. */
export function idDePagina(entrada: string): string | null {
  const s = entrada.trim().split(/[?#]/)[0] ?? ''
  const m = s.replace(/-/g, '').match(/([0-9a-f]{32})$/i)
  if (!m) return null
  const h = m[1]!.toLowerCase()
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** Soma de uma coluna numérica (as linhas sem valor não contam). */
export function somar(linhas: Linha[], colunaId: string): number {
  return linhas.reduce((s, l) => s + (typeof l.valores[colunaId] === 'number' ? (l.valores[colunaId] as number) : 0), 0)
}
