// Elite Ecosystem → Conteúdo → Descarregar vídeos: YouTube, Instagram, TikTok (e o resto que o yt-dlp aceita),
// em MP4 na qualidade escolhida ou só o áudio em MP3. Corre no PC com yt-dlp + ffmpeg; nada passa por sites de terceiros.

export const QUALIDADES = ['max', '2160', '1440', '1080', '720', '480', '360', 'mp3'] as const
export type Qualidade = (typeof QUALIDADES)[number]

export const NOME_QUALIDADE: Record<Qualidade, string> = {
  max: 'Máxima',
  '2160': '4K (2160p)',
  '1440': '2K (1440p)',
  '1080': 'Full HD (1080p)',
  '720': 'HD (720p)',
  '480': '480p',
  '360': '360p',
  mp3: 'Só áudio (MP3)',
}

export type Plataforma = 'YouTube' | 'Instagram' | 'TikTok' | 'Facebook' | 'X' | 'Outros'

export interface InfoDownload {
  url: string
  plataforma: Plataforma
  titulo: string
  autor: string
  duracaoSeg: number | null
  miniatura: string | null
  /** Alturas de vídeo disponíveis (ex.: [2160, 1080, 720]), da maior para a menor. */
  alturas: number[]
}

export type EstadoDownload = 'fila' | 'a-descarregar' | 'a-juntar' | 'feito' | 'erro' | 'cancelado'

export interface Download {
  id: string
  url: string
  plataforma: Plataforma
  titulo: string
  qualidade: Qualidade
  estado: EstadoDownload
  progresso: number
  velocidade: string
  eta: string
  ficheiro: string | null
  erro: string | null
  criadoEm: string
}

export type EventoDownload = { tipo: 'download'; download: Download }

export interface ApiDescarregar {
  descarregar: {
    estado(): Promise<{ ytdlp: boolean; ffmpeg: boolean; pasta: string }>
    info(url: string): Promise<InfoDownload>
    iniciar(urls: string[], qualidade: Qualidade): Promise<Download[]>
    cancelar(id: string): Promise<boolean>
    lista(): Promise<Download[]>
    limpar(): Promise<Download[]>
    mostrar(id: string): Promise<boolean>
    abrirPasta(): Promise<void>
    aoEvento(cb: (e: EventoDownload) => void): () => void
  }
}

/** Só links http(s) válidos, sem duplicados; aceita texto solto (um por linha, separados por espaços, etc.). */
export function extrairLinks(texto: string): string[] {
  const vistos = new Set<string>()
  for (const m of texto.match(/https?:\/\/[^\s<>"']+/gi) ?? []) {
    try {
      const u = new URL(m.replace(/[),.;]+$/, ''))
      if (u.protocol === 'http:' || u.protocol === 'https:') vistos.add(u.toString())
    } catch {
      /* ignora */
    }
  }
  return [...vistos].slice(0, 50)
}

export function plataformaDe(url: string): Plataforma {
  let h = ''
  try {
    h = new URL(url).hostname.toLowerCase().replace(/^www\.|^m\./, '')
  } catch {
    return 'Outros'
  }
  if (h === 'youtu.be' || h.endsWith('youtube.com')) return 'YouTube'
  if (h.endsWith('instagram.com')) return 'Instagram'
  if (h.endsWith('tiktok.com')) return 'TikTok'
  if (h.endsWith('facebook.com') || h === 'fb.watch') return 'Facebook'
  if (h === 'x.com' || h.endsWith('twitter.com')) return 'X'
  return 'Outros'
}
