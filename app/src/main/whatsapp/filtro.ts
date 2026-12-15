// A quem o bot responde sozinho. Regra do Gui (27/11/2026): só leads do CRM, mais números que ninguém conhece
// (passam a ser uma entrada nova no CRM). Nunca grupos, nunca contactos gravados fora do CRM, nunca clientes
// pagantes nem perdidos/spam, nunca quem pediu para parar, nunca uma conversa onde o Gui está.
import type { ConfigWhatsapp } from '../../shared/whatsapp'
import { ehOptOut } from './regras'
import type { ContactoWa, EntradaCrm } from './tipos'

/** Estados do CRM com quem o bot pode falar. */
export const RESPONDE_CLIENTE = new Set(['novo', 'contactado', 'qualificado'])
export const RESPONDE_LEAD = new Set(['novo', 'contactado', 'reuniao'])
/** Quanto tempo o bot fica calado numa conversa depois de o Gui lá escrever à mão. */
export const TOMADA_MS = 48 * 3600_000

export type Acao = 'ignore' | 'reply' | 'create' | 'optout' | 'handoff'
export interface Decisao {
  action: Acao
  reason: string
}

export function decidirEntrada(o: {
  msg: { isGroup?: boolean; isStatus?: boolean; isMyContact?: boolean; type?: string; body?: string }
  crm: EntradaCrm | null
  contacto: ContactoWa | undefined
  config: ConfigWhatsapp
  agora: number
}): Decisao {
  const { msg, crm, contacto: c, config } = o
  if (msg.isGroup) return { action: 'ignore', reason: 'grupo' }
  if (msg.isStatus) return { action: 'ignore', reason: 'estado' }
  if (c?.optOut) return { action: 'ignore', reason: 'pediu para não escrever' }
  if (c?.pausedUntil && c.pausedUntil > o.agora) return { action: 'ignore', reason: 'o Gui está nesta conversa' }

  let conhecido = false
  if (crm?.kind === 'cliente') {
    if (!RESPONDE_CLIENTE.has(crm.status ?? '')) return { action: 'ignore', reason: `CRM: ${crm.status}` }
    conhecido = true
  } else if (crm?.kind === 'lead') {
    if (!RESPONDE_LEAD.has(crm.estado ?? '')) return { action: 'ignore', reason: `CRM: lead ${crm.estado}` }
    conhecido = true
  } else if (msg.isMyContact) {
    return { action: 'ignore', reason: 'contacto gravado fora do CRM' }
  }

  // Fica registado mesmo com as respostas desligadas, para a ronda nunca mais lhe escrever.
  if (ehOptOut(msg.body)) return { action: 'optout', reason: 'pediu para não escrever' }
  if (!config.respostas) return { action: 'ignore', reason: 'respostas automáticas desligadas' }
  // Autocolantes não pedem resposta. Notas de voz por ouvir, fotos, documentos: o Gui responde, mas só a
  // quem está no CRM (um número desconhecido a mandar uma foto ainda não é uma lead).
  if (msg.type === 'sticker') return { action: 'ignore', reason: 'autocolante' }
  if (msg.type && msg.type !== 'chat') return conhecido ? { action: 'handoff', reason: 'nota de voz, foto ou documento' } : { action: 'ignore', reason: 'número desconhecido sem texto' }
  return conhecido ? { action: 'reply', reason: 'lead do CRM' } : { action: 'create', reason: 'número novo' }
}

const fmtHora = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', hour12: false })

/** Se o bot pode escrever agora (só entre `horaInicio` e `horaFim`, hora de Lisboa). */
export function dentroDeHoras(config: ConfigWhatsapp, t: number): boolean {
  const h = Number(fmtHora.format(new Date(t))) % 24
  return h >= config.horaInicio && h < config.horaFim
}
