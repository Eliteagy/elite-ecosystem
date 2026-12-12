import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { ConfigCerebro, Instinto, MensagemCerebro, ResumoDia } from '../../shared/cerebro'

/**
 * Memória do Cérebro, num só JSON (userData/cerebro/estado.json). Ideia do ECC: o que se aprende vira
 * "instinto" com confiança; repetir sobe a confiança, e só os mais fortes entram no prompt.
 */

export const MAX_INSTINTOS = 200
export const MAX_CONVERSA = 300
export const MAX_RESUMOS = 30
export const INSTINTOS_NO_PROMPT = 40
const MAX_TEXTO_INSTINTO = 300

export interface EstadoCerebro {
  versao: 1
  config: ConfigCerebro
  instintos: Instinto[]
  conversa: MensagemCerebro[]
  resumos: ResumoDia[]
  /** Uma sessão do Claude por dia: a conversa do dia continua com --resume. */
  sessao: { dia: string; id: string | null }
  uso: { dia: string; mensagens: number }
  /** Hora (ms) da última mensagem do WhatsApp já tratada. */
  ultimoWhatsapp: number
}

export const CONFIG_PADRAO: ConfigCerebro = { whatsapp: true, teto: 80, modelo: 'sonnet' }

export const diaDe = (ms: number): string => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function estadoVazio(): EstadoCerebro {
  return { versao: 1, config: { ...CONFIG_PADRAO }, instintos: [], conversa: [], resumos: [], sessao: { dia: '', id: null }, uso: { dia: '', mensagens: 0 }, ultimoWhatsapp: 0 }
}

const ehObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/** Lê o estado; ficheiro em falta ou estragado dá estado vazio (nunca rebenta a app). */
export function lerEstado(ficheiro: string): EstadoCerebro {
  const base = estadoVazio()
  if (!existsSync(ficheiro)) return base
  try {
    const j: unknown = JSON.parse(readFileSync(ficheiro, 'utf8'))
    if (!ehObj(j)) return base
    const c = ehObj(j.config) ? j.config : {}
    return {
      versao: 1,
      config: {
        whatsapp: typeof c.whatsapp === 'boolean' ? c.whatsapp : CONFIG_PADRAO.whatsapp,
        teto: limitarTeto(c.teto),
        modelo: c.modelo === 'opus' ? 'opus' : 'sonnet',
      },
      instintos: Array.isArray(j.instintos) ? (j.instintos as Instinto[]).filter((i) => ehObj(i) && typeof i.texto === 'string').slice(0, MAX_INSTINTOS) : [],
      conversa: Array.isArray(j.conversa) ? (j.conversa as MensagemCerebro[]).filter((m) => ehObj(m) && typeof m.texto === 'string').slice(-MAX_CONVERSA) : [],
      resumos: Array.isArray(j.resumos) ? (j.resumos as ResumoDia[]).filter((r) => ehObj(r) && typeof r.texto === 'string').slice(-MAX_RESUMOS) : [],
      sessao: ehObj(j.sessao) && typeof j.sessao.dia === 'string' ? { dia: j.sessao.dia, id: typeof j.sessao.id === 'string' ? j.sessao.id : null } : base.sessao,
      uso: ehObj(j.uso) && typeof j.uso.dia === 'string' && typeof j.uso.mensagens === 'number' ? { dia: j.uso.dia, mensagens: j.uso.mensagens } : base.uso,
      ultimoWhatsapp: typeof j.ultimoWhatsapp === 'number' ? j.ultimoWhatsapp : 0,
    }
  } catch {
    return base
  }
}

/** Grava por cima de forma atómica (ficheiro temporário + rename). */
export function gravarEstado(ficheiro: string, e: EstadoCerebro): void {
  mkdirSync(dirname(ficheiro), { recursive: true })
  const tmp = `${ficheiro}.tmp`
  writeFileSync(tmp, JSON.stringify(e, null, 1))
  renameSync(tmp, ficheiro)
}

export function limitarTeto(x: unknown): number {
  const n = typeof x === 'number' && Number.isFinite(x) ? Math.round(x) : CONFIG_PADRAO.teto
  return Math.min(500, Math.max(5, n))
}

