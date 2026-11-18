// Mini-markdown do Copiloto: negrito, itálico, código, listas e quebras de linha. Sem HTML: devolve estrutura, o renderer desenha.
export type Inline = { t: 'txt' | 'b' | 'i' | 'code'; v: string }
export type Bloco = { k: 'p'; linhas: Inline[][] } | { k: 'ul' | 'ol'; itens: Inline[][] } | { k: 'h'; v: Inline[] }

export function inline(s: string): Inline[] {
  const out: Inline[] = []
  const re = /\*\*([^*]+)\*\*|`([^`]+)`|(?<![\w*])\*([^*\s][^*]*)\*(?![\w*])/g
  let i = 0
  for (const m of s.matchAll(re)) {
    if (m.index > i) out.push({ t: 'txt', v: s.slice(i, m.index) })
    if (m[1] !== undefined) out.push({ t: 'b', v: m[1] })
    else if (m[2] !== undefined) out.push({ t: 'code', v: m[2] })
    else out.push({ t: 'i', v: m[3] ?? '' })
    i = m.index + m[0].length
  }
  if (i < s.length) out.push({ t: 'txt', v: s.slice(i) })
  return out
}

export function blocos(texto: string): Bloco[] {
  const out: Bloco[] = []
  for (const linha of texto.replace(/\r\n/g, '\n').split('\n')) {
    const ul = /^\s*[-*•]\s+(.*)$/.exec(linha)
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(linha)
    const h = /^\s*#{1,6}\s+(.*)$/.exec(linha)
    const ult = out[out.length - 1]
    if (h) out.push({ k: 'h', v: inline(h[1] ?? '') })
    else if (ul || ol) {
      const k = ul ? 'ul' : 'ol'
      const item = inline((ul ?? ol)![1] ?? '')
      if (ult && ult.k === k) ult.itens.push(item)
      else out.push({ k, itens: [item] })
    } else if (!linha.trim()) {
      out.push({ k: 'p', linhas: [] }) // separador: o proximo texto abre paragrafo novo
    } else if (ult && ult.k === 'p' && ult.linhas.length > 0) ult.linhas.push(inline(linha))
    else if (ult && ult.k === 'p' && ult.linhas.length === 0) ult.linhas.push(inline(linha))
    else out.push({ k: 'p', linhas: [inline(linha)] })
  }
  return out.filter((b) => b.k !== 'p' || b.linhas.length > 0)
}
