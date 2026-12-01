// Elite Ecosystem: Pesquisa (chat com Claude + browser Obscura) e Engenharia reversa (link, app ou vídeo → relatório).

export interface MensagemPesquisa {
  id: number
  conversa: string
  papel: 'user' | 'assistant'
  texto: string
  /** Ferramentas usadas na resposta (para mostrar "abriu 5 páginas"). */
  ferramentas: string[]
  /** Links citados na resposta. */
  fontes: string[]
  custoUsd: number | null
  criadoEm: string
}

export interface Conversa {
  id: string
  titulo: string
  atualizadaEm: string
  n: number
}

export type EventoPesquisa =
  | { tipo: 'texto'; conversa: string; texto: string }
  | { tipo: 'ferramenta'; conversa: string; nome: string }
  | { tipo: 'fim'; conversa: string; mensagem: MensagemPesquisa | null; erro?: string }

export const TIPOS_ALVO = ['video', 'site', 'app'] as const
export type TipoAlvo = (typeof TIPOS_ALVO)[number]
export const NOME_TIPO_ALVO: Record<TipoAlvo, string> = { video: 'Vídeo', site: 'Site', app: 'App / programa' }

export type EstadoAnalise = 'fila' | 'a-correr' | 'pronto' | 'erro'

export interface Analise {
  id: number
  alvo: string
  tipo: TipoAlvo
  nome: string
  foco: string
  estado: EstadoAnalise
  /** Passo atual ("A descarregar o vídeo", "A abrir a página…"). */
  passo: string
  relatorio: string
  pasta: string | null
  erro: string | null
  custoUsd: number | null
  criadoEm: string
  acabadoEm: string | null
  /** Pasta da análise do vídeo (referencias-video), quando é um vídeo. */
  pastaVideo: string | null
  /** 'app' = feita aqui; 'importada' = veio da biblioteca Analises (só ficha até gerar o relatório). */
  origem: 'app' | 'importada'
}

/** Um cartão da Biblioteca. */
export interface ItemBiblioteca extends Analise {
  /** Miniatura (data URI) do primeiro plano do vídeo; vazio em sites e apps. */
  miniatura: string
  duracaoSeg: number | null
  resumo: string
  /** URL elite-rev:// para tocar o vídeo dentro da app. */
  video: string | null
}

export type EventoReverse = { tipo: 'mudou'; analise: Analise }

export interface Ferramenta {
  id: string
  nome: string
  faz: string
  tipos: TipoAlvo[]
  instalada: boolean
}

export interface ApiPesquisa {
  pesquisa: {
    conversas(): Promise<Conversa[]>
    mensagens(conversa: string): Promise<MensagemPesquisa[]>
    enviar(conversa: string, texto: string): Promise<{ ok: boolean; erro?: string; conversa?: string }>
    parar(): Promise<boolean>
    apagar(conversa: string): Promise<boolean>
    guardarNoVault(mensagemId: number): Promise<string>
    pronta(): Promise<{ claude: boolean; obscura: boolean }>
    aoEvento(cb: (e: EventoPesquisa) => void): () => void
  }
  reverse: {
    listar(): Promise<Analise[]>
    detetar(alvo: string): Promise<TipoAlvo | null>
    analisar(alvo: string, foco: string, tipo?: TipoAlvo): Promise<Analise>
    escolherFicheiro(): Promise<string | null>
    parar(id: number): Promise<boolean>
    apagar(id: number): Promise<boolean>
    abrirPasta(id: number): Promise<boolean>
    recriar(id: number, pedido: string): Promise<{ ok: boolean; mensagem: string }>
    ferramentas(): Promise<Ferramenta[]>
    biblioteca(): Promise<ItemBiblioteca[]>
    gerarRelatorio(id: number): Promise<Analise>
    aoEvento(cb: (e: EventoReverse) => void): () => void
  }
}