const normal = (t: string): string =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Junta um instinto: o mesmo texto (sem acentos/pontuação) sobe a confiança; novo entra a 0,5. */
export function juntarInstinto(e: EstadoCerebro, texto: string, agora: number): void {
  const t = texto.trim().replace(/\s+/g, ' ').slice(0, MAX_TEXTO_INSTINTO)
  if (t.length < 4) return
  const n = normal(t)
  const igual = e.instintos.find((i) => normal(i.texto) === n)
  if (igual) {
    igual.confianca = Math.min(0.95, Math.round((igual.confianca + 0.15) * 100) / 100)
    igual.vistoEm = agora
    return
  }
  e.instintos.push({ id: `i${agora.toString(36)}${Math.random().toString(36).slice(2, 6)}`, texto: t, confianca: 0.5, criadoEm: agora, vistoEm: agora })
  if (e.instintos.length > MAX_INSTINTOS) {
    e.instintos.sort((a, b) => b.confianca - a.confianca || b.vistoEm - a.vistoEm)
    e.instintos.length = MAX_INSTINTOS
  }
}

export function apagarInstinto(e: EstadoCerebro, id: string): void {
  e.instintos = e.instintos.filter((i) => i.id !== id)
}

export function registarMensagem(e: EstadoCerebro, m: MensagemCerebro): void {
  e.conversa.push({ ...m, texto: m.texto.slice(0, 8000) })
  if (e.conversa.length > MAX_CONVERSA) e.conversa.splice(0, e.conversa.length - MAX_CONVERSA)
}

/** Mensagens já gastas hoje (o contador reinicia à meia-noite). */
export function usoHoje(e: EstadoCerebro, agora: number): number {
  return e.uso.dia === diaDe(agora) ? e.uso.mensagens : 0
}

export function contarUso(e: EstadoCerebro, agora: number): void {
  const dia = diaDe(agora)
  e.uso = e.uso.dia === dia ? { dia, mensagens: e.uso.mensagens + 1 } : { dia, mensagens: 1 }
}

/**
 * Sessão do dia: se mudou o dia, fecha a anterior com um resumo feito das últimas mensagens dela
 * (sem chamar a IA: não gasta limite) e começa outra.
 */
export function sessaoDoDia(e: EstadoCerebro, agora: number): string | null {
  const dia = diaDe(agora)
  if (e.sessao.dia === dia) return e.sessao.id
  if (e.sessao.dia) {
    const doDia = e.conversa.filter((m) => diaDe(m.em) === e.sessao.dia && !m.erro).slice(-8)
    if (doDia.length && !e.resumos.some((r) => r.dia === e.sessao.dia)) {
      const texto = doDia.map((m) => `${m.de === 'gui' ? 'Gui' : 'Cérebro'}: ${m.texto.replace(/\s+/g, ' ').slice(0, 200)}`).join('\n')
      e.resumos.push({ dia: e.sessao.dia, texto })
      if (e.resumos.length > MAX_RESUMOS) e.resumos.splice(0, e.resumos.length - MAX_RESUMOS)
    }
  }
  e.sessao = { dia, id: null }
  return null
}

/** Texto da memória que entra no prompt: instintos mais fortes e os 3 últimos resumos. */
export function blocoMemoria(e: EstadoCerebro): string {
  const fortes = [...e.instintos].sort((a, b) => b.confianca - a.confianca || b.vistoEm - a.vistoEm).slice(0, INSTINTOS_NO_PROMPT)
  const partes: string[] = []
  if (fortes.length) partes.push('O que já sabes sobre o Gui (confiança entre parênteses):\n' + fortes.map((i) => `- ${i.texto} (${i.confianca.toFixed(2)})`).join('\n'))
  const ult = e.resumos.slice(-3)
  if (ult.length) partes.push('Conversas de dias anteriores:\n' + ult.map((r) => `[${r.dia}]\n${r.texto}`).join('\n'))
  return partes.join('\n\n') || 'Ainda não tens memórias.'
}
