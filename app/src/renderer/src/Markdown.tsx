import type { ReactNode } from 'react'
import { blocos, type Inline } from '../../shared/markdown'

const il = (xs: Inline[]): ReactNode[] => xs.map((x, i) => (x.t === 'b' ? <strong key={i}>{x.v}</strong> : x.t === 'i' ? <em key={i}>{x.v}</em> : x.t === 'code' ? <code key={i} className="mono">{x.v}</code> : <span key={i}>{x.v}</span>))

/** Resposta do Copiloto desenhada como texto formatado (nunca HTML cru, nunca ** visiveis). */
export function Markdown({ texto }: { texto: string }) {
  return (
    <>
      {blocos(texto).map((b, i) =>
        b.k === 'h' ? <p key={i} className="md-h"><strong>{il(b.v)}</strong></p>
        : b.k === 'ul' ? <ul key={i} className="md-l">{b.itens.map((x, j) => <li key={j}>{il(x)}</li>)}</ul>
        : b.k === 'ol' ? <ol key={i} className="md-l">{b.itens.map((x, j) => <li key={j}>{il(x)}</li>)}</ol>
        : b.k === 'p' ? <p key={i} className="md-p">{b.linhas.map((l, j) => <span key={j}>{j > 0 && <br />}{il(l)}</span>)}</p>
        : null,
      )}
    </>
  )
}
