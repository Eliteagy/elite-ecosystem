// Fase 3 (criar em pausa) ainda nao existe, mas a barreira existe ja.
// Todo o caminho futuro que ESCREVA na Meta (criar anuncio, exportar) tem de passar o payload por exigirPausado().
// A app nunca liga um anuncio nem mexe em orcamento ou lance: aqui isso e uma excepcao, nao um aviso.

const CAMPO_ORCAMENTO = /budget|bid|spend_cap|cost_cap|roas|daily_|lifetime_|pacing/i
const CAMPO_ESTADO = /status$/i

export class ViolacaoMetaEscrita extends Error {
  constructor(msg: string) {
    super(msg)
    this.name = 'ViolacaoMetaEscrita'
  }
}

function varrer(v: unknown, caminho: string, visto: { estado: number }): void {
  if (typeof v === 'string' && /^\s*[{[]/.test(v)) {
    // payload form-encoded com JSON dentro (campos como targeting/creative): tambem se inspecciona
    let dentro: unknown
    try {
      dentro = JSON.parse(v)
    } catch {
      return // texto normal que so comeca por { ou [
    }
    varrer(dentro, caminho, visto) // fora do try: a violacao nao pode ser engolida
    return
  }
  if (Array.isArray(v)) {
    v.forEach((x, i) => varrer(x, `${caminho}[${i}]`, visto))
    return
  }
  if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      const p = caminho ? `${caminho}.${k}` : k
      if (CAMPO_ORCAMENTO.test(k)) throw new ViolacaoMetaEscrita(`campo de orcamento/lance proibido: ${p}`)
      if (CAMPO_ESTADO.test(k)) {
        if (x !== 'PAUSED') throw new ViolacaoMetaEscrita(`estado tem de ser PAUSED (${p})`)
        visto.estado += 1
      }
      varrer(x, p, visto)
    }
  }
}

/** Devolve o mesmo payload se (e so se) declara estado PAUSED em todo o lado e nao toca em orcamento/lance. */
export function exigirPausado<T>(payload: T): T {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new ViolacaoMetaEscrita('payload invalido')
  const visto = { estado: 0 }
  varrer(payload, '', visto)
  if (visto.estado === 0) throw new ViolacaoMetaEscrita('o payload tem de declarar status PAUSED explicitamente')
  return payload
}
