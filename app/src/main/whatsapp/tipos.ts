// Tipos internos do WhatsApp no main. Os campos do estado gravado mantêm os nomes do Agent Floor
// (contacts, touches, pausedUntil…) para o state.json antigo ser importado tal como está.
import type { ConfigWhatsapp, EntradaLog, EstadoAgenda, EstadoLigacao, Passagem } from '../../shared/whatsapp'

export interface RefCrm {
  kind: 'cliente' | 'lead'
  id: string
}

export interface ContactoWa {
  nome: string
  empresa: string
  /** Instantes das mensagens que o fluxo começou (para os follow-ups dia 3/7/14). */
  touches: number[]
  lastOutAt: number
  lastInAt: number
  pausedUntil?: number
  optOut?: boolean
  ref?: RefCrm | null
  recusas?: number
  contexto?: string
  fonte?: string
  noWhatsapp?: boolean
}

export interface Candidato {
  phone: string
  nome: string
  empresa: string
  contexto: string
  fonte: string
  url?: string
}

export interface EstadoFluxo {
  config: ConfigWhatsapp
  contacts: Record<string, ContactoWa>
  log: EntradaLog[]
  handoffs: Passagem[]
  round: { lastRunAt: number; lastStatus: string; enabledAt?: number }
  mapsSeen: string[]
  pool: Candidato[]
  waiting: string[]
}

export interface MediaWa {
  data: string
}

/** Uma mensagem como o cliente WhatsApp a entrega ao fluxo. */
export interface MensagemWa {
  id?: string
  chatId?: string
  phone: string | null
  fromMe: boolean
  byBot: boolean
  isGroup: boolean
  isStatus: boolean
  isMyContact: boolean
  type: string
  body: string
  at: number
  name: string
  /** Só nas notas de voz recebidas: descarrega o áudio para transcrever. */
  download: (() => Promise<MediaWa | null | undefined>) | null
}

export interface MensagemHistorico {
  id?: string
  fromMe: boolean
  body: string
  type: string
  at: number
  download?: (() => Promise<MediaWa | null | undefined>) | null
}

export interface ChatRecente {
  chatId: string
  phone: string | null
  name: string
  isMyContact: boolean
  unread: number
  lastInAt: number
  lastInType: string
  lastOutAt: number
}

export interface EventoLigacao {
  status: EstadoLigacao
  qr?: string
  me?: string
  error?: string
}

/** O cliente WhatsApp Web (whatsapp-web.js); nos testes, um falso. */
export interface ClienteWa {
  iniciar(): Promise<void>
  parar(o?: { logout?: boolean }): Promise<void>
  enviar(telefone: string, texto: string): Promise<string>
  historico(telefone: string, limite: number): Promise<{ onWhatsapp: boolean; messages: MensagemHistorico[] }>
  recentes(horas: number): Promise<ChatRecente[]>
  readonly estado: EstadoLigacao
  readonly eu: string
}

export type FabricaCliente = (o: { log: (m: string) => void; aoEstado: (e: EventoLigacao) => void; aoMensagem: (m: MensagemWa) => void | Promise<void> }) => ClienteWa

/** Entrada do CRM para um número. */
export interface EntradaCrm {
  kind: 'cliente' | 'lead'
  id: string
  nome: string
  empresa: string | null
  status?: string
  estado?: string
  notas: string | null
}

export interface DadosRonda {
  clientes: Array<{ id: string; nome: string; empresa: string | null; telefone: string; status: string; notas: string | null; updatedMs: number }>
  leads: Array<{ id: string; nome: string; empresa: string | null; telefone: string; estado: string }>
  chamadas: Array<{ leadId: string; proximoTexto: string | null; proximoMs: number }>
}

export interface CrmWhatsapp {
  porTelefone(telefone: string): Promise<EntradaCrm | null>
  paraRonda(): Promise<DadosRonda>
  criarCliente(c: { nome: string; empresa?: string | null; telefone: string; origem: string; status: 'novo' | 'contactado'; nota?: string }): Promise<RefCrm>
  /** Só avança (novo → contactado → qualificado); "perdido" só para opt-outs. */
  avancar(ref: RefCrm | null | undefined, alvo: 'contactado' | 'qualificado' | 'perdido'): Promise<void>
  nota(ref: RefCrm | null | undefined, texto: string): Promise<void>
  fechar?(): Promise<void>
}

/** Escreve com a IA: devolve o objeto JSON pedido no schema (não confiável: valida-se depois). */
export interface EscritorIA {
  pedir(prompt: string, schema: Record<string, unknown>): Promise<unknown>
}

export interface AgendaWa {
  estado(): EstadoAgenda
  definirCliente(c: { clientId: unknown; clientSecret: unknown }): Promise<void>
  ligar(): Promise<void>
  desligar(): void
  /** Horas livres para o prompt (null sem agenda ou se falhar). */
  livres(): Promise<number[] | null>
  estaLivre(inicio: number): Promise<boolean>
  marcar(o: { inicio: number; nome: string; telefone: string; nota?: string }): Promise<{ id: string; link: string; meet: string }>
  /** Promessa do login Google em curso (para avisar o ecrã quando acaba). */
  esperaLogin(): Promise<unknown> | null
}

export type Transcrever = (base64: string, ext: string) => Promise<string>
export type ProcurarMaps = (pesquisas: Array<{ cidade: string; categoria: string }>, o: { ignorar: Set<string>; max: number; log: (m: string) => void }) => Promise<Candidato[]>
export type LerListas = () => { candidates: Candidato[]; alreadySent: Set<string> }
