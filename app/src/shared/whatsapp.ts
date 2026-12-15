/**
 * WhatsApp do Gui dentro da Ecosystem (era o "Fluxo WhatsApp" do Agent Floor).
 *
 *   Mensagem recebida → Filtro CRM → IA responde → Enviar (ou Passar ao Gui)
 *   Ronda diária → Follow-ups + Novas (CRM, listas, Google Maps) → Enviar
 *
 * Seguro por defeito: tudo desligado e em "Ensaio" (escreve e mostra, não envia nem mexe no CRM).
 * Os nomes dos campos do estado são os do Agent Floor, para o state.json antigo entrar tal como está.
 */

export interface PesquisaMaps {
  cidade: string
  categoria: string
}

export interface ConfigWhatsapp {
  /** Cliente WhatsApp Web ligado (a primeira vez pede o QR). */
  ligado: boolean
  /** Ensaio: escreve tudo, não envia nada e não mexe no CRM. */
  ensaio: boolean
  respostas: boolean
  ronda: boolean
  novas: boolean
  maps: boolean
  /** Hora da ronda, "HH:MM" (Lisboa). */
  hora: string
  /** Dias da semana da ronda (0 = domingo). */
  dias: number[]
  limite: number
  /** Segundos entre mensagens da ronda (aleatório entre os dois). */
  intervaloMin: number
  intervaloMax: number
  horaInicio: number
  horaFim: number
  calendly: string
  pesquisas: PesquisaMaps[]
}

export const CONFIG_PADRAO: ConfigWhatsapp = {
  ligado: false,
  ensaio: true,
  respostas: false,
  ronda: false,
  novas: false,
  maps: false,
  hora: '10:00',
  dias: [1, 2, 3, 4, 5],
  limite: 20,
  intervaloMin: 60,
  intervaloMax: 180,
  horaInicio: 9,
  horaFim: 21,
  calendly: '',
  pesquisas: [],
}

const BOOLEANOS = ['ligado', 'ensaio', 'respostas', 'ronda', 'novas', 'maps'] as const

