/**
 * Cérebro (IAs > Cérebro): o Claude do plano Max, com as skills e o MCP da Ecosystem, que fala com o Gui
 * pela app e pela conversa "Mensagem para mim" do WhatsApp. A memória segue a ideia do ECC
 * (affaan-m/ECC): instintos com confiança que sobem quando se repetem, e resumos por dia.
 */

export type ModeloCerebro = 'sonnet' | 'opus'
export type OrigemCerebro = 'app' | 'whatsapp'

export interface Instinto {
  id: string
  texto: string
  /** 0,3 a 0,95. Sobe 0,15 cada vez que o Cérebro volta a aprender o mesmo. */
  confianca: number
  criadoEm: number
  vistoEm: number
}

export interface MensagemCerebro {
  id: string
  de: 'gui' | 'cerebro'
  origem: OrigemCerebro
  texto: string
  em: number
  erro?: boolean
  ms?: number
  ferramentas?: number
}

export interface ResumoDia {
  dia: string
  texto: string
}

export interface ConfigCerebro {
  whatsapp: boolean
  /** Máximo de mensagens por dia (protege o limite de 5 h do plano Max). */
  teto: number
  modelo: ModeloCerebro
}

export interface EstadoCerebroUI {
  config: ConfigCerebro
  usoHoje: number
  aPensar: boolean
  whatsapp: { ligado: boolean; erro: string | null; ultimaVerificacao: number }
  instintos: Instinto[]
  resumos: ResumoDia[]
  conversa: MensagemCerebro[]
}

export type EventoCerebro = { tipo: 'estado' }

export interface ApiCerebro {
  estado(): Promise<EstadoCerebroUI>
  perguntar(texto: string): Promise<MensagemCerebro>
  config(c: Partial<ConfigCerebro>): Promise<EstadoCerebroUI>
  apagarInstinto(id: string): Promise<EstadoCerebroUI>
  novaConversa(): Promise<EstadoCerebroUI>
  /** Neurónios do cérebro 3D (skills, agentes, MCP, regras e instintos). */
  mapa(): Promise<MapaCerebro>
  aoEvento(cb: (e: EventoCerebro) => void): () => void
}

/** Um neurónio do mapa 3D: skill, agente, MCP, regra, lição, projeto ou instinto do Cérebro. */
export interface NeuronioMapa {
  t: string
  n: string
  d: string
  l: string
  p?: string
  f: string
}

/** Mapa do cérebro 3D: o que o PC sabe fazer (feito pela Elite em memoria/cerebro.json) mais os instintos. */
export interface MapaCerebro {
  gerado: string
  lobos: Record<string, string>
  totais: Record<string, number>
  itens: NeuronioMapa[]
}
