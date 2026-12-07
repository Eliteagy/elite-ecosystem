// Elite Ecosystem → Conteúdo → Publicar: um vídeo, publicado pelas APIs oficiais em YouTube, TikTok, Instagram, Facebook e LinkedIn.

export const REDES = ['youtube', 'tiktok', 'instagram', 'facebook', 'linkedin'] as const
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
}

/** O endereço que tem de ser registado em todas as apps de programador. */
export const REDIRECT_PUBLICAR = 'http://localhost:53690/cb'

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

export interface TextoRede {
  titulo: string
  texto: string
}

export interface OpcoesRede {
  youtube?: { privacidade: 'public' | 'unlisted' | 'private'; paraCriancas: boolean; short: boolean }
  tiktok?: { privacidade: 'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'FOLLOWER_OF_CREATOR' | 'SELF_ONLY'; semComentarios: boolean; semDueto: boolean; semStitch: boolean }
  instagram?: { tambemNoFeed: boolean }
  linkedin?: { visibilidade: 'PUBLIC' | 'CONNECTIONS' }
}

export interface PedidoPublicar {
  caminho: string
  redes: Rede[]
  textos: Partial<Record<Rede, TextoRede>>
  opcoes: OpcoesRede
  /** ISO; null = já. */
  agendadoPara: string | null
}

export type EstadoEnvio = 'fila' | 'agendado' | 'a_enviar' | 'a_processar' | 'publicado' | 'erro'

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

export interface ApiPublicar {
  publicar: {
    redes(): Promise<EstadoRede[]>
    guardarApp(rede: Rede, clientId: string, clientSecret: string, configId?: string): Promise<EstadoRede[]>
    ligar(rede: Rede): Promise<EstadoRede[]>
    desligar(rede: Rede): Promise<EstadoRede[]>
    video(caminho: string): Promise<InfoVideo>
    escolherVideo(): Promise<InfoVideo | null>
    caminhoDe(f: File): string
    adaptar(base: TextoRede, redes: Rede[]): Promise<Partial<Record<Rede, TextoRede>>>
    enviar(p: PedidoPublicar): Promise<Publicacao>
    tentarDeNovo(publicacaoId: number, rede: Rede): Promise<boolean>
    cancelarAgendada(publicacaoId: number): Promise<boolean>
    historico(): Promise<Publicacao[]>
    abrirLink(url: string): Promise<void>
    aoEvento(cb: (e: EventoPublicar) => void): () => void
  }
}
