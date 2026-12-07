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

export const TIPOS_ALVO = ['video', 'site', 'app', 'anuncios', 'funil', 'comparacao', 'perfil', 'tiktokAds', 'landing', 'thumbnails', 'audios'] as const
/** Os tipos que se escolhem na caixa de entrada (a comparação faz-se na Biblioteca). */
export const TIPOS_ENTRADA = ['video', 'site', 'app', 'perfil', 'anuncios', 'tiktokAds', 'funil', 'landing', 'thumbnails', 'audios'] as const
export type TipoAlvo = (typeof TIPOS_ALVO)[number]
export const NOME_TIPO_ALVO: Record<TipoAlvo, string> = { video: 'Vídeo', site: 'Site', app: 'App / programa', anuncios: 'Anúncios', funil: 'Funil', comparacao: 'Comparação', perfil: 'Perfil', tiktokAds: 'Anúncios TikTok', landing: 'Landing → template', thumbnails: 'Thumbnails YouTube', audios: 'Áudios em tendência' }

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
  /** 'app' = feita aqui; 'importada' = pasta Analises; 'guardado' = guardado do Instagram/TikTok (ficha rápida); 'vigia' = mudança num site vigiado. */
  origem: OrigemAnalise
  /** Ficha rápida (guardados): capa (ficheiro local da miniatura), duração e descrição do post. */
  capa: string | null
  duracaoSeg: number | null
  descricao: string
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

export type OrigemAnalise = 'app' | 'importada' | 'guardado' | 'vigia'

export interface Vigia {
  id: number
  url: string
  nome: string
  intervaloDias: number
  ativo: boolean
  ultimoEm: string | null
  ultimaMudancaEm: string | null
  erro: string | null
}

export interface ResultadoImportacao {
  encontrados: number
  novos: number
  fonte: 'instagram' | 'tiktok' | 'desconhecida'
}

export type EventoReverse = { tipo: 'mudou'; analise: Analise }

export type RedeConta = 'youtube' | 'instagram' | 'tiktok'
export interface MedidaConta {
  medidoEm: string
  seguidores: number | null
  posts: number | null
  viewsMedia: number | null
  erro: string | null
}
/** Uma conta acompanhada semana a semana (seguidores, posts, visualizações médias no YouTube). */
export interface ContaSeguida {
  id: number
  url: string
  nome: string
  rede: RedeConta
  medidas: MedidaConta[]
}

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
    importarGuardados(): Promise<ResultadoImportacao | null>
    comparar(a: number, b: number, foco: string): Promise<Analise>
    vigias(): Promise<Vigia[]>
    vigiar(url: string, intervaloDias: number): Promise<Vigia[]>
    deixarDeVigiar(id: number): Promise<Vigia[]>
    verificarAgora(id: number): Promise<Vigia[]>
    contas(): Promise<ContaSeguida[]>
    seguirConta(url: string): Promise<ContaSeguida[]>
    deixarDeSeguir(id: number): Promise<ContaSeguida[]>
    medirContas(): Promise<ContaSeguida[]>
    aoEvento(cb: (e: EventoReverse) => void): () => void
  }
}
