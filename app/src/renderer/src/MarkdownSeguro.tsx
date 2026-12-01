import { Fragment, type ReactNode } from 'react'

/**
 * Markdown mínimo e seguro (sem innerHTML): títulos, listas, tabelas simples, citações, código,
 * **negrito**, *itálico*, `código` e links https (abrem fora da app, no browser).
 */

function inline(t: string, k: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^)\s]+)\)|https?:\/\/[^\s)<>\]]+|\*[^*\s][^*]*\*)/g
  let ult = 0
  let i = 0
  for (const m of t.matchAll(re)) {
    if (m.index! > ult) out.push(t.slice(ult, m.index))
    const s = m[0]
    const key = `${k}-${i++}`
    if (s.startsWith('**')) out.push(<b key={key}>{s.slice(2, -2)}</b>)
    else if (s.startsWith('`')) out.push(<code key={key}>{s.slice(1, -1)}</code>)
    else if (s.startsWith('[')) {
      const txt = s.slice(1, s.indexOf(']'))
      out.push(<a key={key} href={m[2]} target="_blank" rel="noreferrer">{txt}</a>)
    } else if (s.startsWith('http')) {
      const u = s.replace(/[.,;:!?]+$/, '')
      out.push(<a key={key} href={u} target="_blank" rel="noreferrer">{u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)}</a>)
      if (u.length < s.length) out.push(s.slice(u.length))
    } else out.push(<i key={key}>{s.slice(1, -1)}</i>)
    ult = m.index! + s.length
  }
  if (ult < t.length) out.push(t.slice(ult))
  return out
}

export function MarkdownSeguro({ texto }: { texto: string }) {
  const linhas = texto.replace(/\r/g, '').split('\n')
  const blocos: ReactNode[] = []
  let i = 0
  while (i < linhas.length) {
    const l = linhas[i]!
    const k = `b${i}`
    if (/^```/.test(l)) {
      const fim = linhas.findIndex((x, j) => j > i && /^```/.test(x))
      const ate = fim < 0 ? linhas.length : fim
      blocos.push(<pre key={k}><code>{linhas.slice(i + 1, ate).join('\n')}</code></pre>)
      i = ate + 1
      continue
    }
    const h = l.match(/^(#{1,4})\s+(.*)/)
    if (h) {
      const n = h[1]!.length
      blocos.push(n <= 2 ? <h3 key={k}>{inline(h[2]!, k)}</h3> : <h4 key={k}>{inline(h[2]!, k)}</h4>)
      i++
      continue
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows: string[][] = []
      while (i < linhas.length && /^\s*\|.*\|\s*$/.test(linhas[i]!)) {
        const cel = linhas[i]!.trim().slice(1, -1).split('|').map((c) => c.trim())
        if (!cel.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cel)
        i++
      }
      blocos.push(
        <div key={k} className="md-tbl"><table><tbody>{rows.map((r, ri) => <tr key={ri}>{r.map((c, ci) => (ri === 0 ? <th key={ci}>{inline(c, `${k}${ri}${ci}`)}</th> : <td key={ci}>{inline(c, `${k}${ri}${ci}`)}</td>))}</tr>)}</tbody></table></div>,
      )
      continue
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      const ord = /^\s*\d+[.)]/.test(l)
      const itens: string[] = []
      while (i < linhas.length && /^\s*([-*•]|\d+[.)])\s+/.test(linhas[i]!)) {
        itens.push(linhas[i]!.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))
        i++
      }
      const li = itens.map((x, j) => <li key={j}>{inline(x, `${k}${j}`)}</li>)
      blocos.push(ord ? <ol key={k}>{li}</ol> : <ul key={k}>{li}</ul>)
      continue
    }
    if (/^>\s?/.test(l)) {
      blocos.push(<blockquote key={k}>{inline(l.replace(/^>\s?/, ''), k)}</blockquote>)
      i++
      continue
    }
    if (/^\s*(---+|\*\*\*+)\s*$/.test(l)) {
      blocos.push(<hr key={k} />)
      i++
      continue
    }
    if (!l.trim()) {
      i++
      continue
    }
    const par: string[] = []
    while (i < linhas.length && linhas[i]!.trim() && !/^(#{1,4}\s|```|>|\s*([-*•]|\d+[.)])\s+|\s*\|)/.test(linhas[i]!)) {
      par.push(linhas[i]!)
      i++
    }
    blocos.push(<p key={k}>{par.map((x, j) => <Fragment key={j}>{j > 0 && <br />}{inline(x, `${k}${j}`)}</Fragment>)}</p>)
  }
  return <div className="md">{blocos}</div>
}
