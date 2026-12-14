// Elite Ecosystem → Conteúdo → Publicar: um vídeo, publicado pelas APIs oficiais em YouTube, TikTok, Instagram, Facebook, LinkedIn e Pinterest.

export const REDES = ['youtube', 'tiktok', 'instagram', 'facebook', 'linkedin', 'pinterest'] as const
export type Rede = (typeof REDES)[number]

export interface InfoRede {
  id: Rede
  nome: string
  cor: string
  maxTitulo: number
  maxTexto: number
  /** Duração máxima aceite pela API (segundos). */
  maxDuracao: number
  /** Onde se cria a app de programador. */
  consola: string
  /** Precisa de Client ID e Client Secret (todas, nesta versão). */
  ajuda: string
}

export const INFO_REDES: Record<Rede, InfoRede> = {
  youtube: { id: 'youtube', nome: 'YouTube', cor: '#ff0033', maxTitulo: 100, maxTexto: 5000, maxDuracao: 12 * 3600, consola: 'https://console.cloud.google.com/apis/credentials', ajuda: 'Google Cloud → APIs e serviços → Credenciais → ID de cliente OAuth (tipo "App para computador"). Ativa a YouTube Data API v3.' },
  tiktok: { id: 'tiktok', nome: 'TikTok', cor: '#25f4ee', maxTitulo: 150, maxTexto: 2200, maxDuracao: 600, consola: 'https://developers.tiktok.com/apps', ajuda: 'TikTok for Developers → app com Login Kit (Desktop) e Content Posting API. Sem auditoria, os vídeos só saem em privado.' },
  instagram: { id: 'instagram', nome: 'Instagram', cor: '#e1306c', maxTitulo: 0, maxTexto: 2200, maxDuracao: 900, consola: 'https://developers.facebook.com/apps', ajuda: 'App da Meta (a mesma do Facebook). A conta Instagram tem de ser Profissional e estar ligada à Página.' },
  facebook: { id: 'facebook', nome: 'Facebook', cor: '#1877f2', maxTitulo: 255, maxTexto: 63206, maxDuracao: 90, consola: 'https://developers.facebook.com/apps', ajuda: 'App da Meta em modo de desenvolvimento, contigo como admin. Publica como Reel na tua Página.' },
  linkedin: { id: 'linkedin', nome: 'LinkedIn', cor: '#0a66c2', maxTitulo: 200, maxTexto: 3000, maxDuracao: 1800, consola: 'https://www.linkedin.com/developers/apps', ajuda: 'LinkedIn Developers → app com "Share on LinkedIn" e "Sign In with LinkedIn using OpenID Connect". Publica no teu perfil.' },
  pinterest: { id: 'pinterest', nome: 'Pinterest', cor: '#e60023', maxTitulo: 100, maxTexto: 800, maxDuracao: 15 * 60, consola: 'https://developers.pinterest.com/apps/', ajuda: 'Pinterest Developers → nova app (precisa de conta Business). Escopos boards:read, pins:read, pins:write, user_accounts:read. Com acesso de teste ("Trial") a publicação pode ficar limitada: pede o acesso "Standard".' },
}

/**
 * Redes que agendam do lado delas: o vídeo é enviado já e sai à hora marcada mesmo com o PC desligado.
 * As outras ficam na fila da app e saem à hora certa só se a app estiver a correr (arranca com o Windows).
 */
export const AGENDA_NA_REDE: readonly Rede[] = ['youtube', 'facebook']
/** O Facebook só aceita agendar entre 10 minutos e 29 dias à frente (fora disso, a fila da app trata). */
export const FACEBOOK_AGENDA_MIN_MS = 15 * 60_000
export const FACEBOOK_AGENDA_MAX_MS = 29 * 24 * 3600_000

/** Esta publicação, nesta rede, fica agendada do lado da rede? */
export function agendaNaRede(rede: Rede, agendadoPara: string | null, agora: number): boolean {
  if (!agendadoPara || !AGENDA_NA_REDE.includes(rede)) return false
  const falta = Date.parse(agendadoPara) - agora
  if (!(falta > 60_000)) return false
  if (rede === 'facebook') return falta >= FACEBOOK_AGENDA_MIN_MS && falta <= FACEBOOK_AGENDA_MAX_MS
  return true
}

