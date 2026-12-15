// Estado do fluxo em userData/whatsapp/state.json (nunca no repositório): definições, cada número em que o fluxo
// tocou, o registo e a fila "Passar ao Gui". O ficheiro é não confiável (pode vir do Agent Floor ou ter sido
// mexido à mão): tudo o que se lê passa por limparEstado, com limites.
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { CONFIG_PADRAO, limparConfig, type DirLog, type EntradaLog, type Passagem } from '../../shared/whatsapp'
import type { Candidato, ContactoWa, EstadoFluxo, RefCrm } from './tipos'

export const MAX_LOG = 400
export const MAX_PASSAGENS = 60
export const MAX_CONTACTOS = 20_000
export const MAX_MAPS_VISTOS = 3000
export const MAX_POOL = 200
const MAX_FICHEIRO = 30 * 1024 * 1024
const DIRS: DirLog[] = ['in', 'out', 'gui', 'info', 'erro', 'ensaio', 'skip']

const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')
const TELEFONE = /^\d{8,15}$/

function limparRef(v: unknown): RefCrm | null {
  const o = obj(v)
  return (o.kind === 'cliente' || o.kind === 'lead') && typeof o.id === 'string' && o.id && o.id.length <= 80 ? { kind: o.kind, id: o.id } : null
}

function limparContacto(v: unknown): ContactoWa {
  const o = obj(v)
  const c: ContactoWa = {
    nome: str(o.nome, 200),
    empresa: str(o.empresa, 200),
    touches: Array.isArray(o.touches) ? o.touches.slice(-10).map(num) : [],
    lastOutAt: num(o.lastOutAt),
    lastInAt: num(o.lastInAt),
  }
  if (num(o.pausedUntil)) c.pausedUntil = num(o.pausedUntil)
  if (o.optOut === true) c.optOut = true
  const ref = limparRef(o.ref)
  if (ref) c.ref = ref
  if (num(o.recusas)) c.recusas = Math.min(10, Math.round(num(o.recusas)))
  if (typeof o.contexto === 'string') c.contexto = str(o.contexto, 1000)
  if (typeof o.fonte === 'string') c.fonte = str(o.fonte, 200)
  if (o.noWhatsapp === true) c.noWhatsapp = true
  return c
}

function limparLog(v: unknown): EntradaLog | null {
  const o = obj(v)
  if (!DIRS.includes(o.dir as DirLog)) return null
  const e: EntradaLog = { at: num(o.at), dir: o.dir as DirLog, text: str(o.text, 1000) }
  if (typeof o.phone === 'string' && TELEFONE.test(o.phone)) e.phone = o.phone
  if (typeof o.nome === 'string') e.nome = str(o.nome, 200)
  if (typeof o.reason === 'string') e.reason = str(o.reason, 500)
  if (typeof o.action === 'string') e.action = str(o.action, 20)
  return e
}

function limparPassagem(v: unknown): Passagem | null {
  const o = obj(v)
  if (typeof o.id !== 'string' || !o.id || typeof o.phone !== 'string' || !TELEFONE.test(o.phone)) return null
  return { id: o.id.slice(0, 40), at: num(o.at), phone: o.phone, nome: str(o.nome, 200), motivo: str(o.motivo, 500), text: str(o.text, 500) }
}

function limparCandidato(v: unknown): Candidato | null {
  const o = obj(v)
  if (typeof o.phone !== 'string' || !TELEFONE.test(o.phone)) return null
  const c: Candidato = { phone: o.phone, nome: str(o.nome, 200), empresa: str(o.empresa, 200), contexto: str(o.contexto, 1000), fonte: str(o.fonte, 200) }
  if (typeof o.url === 'string') c.url = str(o.url, 500)
  return c
}

