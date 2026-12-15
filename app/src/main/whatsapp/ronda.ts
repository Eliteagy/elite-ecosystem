// A ronda diária: uma vez por dia (10:00, segunda a sexta por defeito) o fluxo escreve a
//  1. leads com follow-up marcado no CRM (próximo passo de uma chamada de vendas, chamada_lead.proximo_passo_em);
//  2. leads que não responderam: CRM "contactado" sem resposta, e números a quem o fluxo já escreveu.
//     No máximo 3 seguimentos, espaçados 3, 4 e 7 dias (dia 3, 7 e 14), e depois pára;
//  3. até `limite` leads novas (CRM "novo", listas de prospeção, Google Maps).
// Uma ronda perdida (PC desligado às 10:00) corre uma vez quando o PC volta, até 12 horas depois.
// Puro: sem rede. As horas usam o fuso do PC (que está em Lisboa), como no Agent Floor.
import type { ConfigWhatsapp } from '../../shared/whatsapp'
import { RESPONDE_LEAD } from './filtro'
import { ehTelemovelPt, normTelefone } from './telefone'
import type { Candidato, ContactoWa, DadosRonda, RefCrm } from './tipos'

const DIA = 24 * 3600_000
/** Dias de espera depois de cada mensagem que começámos, antes do seguimento seguinte. */
export const INTERVALOS_TOQUE = [3, 4, 7]
export const MAX_TOQUES = INTERVALOS_TOQUE.length + 1
/** Seguimentos de todos os tipos por ronda, além das novas (baixo de propósito: risco de bloqueio). */
export const MAX_SEGUIMENTOS = 15

export interface Trabalho {
  phone: string
  nome: string
  empresa: string
  kind: 'followup' | 'retoque' | 'nova'
  touch: number
  contexto: string
  fonte?: string
  ref: RefCrm | null
}

function horaNoDia(config: ConfigWhatsapp, diaMs: number): number {
  const [h, m] = config.hora.split(':').map(Number)
  const d = new Date(diaMs)
  d.setHours(h ?? 10, m ?? 0, 0, 0)
  return d.getTime()
}

/** A hora de ronda mais recente até `t` (0 se não houver na última semana). */
export function ultimaHora(config: ConfigWhatsapp, t: number): number {
  for (let atras = 0; atras < 8; atras++) {
    const s = horaNoDia(config, t - atras * DIA)
    if (s > t) continue
    if (config.dias.length && !config.dias.includes(new Date(s).getDay())) continue
    return s
  }
  return 0
}

export function proximaHora(config: ConfigWhatsapp, t: number): number {
  for (let frente = 0; frente < 8; frente++) {
    const s = horaNoDia(config, t + frente * DIA)
    if (s <= t) continue
    if (config.dias.length && !config.dias.includes(new Date(s).getDay())) continue
    return s
  }
  return 0
}

/** Se a ronda deve começar agora. `enabledAt` evita uma recuperação instantânea logo depois de ligar. */
export function rondaDevida(config: ConfigWhatsapp, round: { lastRunAt?: number; enabledAt?: number }, t: number): boolean {
  if (!config.ronda) return false
  const s = ultimaHora(config, t)
  return s > 0 && (round.lastRunAt ?? 0) < s && t - s < 12 * 3600_000 && (round.enabledAt ?? 0) <= s + 60_000
}

/** Se um número a quem o fluxo escreveu já merece outro seguimento. */
export function toqueDevido(c: ContactoWa | undefined, t: number): boolean {
  const toques = c?.touches ?? []
  if (!c || !toques.length || toques.length >= MAX_TOQUES) return false
  if (c.optOut || (c.pausedUntil && c.pausedUntil > t)) return false
  const ultimo = toques[toques.length - 1] ?? 0
  // Responderam depois da nossa última mensagem: a conversa está viva, as respostas tratam dela.
  if ((c.lastInAt || 0) > ultimo) return false
  return t - ultimo >= (INTERVALOS_TOQUE[toques.length - 1] ?? 7) * DIA
}

/** As últimas linhas de umas notas, para o prompt. */
export function ultimasNotas(notas: unknown, max = 600): string {
  const s = String(notas ?? '').trim()
  return s.length > max ? s.slice(-max) : s
}