/** Valida definições vindas do ecrã ou de um ficheiro; chaves desconhecidas são ignoradas. */
export function limparConfig(entrada: unknown, atual: ConfigWhatsapp = CONFIG_PADRAO): { config: ConfigWhatsapp } | { erro: string } {
  const c: ConfigWhatsapp = { ...atual, dias: [...atual.dias], pesquisas: atual.pesquisas.map((p) => ({ ...p })) }
  const i = (typeof entrada === 'object' && entrada !== null ? entrada : {}) as Record<string, unknown>
  for (const k of BOOLEANOS) {
    const v = i[k]
    if (typeof v === 'boolean') c[k] = v
  }
  if (typeof i.hora === 'string') {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(i.hora)) return { erro: 'Hora da ronda inválida: escreve HH:MM (ex.: 10:00).' }
    c.hora = i.hora
  }
  if (Array.isArray(i.dias)) c.dias = [...new Set(i.dias.slice(0, 20).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
  if (i.limite !== undefined) {
    const n = Math.round(Number(i.limite))
    if (!(n >= 0 && n <= 40)) return { erro: 'O limite de leads novas vai de 0 a 40 por dia.' }
    c.limite = n
  }
  if (i.intervaloMin !== undefined || i.intervaloMax !== undefined) {
    const a = Math.round(Number(i.intervaloMin ?? c.intervaloMin))
    const b = Math.round(Number(i.intervaloMax ?? c.intervaloMax))
    if (!(a >= 30 && b >= a && b <= 900)) return { erro: 'Intervalo entre mensagens: mínimo 30 s, máximo 900 s, e o máximo não pode ser menor que o mínimo.' }
    c.intervaloMin = a
    c.intervaloMax = b
  }
  for (const k of ['horaInicio', 'horaFim'] as const) {
    if (i[k] === undefined) continue
    const n = Math.round(Number(i[k]))
    if (!(n >= 0 && n <= 24)) return { erro: 'Horário inválido: usa horas de 0 a 24.' }
    c[k] = n
  }
  if (c.horaFim <= c.horaInicio) return { erro: 'O horário tem de acabar depois de começar.' }
  if (typeof i.calendly === 'string') {
    const u = i.calendly.trim()
    if (u && !/^https:\/\/[^\s"'<>]+$/.test(u)) return { erro: 'O link de marcação tem de começar por https://' }
    c.calendly = u.slice(0, 200)
  }
  if (Array.isArray(i.pesquisas)) {
    c.pesquisas = i.pesquisas
      .slice(0, 100)
      .map((p) => {
        const o = (typeof p === 'object' && p !== null ? p : {}) as Record<string, unknown>
        return { cidade: String(o.cidade ?? '').trim().slice(0, 60), categoria: String(o.categoria ?? '').trim().slice(0, 60) }
      })
      .filter((p) => p.cidade && p.categoria)
      .slice(0, 20)
  }
  return { config: c }
}

export type EstadoLigacao = 'off' | 'starting' | 'qr' | 'ready' | 'error'
export type DirLog = 'in' | 'out' | 'gui' | 'info' | 'erro' | 'ensaio' | 'skip'

export interface EntradaLog {
  at: number
  dir: DirLog
  phone?: string
  nome?: string
  text: string
  reason?: string
  action?: string
}

export interface Passagem {
  id: string
  at: number
  phone: string
  nome: string
  motivo: string
  text: string
}

export interface EstadoAgenda {
  configurado: boolean
  ligado: boolean
  conta: string
  aLigar: boolean
  erro: string
  /** Só o princípio do Client ID (o secret nunca volta ao ecrã). */
  clientId: string
}

export interface SnapshotWhatsapp {
  config: ConfigWhatsapp
  wa: { status: EstadoLigacao; qr: string; me: string; error: string }
  round: { lastRunAt: number; lastStatus: string; enabledAt?: number; running: boolean; done: number; total: number; nextAt: number }
  today: { recebidas: number; enviadas: number; ensaio: number; erros: number; passar: number }
  /** phone = número bonito (+351 …); raw = só dígitos, para as ações. */
  log: Array<EntradaLog & { phone: string; raw: string }>
  handoffs: Array<Passagem & { raw: string }>
  paused: Array<{ phone: string; nome: string; until: number }>
  contactos: number
  optOuts: number
  pool: number
  agenda: EstadoAgenda | null
  version: number
}

export interface ChatDiag {
  nome: string
  phone: string
  crm: string | null
  gravado: boolean
  porLer: number
  recebidaEm: number
  respondida: boolean
  decisao: string
  motivo: string
  bot: boolean
}

export interface VerificacaoNumero {
  phone: string
  onWhatsapp: boolean
  mensagens: number
  ultimaEm: number
  ultimaMinha: boolean
}

export type EventoWhatsapp = { tipo: 'estado'; versao: number }

export interface ApiWhatsapp {
  whatsapp: {
    estado(): Promise<SnapshotWhatsapp>
    config(c: Partial<ConfigWhatsapp>): Promise<SnapshotWhatsapp>
    ligar(): Promise<SnapshotWhatsapp>
    /** logout = true termina também a sessão no telemóvel (o próximo arranque pede QR). */
    desligar(logout?: boolean): Promise<SnapshotWhatsapp>
    /** max: pára depois de enviar este número de mensagens (teste pequeno, 1 a 50). */
    correrRonda(max?: number): Promise<SnapshotWhatsapp>
    pararRonda(): Promise<SnapshotWhatsapp>
    pausarTudo(): Promise<SnapshotWhatsapp>
    pausarConversa(telefone: string, horas?: number): Promise<SnapshotWhatsapp>
    optOut(telefone: string): Promise<SnapshotWhatsapp>
    passagemFeita(id: string): Promise<SnapshotWhatsapp>
    diag(horas?: number): Promise<ChatDiag[]>
    verificar(telefone: string): Promise<VerificacaoNumero>
    enviarManual(telefone: string, texto: string, nome?: string): Promise<{ phone: string }>
    responderAgora(telefone: string, dica?: string): Promise<SnapshotWhatsapp>
    agendaCliente(c: { clientId: string; clientSecret: string }): Promise<SnapshotWhatsapp>
    agendaLigar(): Promise<SnapshotWhatsapp>
    agendaDesligar(): Promise<SnapshotWhatsapp>
    aoEvento(cb: (e: EventoWhatsapp) => void): () => void
  }
}
