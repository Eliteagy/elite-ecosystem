// Horas de Lisboa e horas livres para chamadas. Puro, para os testes não dependerem do fuso do PC.

export const TZ = 'Europe/Lisbon'

/** Regras das chamadas: 30 min, 15 min de folga para o resto, 9h-19h, segunda a sexta, pelo menos 2 h de antecedência. */
export const REGRAS_AGENDA = { durMin: 30, folgaMin: 15, horaInicio: 9, horaFim: 19, dias: [1, 2, 3, 4, 5], passoMin: 30, antecedenciaMin: 120 }
export type RegrasAgenda = typeof REGRAS_AGENDA

const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
const DS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

export interface PartesLisboa {
  y: number
  mo: number
  d: number
  h: number
  mi: number
  wd: number
}

export function lisboa(ms: number): PartesLisboa {
  const p: Record<string, string> = {}
  for (const x of fmt.formatToParts(new Date(ms))) p[x.type] = x.value
  return { y: Number(p.year), mo: Number(p.month), d: Number(p.day), h: Number(p.hour), mi: Number(p.minute), wd: DS[p.weekday ?? 'Sun'] ?? 0 }
}

/** Instante de uma hora de relógio em Lisboa. */
export function deLisboa(y: number, mo: number, d: number, h = 0, mi = 0): number {
  let t = Date.UTC(y, mo - 1, d, h, mi)
  for (let i = 0; i < 2; i++) {
    const l = lisboa(t)
    t -= Date.UTC(l.y, l.mo - 1, l.d, l.h, l.mi) - Date.UTC(y, mo - 1, d, h, mi)
  }
  return t
}

const p2 = (n: number): string => String(n).padStart(2, '0')

/** "2026-12-03T10:00" (Lisboa). */
export function isoLocal(ms: number): string {
  const l = lisboa(ms)
  return `${l.y}-${p2(l.mo)}-${p2(l.d)}T${p2(l.h)}:${p2(l.mi)}`
}

/** Instante de "2026-12-03T10:00" lido como hora de Lisboa; null se não for uma data. */
export function lerLocal(s: unknown): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(s ?? '').trim())
  if (!m) return null
  return deLisboa(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]))
}

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
/** "quinta, 3/12, às 10h" / "às 10h30". */
export function rotulo(ms: number): string {
  const l = lisboa(ms)
  return `${DIAS[l.wd]}, ${l.d}/${l.mo}, às ${l.h}h${l.mi ? p2(l.mi) : ''}`
}

export function livreEm(s: number, ocupado: Array<{ start: number; end: number }>, r: RegrasAgenda = REGRAS_AGENDA): boolean {
  const e = s + r.durMin * 60_000
  const f = r.folgaMin * 60_000
  return !ocupado.some((x) => x.start < e + f && x.end > s - f)
}

export function emHorario(s: number, r: RegrasAgenda = REGRAS_AGENDA): boolean {
  const l = lisboa(s)
  const m = l.h * 60 + l.mi
  return r.dias.includes(l.wd) && m >= r.horaInicio * 60 && m + r.durMin <= r.horaFim * 60
}

/** Horas livres entre `de` e `de + dias`, dados os intervalos ocupados. */
export function horasLivres(o: { ocupado?: Array<{ start: number; end: number }>; de: number; dias?: number; regras?: RegrasAgenda; max?: number }): number[] {
  const r = o.regras ?? REGRAS_AGENDA
  const dias = o.dias ?? 5
  const max = o.max ?? 200
  const out: number[] = []
  const cedo = o.de + r.antecedenciaMin * 60_000
  const ini = lisboa(o.de)
  for (let i = 0; i <= dias + 2 && out.length < max; i++) {
    const l = lisboa(deLisboa(ini.y, ini.mo, ini.d + i, 12, 0))
    if (!r.dias.includes(l.wd)) continue
    for (let m = r.horaInicio * 60; m + r.durMin <= r.horaFim * 60; m += r.passoMin) {
      const s = deLisboa(l.y, l.mo, l.d, Math.floor(m / 60), m % 60)
      if (s < cedo) continue
      if (livreEm(s, o.ocupado ?? [], r)) out.push(s)
      if (out.length >= max) break
    }
  }
  return out
}

/** Horas espalhadas por dias diferentes primeiro: o prompt recebe uma lista curta e variada. */
export function escolherVariadas(horas: number[], n = 12): number[] {
  const porDia = new Map<string, number[]>()
  for (const s of horas) {
    const l = lisboa(s)
    const k = `${l.y}-${l.mo}-${l.d}`
    const lista = porDia.get(k) ?? []
    lista.push(s)
    porDia.set(k, lista)
  }
  const out: number[] = []
  const listas = [...porDia.values()]
  for (let i = 0; out.length < n && listas.some((l) => l[i] !== undefined); i++) {
    for (const l of listas) {
      const v = l[i]
      if (v !== undefined && out.length < n) out.push(v)
    }
  }
  return out.sort((a, b) => a - b)
}