/** Lista de trabalhos da ronda. */
export function planearRonda(o: { contacts: Record<string, ContactoWa>; crm: DadosRonda; candidatos?: Candidato[]; excluir?: Set<string>; config: ConfigWhatsapp; t: number }): Trabalho[] {
  const { contacts, crm, config, t } = o
  const excluir = o.excluir ?? new Set<string>()
  const jobs: Trabalho[] = []
  const tomados = new Set<string>()
  const bloqueado = (phone: string): boolean => {
    const c = contacts[phone]
    return tomados.has(phone) || !!c?.optOut || !!(c?.pausedUntil && c.pausedUntil > t) || !!(c?.lastOutAt && t - c.lastOutAt < 2 * DIA)
  }
  const juntar = (j: Omit<Trabalho, 'phone'> & { phone: string | null }): void => {
    if (!j.phone || bloqueado(j.phone)) return
    tomados.add(j.phone)
    jobs.push({ ...j, phone: j.phone })
  }
  const leadsPorId = new Map(crm.leads.map((l) => [l.id, l]))
  const fimDeHoje = new Date(t).setHours(23, 59, 59, 999)

  // 1. Follow-ups que o Gui deixou depois de uma chamada de vendas.
  for (const ch of crm.chamadas) {
    if (!ch.proximoMs || ch.proximoMs > fimDeHoje || t - ch.proximoMs > 14 * DIA) continue
    const l = leadsPorId.get(ch.leadId)
    if (!l || !RESPONDE_LEAD.has(l.estado)) continue
    const phone = normTelefone(l.telefone)
    juntar({ phone, nome: l.nome, empresa: l.empresa ?? '', kind: 'followup', touch: phone ? (contacts[phone]?.touches ?? []).length : 0, contexto: ch.proximoTexto ?? '', ref: { kind: 'lead', id: l.id } })
  }

  // 2a. Números a quem o fluxo escreveu e que não responderam.
  for (const [phone, c] of Object.entries(contacts)) {
    if (toqueDevido(c, t)) juntar({ phone, nome: c.nome, empresa: c.empresa, kind: 'retoque', touch: c.touches.length, contexto: c.contexto ?? '', ref: c.ref ?? null })
  }
  // 2b. CRM "contactado" a quem o Gui escreveu à mão, ainda sem resposta passados 3 dias.
  for (const cl of crm.clientes) {
    if (cl.status !== 'contactado') continue
    const phone = normTelefone(cl.telefone)
    if (!phone || contacts[phone]?.touches?.length || contacts[phone]?.lastInAt) continue
    if (!cl.updatedMs || t - cl.updatedMs < 3 * DIA || t - cl.updatedMs > 45 * DIA) continue
    juntar({ phone, nome: cl.nome, empresa: cl.empresa ?? '', kind: 'retoque', touch: 1, contexto: ultimasNotas(cl.notas), ref: { kind: 'cliente', id: cl.id } })
  }
  jobs.splice(MAX_SEGUIMENTOS)

  // 3. Leads novas.
  if (config.novas && config.limite > 0) {
    const conhecidos = new Set([...crm.clientes, ...crm.leads].map((r) => normTelefone(r.telefone)).filter((x): x is string => !!x))
    let n = 0
    for (const cl of crm.clientes) {
      if (n >= config.limite) break
      const phone = normTelefone(cl.telefone)
      if (cl.status !== 'novo' || !phone || !ehTelemovelPt(phone) || contacts[phone] || excluir.has(phone)) continue
      const antes = jobs.length
      juntar({ phone, nome: cl.nome, empresa: cl.empresa ?? '', kind: 'nova', touch: 0, contexto: ultimasNotas(cl.notas), ref: { kind: 'cliente', id: cl.id } })
      if (jobs.length > antes) n++
    }
    for (const c of o.candidatos ?? []) {
      if (n >= config.limite) break
      if (!ehTelemovelPt(c.phone) || contacts[c.phone] || conhecidos.has(c.phone) || excluir.has(c.phone)) continue
      const antes = jobs.length
      juntar({ phone: c.phone, nome: c.nome, empresa: c.empresa, kind: 'nova', touch: 0, contexto: c.contexto || '', fonte: c.fonte, ref: null })
      if (jobs.length > antes) n++
    }
  }
  return jobs
}