/** Transforma qualquer JSON num estado válido. Partes estragadas ficam vazias; nunca lança. */
export function limparEstado(bruto: unknown): EstadoFluxo {
  const r = obj(bruto)
  const cfg = limparConfig(r.config, CONFIG_PADRAO)
  const contacts: Record<string, ContactoWa> = {}
  let n = 0
  for (const [k, v] of Object.entries(obj(r.contacts))) {
    if (n >= MAX_CONTACTOS) break
    if (!TELEFONE.test(k)) continue
    contacts[k] = limparContacto(v)
    n++
  }
  const round = obj(r.round)
  return {
    config: 'config' in cfg ? cfg.config : { ...CONFIG_PADRAO },
    contacts,
    log: (Array.isArray(r.log) ? r.log.slice(0, MAX_LOG) : []).map(limparLog).filter((x): x is EntradaLog => !!x),
    handoffs: (Array.isArray(r.handoffs) ? r.handoffs.slice(0, MAX_PASSAGENS) : []).map(limparPassagem).filter((x): x is Passagem => !!x),
    round: { lastRunAt: num(round.lastRunAt), lastStatus: str(round.lastStatus, 200), ...(num(round.enabledAt) ? { enabledAt: num(round.enabledAt) } : {}) },
    mapsSeen: (Array.isArray(r.mapsSeen) ? r.mapsSeen.slice(-MAX_MAPS_VISTOS) : []).filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 500)),
    pool: (Array.isArray(r.pool) ? r.pool.slice(-MAX_POOL) : []).map(limparCandidato).filter((x): x is Candidato => !!x),
    waiting: (Array.isArray(r.waiting) ? r.waiting.slice(0, 500) : []).filter((x): x is string => typeof x === 'string' && TELEFONE.test(x)),
  }
}

function lerJson(ficheiro: string): unknown {
  if (statSync(ficheiro).size > MAX_FICHEIRO) throw new Error('ficheiro grande demais')
  return JSON.parse(readFileSync(ficheiro, 'utf8')) as unknown
}

export function carregarEstado(ficheiro: string, log: (m: string) => void = () => undefined): EstadoFluxo {
  let bruto: unknown = {}
  try {
    if (existsSync(ficheiro)) bruto = lerJson(ficheiro)
  } catch (e) {
    log(`WhatsApp: estado ilegível (${e instanceof Error ? e.message : String(e)}), a começar vazio`)
  }
  return limparEstado(bruto)
}

/** Escrita atómica (tmp + rename): um corte de luz a meio nunca deixa o estado estragado. */
export function gravarEstado(estado: EstadoFluxo, ficheiro: string): void {
  mkdirSync(dirname(ficheiro), { recursive: true })
  estado.log = estado.log.slice(0, MAX_LOG)
  estado.handoffs = estado.handoffs.slice(0, MAX_PASSAGENS)
  estado.mapsSeen = estado.mapsSeen.slice(-MAX_MAPS_VISTOS)
  estado.pool = estado.pool.slice(-MAX_POOL)
  const tmp = `${ficheiro}.tmp`
  writeFileSync(tmp, JSON.stringify(estado, null, 1), { encoding: 'utf8', mode: 0o600 })
  renameSync(tmp, ficheiro)
}

/**
 * Importa uma vez o estado do Agent Floor: só se a Ecosystem ainda não tiver o seu. O ficheiro do Agent Floor
 * só é lido. O cliente fica desligado (o Gui liga-o quando quiser, para não haver dois bots no mesmo número).
 */
export function importarDoAgentFloor(origem: string, destino: string, log: (m: string) => void = () => undefined): boolean {
  if (existsSync(destino) || !existsSync(origem)) return false
  try {
    const e = limparEstado(lerJson(origem))
    e.config = { ...e.config, ligado: false }
    gravarEstado(e, destino)
    log(`WhatsApp: estado importado do Agent Floor (${Object.keys(e.contacts).length} contactos)`)
    return true
  } catch (err) {
    log(`WhatsApp: não importei o estado do Agent Floor (${err instanceof Error ? err.message : String(err)})`)
    return false
  }
}