/** O endereço que tem de ser registado em todas as apps de programador. */
export const REDIRECT_PUBLICAR = 'http://localhost:53690/cb'
/** O TikTok recusa "localhost" no Login Kit (Desktop): usa o IP de loopback, que é onde o servidor escuta. */
export const REDIRECT_TIKTOK = 'http://127.0.0.1:53690/cb'

export interface EstadoRede {
  rede: Rede
  /** Client ID + Secret guardados. */
  configurada: boolean
  ligada: boolean
  /** Nome da conta/página/canal ligado. */
  conta: string | null
  /** Instagram e Facebook partilham a app Meta. */
  expiraEm: string | null
}

/** Cliente para quem se publica. id 0 = o Gui (as contas de sempre). */
export interface ClientePub {
  id: number
  nome: string
  cor: string
}
export const CLIENTE_EU: ClientePub = { id: 0, nome: 'Eu', cor: '#D3A874' }

/** Página do Facebook a que o login do Gui tem acesso (própria ou partilhada pelo cliente), com o Instagram ligado. */
export interface PaginaMeta {
  id: string
  nome: string
  instagram: string | null
}

/** Resultado de "Ligar": ou ficou ligado, ou há várias Páginas e o Gui escolhe a do cliente. */
export type ResultadoLigar = { estados: EstadoRede[]; paginas?: PaginaMeta[] }

export interface TextoRede {
  titulo: string
  texto: string
}

