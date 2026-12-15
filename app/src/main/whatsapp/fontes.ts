// De onde vêm leads novas além do CRM: as listas de prospeção em CRM\prospeccao-whatsapp.
//  - leads-*.json  listas em bruto: candidatos a uma primeira mensagem;
//  - fila-*.json   filas já enviadas à mão: esses números nunca recebem mensagem como "nova".
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { ehTelemovelPt, normTelefone } from './telefone'
import type { Candidato } from './tipos'

const MAX_FICHEIROS = 200
const MAX_TAM = 10 * 1024 * 1024
const MAX_POR_LISTA = 5000

type Entrada = Record<string, unknown>

function lerLista(ficheiro: string): Entrada[] {
  try {
    if (statSync(ficheiro).size > MAX_TAM) return []
    const j = JSON.parse(readFileSync(ficheiro, 'utf8')) as unknown
    const arr = Array.isArray(j) ? j : Array.isArray((j as { leads?: unknown })?.leads) ? (j as { leads: unknown[] }).leads : []
    return arr.slice(0, MAX_POR_LISTA).filter((e): e is Entrada => typeof e === 'object' && e !== null)
  } catch {
    return []
  }
}

/** Telemóvel de uma entrada (as listas usam telemovel, telefone, ph ou phone). */
export function telefoneDaEntrada(e: Entrada): string | null {
  for (const k of ['telemovel', 'ph', 'phone', 'telefone', 'whatsapp']) {
    const p = normTelefone(e[k])
    if (p && ehTelemovelPt(p)) return p
  }
  return null
}

const s = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, 300) : '')

/** Linha curta de contexto sobre uma entrada, para o prompt. */
export function contextoDaEntrada(e: Entrada): string {
  const partes: string[] = []
  if (e.categoria || e.tipo) partes.push(`Tipo: ${s(e.categoria) || s(e.tipo)}`)
  if (e.responsavel) partes.push(`Responsável: ${s(e.responsavel)}`)
  if (e.morada) partes.push(`Morada: ${s(e.morada)}`)
  if (e.rating) partes.push(`Google: ${s(e.rating)}★ (${s(e.reviews) || '?'} avaliações)`)
  if (e.site) partes.push(`Site: ${s(e.site)}`)
  if (e.instagram) partes.push(`Instagram: ${s(e.instagram)}`)
  if (e.observacao) partes.push(`Nota: ${s(e.observacao)}`)
  return partes.join(' · ').slice(0, 700)
}

export function lerListas(pasta: string): { candidates: Candidato[]; alreadySent: Set<string> } {
  const candidates: Candidato[] = []
  const alreadySent = new Set<string>()
  if (!existsSync(pasta)) return { candidates, alreadySent }
  let ficheiros: string[]
  try {
    ficheiros = readdirSync(pasta).filter((f) => f.endsWith('.json')).slice(0, MAX_FICHEIROS)
  } catch {
    return { candidates, alreadySent }
  }
  for (const f of ficheiros.filter((x) => x.startsWith('fila-'))) {
    for (const e of lerLista(join(pasta, f))) {
      const p = telefoneDaEntrada(e)
      if (p) alreadySent.add(p)
    }
  }
  const vistos = new Set<string>()
  for (const f of ficheiros.filter((x) => x.startsWith('leads-'))) {
    for (const e of lerLista(join(pasta, f))) {
      const phone = telefoneDaEntrada(e)
      if (!phone || vistos.has(phone) || alreadySent.has(phone)) continue
      vistos.add(phone)
      const nome = (s(e.responsavel) || s(e.nome)).replace(/\s*\(.*?\)\s*/g, ' ').trim()
      candidates.push({ phone, nome: nome || s(e.nome) || 'Sem nome', empresa: s(e.nome), contexto: contextoDaEntrada(e), fonte: `lista ${f}` })
    }
  }
  return { candidates, alreadySent }
}
