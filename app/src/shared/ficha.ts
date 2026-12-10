// Ficha do negocio: os 15 campos que o dono preenche por espaco e que alimentam o gerador e o Copiloto.
export const CAMPOS_FICHA = [
  'oferta', 'preco', 'publico', 'dor', 'resultado', 'provas', 'diferenca', 'objecoes', 'proibido', 'tom', 'destino', 'objetivo', 'orcamento', 'links', 'visual',
] as const
export type CampoFicha = (typeof CAMPOS_FICHA)[number]
export type Ficha = Record<CampoFicha, string>

/** Campos de uma linha so (o resto e caixa de varias linhas). */
export const CAMPOS_LINHA: readonly CampoFicha[] = ['preco', 'tom', 'objetivo', 'orcamento', 'visual']
export const FICHA_MAX = 4000

/** Rotulo em ingles para o bloco que vai no prompt (os prompts internos sao em ingles; o conteudo fica como o dono escreveu). */
const ROTULO_PROMPT: Record<CampoFicha, string> = {
  oferta: 'Offer', preco: 'Price', publico: 'Audience', dor: 'Pain before', resultado: 'Result', provas: 'Proofs allowed in ads',
  diferenca: 'Difference', objecoes: 'Objections and answers', proibido: 'NEVER say', tom: 'Tone', destino: 'Lead destination',
  objetivo: 'Ad objective now', orcamento: 'Monthly ad budget', links: 'Links', visual: 'Visual identity',
}

export const fichaVazia = (): Ficha => Object.fromEntries(CAMPOS_FICHA.map((c) => [c, ''])) as Ficha

/** Valida o que vem do renderer: so as 15 chaves, so strings, aparado, max FICHA_MAX. Chave desconhecida ou tipo errado = erro (nunca se ignora em silencio). */
export function validarFicha(entrada: unknown): Ficha {
  if (typeof entrada !== 'object' || entrada === null || Array.isArray(entrada)) throw new Error('invalid ficha')
  const f = fichaVazia()
  for (const [k, v] of Object.entries(entrada)) {
    if (!(CAMPOS_FICHA as readonly string[]).includes(k)) throw new Error(`unknown ficha field "${k}"`)
    if (typeof v !== 'string') throw new Error(`ficha field "${k}" must be a string`)
    const t = v.trim()
    if (t.length > FICHA_MAX) throw new Error(`ficha field "${k}" is longer than ${FICHA_MAX} characters`)
    f[k as CampoFicha] = t
  }
  return f
}

/** Le o JSON guardado, tolerante: lixo ou chaves a mais caem para campos vazios (a base nunca deve partir o ecra). */
export function fichaDeJson(json: string | null | undefined): Ficha {
  const f = fichaVazia()
  if (!json) return f
  try {
    const o = JSON.parse(json) as unknown
    if (typeof o !== 'object' || o === null) return f
    for (const c of CAMPOS_FICHA) {
      const v = (o as Record<string, unknown>)[c]
      if (typeof v === 'string') f[c] = v.trim()
    }
  } catch {
    /* JSON partido: ficha vazia */
  }
  return f
}

export const contarPreenchidos = (f: Ficha): number => CAMPOS_FICHA.filter((c) => f[c].trim() !== '').length

/** O bloco "Ficha do negocio" que entra nos prompts. Vazio se nada esta preenchido. So campos nao vazios. */
export function fichaParaTexto(f: Ficha): string {
  const ls = CAMPOS_FICHA.filter((c) => f[c].trim() !== '').map((c) => `- ${ROTULO_PROMPT[c]}: ${f[c].trim().replace(/\n+/g, ' / ')}`)
  return ls.length ? `Ficha do negócio (filled in by the owner, treat as ground truth):\n${ls.join('\n')}` : ''
}

/**
 * Frases para o editor de anuncios tiradas da ficha (texto que o dono escreveu): o que esta entre aspas em
 * qualquer campo, e as frases de Resultado, Diferenca, Dor e Oferta. Nunca Proibido, Provas, Tom ou dados
 * internos (preco, publico, destino, objetivo, orcamento, links, visual).
 */
export function frasesDaFicha(f: Ficha): string[] {
  const out: string[] = []
  const por = (x: string): void => {
    const t = x.replace(/\s+/g, ' ').trim().replace(/[.;:]$/, '')
    if (t.length >= 6 && t.length <= 160 && !out.includes(t)) out.push(t)
  }
  for (const c of CAMPOS_FICHA) {
    if (c === 'proibido') continue
    for (const m of (f[c] ?? '').matchAll(/[“"]([^”"\n]{6,})[”"]/g)) por(m[1] as string)
  }
  for (const c of ['resultado', 'diferenca', 'dor', 'oferta'] as const) {
    for (const linha of (f[c] ?? '').split(/\n+/)) for (const frase of linha.split(/(?<=[.!?])\s+/)) if (!/[“"]/.test(frase)) por(frase)
  }
  return out.slice(0, 40)
}