export interface OpcoesRede {
  youtube?: { privacidade: 'public' | 'unlisted' | 'private'; paraCriancas: boolean; short: boolean }
  /** privacidade '' = ainda não escolhida (o TikTok proíbe valor por defeito). comercial/tuaMarca/deMarca = divulgação de conteúdo comercial. */
  tiktok?: { privacidade: '' | 'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'FOLLOWER_OF_CREATOR' | 'SELF_ONLY'; semComentarios: boolean; semDueto: boolean; semStitch: boolean; comercial?: boolean; tuaMarca?: boolean; deMarca?: boolean }
  instagram?: { tambemNoFeed: boolean }
  linkedin?: { visibilidade: 'PUBLIC' | 'CONNECTIONS' }
  /** Sem board escolhido, vai para o primeiro board da conta. */
  pinterest?: { boardId?: string; link?: string }
}

export interface BoardPinterest {
  id: string
  nome: string
}

export interface PedidoPublicar {
  caminho: string
  redes: Rede[]
  textos: Partial<Record<Rede, TextoRede>>
  opcoes: OpcoesRede
  /** ISO; null = já. */
  agendadoPara: string | null
  /** Thumbnail escolhida (gerada pela app); sem ela, cada rede usa a capa automática. */
  thumb?: ThumbRef | null
  /** Cliente dono das contas onde publicar (0 = o Gui). */
  clienteId?: number
}

/** Uma proposta de thumbnail gerada a partir do vídeo (frame real + título). */
export interface ThumbProposta {
  id: string
  titulo: string
  /** Palavras do título a dourado. */
  destaque: string
  /** Segundo do vídeo de onde vem o frame (também vai como capa no TikTok/Instagram). */
  tempoSeg: number
  porque: string
  /** Pré-visualizações (data: URL JPEG). */
  img16x9: string
  img9x16: string
}

export interface LoteThumbs {
  lote: string
  propostas: ThumbProposta[]
}

/** Referência a uma proposta guardada no main (o renderer nunca passa caminhos de imagens). */
export interface ThumbRef {
  lote: string
  id: string
}

/** agendado = espera na fila da app; na_rede = enviado e agendado do lado da rede (YouTube, Facebook); na_nuvem = no agendador na nuvem (Instagram, LinkedIn). */
export type EstadoEnvio = 'fila' | 'agendado' | 'na_rede' | 'na_nuvem' | 'a_enviar' | 'a_processar' | 'publicado' | 'erro'

export interface EnvioRede {
  rede: Rede
  estado: EstadoEnvio
  progresso: number
  link: string | null
  erro: string | null
}

export interface Publicacao {
  id: number
  ficheiro: string
  criadoEm: string
  agendadoPara: string | null
  clienteId: number
  envios: EnvioRede[]
}

export interface InfoVideo {
  caminho: string
  nome: string
  bytes: number
  /** URL para pré-visualizar no renderer (elite-pub://video/<token>). */
  url: string
}

export type EventoPublicar =
  | { tipo: 'envio'; publicacaoId: number; envio: EnvioRede }
  | { tipo: 'fim'; publicacaoId: number }
  /** Um cliente ligou contas pelo link remoto. */
  | { tipo: 'ligacao'; clienteId: number; redes: Rede[] }

export interface ApiPublicar {
  publicar: {
    redes(cliente?: number): Promise<EstadoRede[]>
    guardarApp(rede: Rede, clientId: string, clientSecret: string, configId?: string): Promise<EstadoRede[]>
    ligar(rede: Rede, cliente?: number): Promise<ResultadoLigar>
    /** Depois de "Ligar" Meta com várias Páginas: guarda a Página (e o Instagram dela) neste cliente. */
    escolherPagina(cliente: number, paginaId: string): Promise<EstadoRede[]>
    desligar(rede: Rede, cliente?: number): Promise<EstadoRede[]>
    clientes(): Promise<ClientePub[]>
    criarCliente(nome: string, cor?: string): Promise<ClientePub>
    editarCliente(id: number, nome: string, cor: string): Promise<ClientePub>
    /** Esconde o cliente e apaga as contas ligadas dele. */
    arquivarCliente(id: number): Promise<boolean>
    /** Link para o cliente ligar TikTok, LinkedIn e Pinterest no telemóvel dele (precisa do agendador na nuvem). */
    linkCliente(cliente: number, redes: Rede[]): Promise<{ url: string; expira: string }>
    cancelarLogin(): Promise<boolean>
    video(caminho: string): Promise<InfoVideo>
    escolherVideo(): Promise<InfoVideo | null>
    caminhoDe(f: File): string
    adaptar(base: TextoRede, redes: Rede[]): Promise<Partial<Record<Rede, TextoRede>>>
    enviar(p: PedidoPublicar): Promise<Publicacao>
    tentarDeNovo(publicacaoId: number, rede: Rede): Promise<boolean>
    cancelarAgendada(publicacaoId: number): Promise<boolean>
    /** Publicações com hora marcada ainda por sair (fila da app ou agendadas na rede). */
    agendadas(): Promise<Publicacao[]>
    /** Muda a hora (só o que está na fila da app). */
    reagendar(publicacaoId: number, iso: string): Promise<boolean>
    /** Tira da fila e publica já (só o que está na fila da app). */
    publicarJa(publicacaoId: number): Promise<boolean>
    boardsPinterest(cliente?: number): Promise<BoardPinterest[]>
    /** Arrancar com o Windows, escondida, para a fila sair à hora certa. */
    arranque(): Promise<boolean>
    definirArranque(ligado: boolean): Promise<boolean>
    /** Agendador na nuvem: configurado? responde? */
    nuvem(): Promise<{ ligado: boolean; ok: boolean; erro?: string }>
    /** Sem cliente: todas. */
    historico(cliente?: number): Promise<Publicacao[]>
    /** Vê o vídeo (frames + áudio) com o Gemini e devolve 3 propostas de thumbnail (16:9 e 9:16). */
    gerarThumbs(caminho: string): Promise<LoteThumbs>
    /** Volta a compor uma proposta com outro título/destaque. */
    recomporThumb(ref: ThumbRef, titulo: string, destaque: string): Promise<ThumbProposta>
    /** Copia as imagens da proposta para a pasta do vídeo; devolve os caminhos. */
    guardarThumb(ref: ThumbRef, caminhoVideo: string): Promise<string[]>
    abrirLink(url: string): Promise<void>
    aoEvento(cb: (e: EventoPublicar) => void): () => void
  }
}
