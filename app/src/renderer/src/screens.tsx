import { useEffect, useState } from 'react'
import type { Marca, Prova } from '../../shared/tipos'

export function Empty({ titulo, texto, fase }: { titulo: string; texto: string; fase: string }) {
  return (
    <>
      <span className="phase-badge">{fase.replace(' turns this on.', '')}</span>
      <div className="empty">
        <h3>{titulo}</h3>
        <p>{texto}</p>
        <p style={{ color: 'var(--ink-faint)' }}>{fase}</p>
      </div>
    </>
  )
}

export function Vault({ marca }: { marca: Marca | null }) {
  const [provas, setProvas] = useState<Prova[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    if (!marca) return
    let vivo = true
    setProvas(null)
    window.api
      .provas(marca.id)
      .then((p) => vivo && setProvas(p))
      .catch((x: unknown) => vivo && setErro(x instanceof Error ? x.message : String(x)))
    return () => {
      vivo = false
    }
  }, [marca])

  if (!marca) return <div className="empty"><h3>Pick a brand</h3><p>Choose a brand in the sidebar to see its proofs.</p></div>
  if (erro) return <p className="err" role="alert">Could not load proofs: {erro}</p>
  if (!provas) return <p style={{ color: 'var(--ink-faint)' }}>Loading proofs…</p>
  if (provas.length === 0)
    return (
      <div className="empty">
        <h3>No proofs for {marca.nome} yet</h3>
        <p>Claims, results and client cases that an ad can cite will be listed here once they are verified.</p>
      </div>
    )

  return (
    <>
      <span className="phase-badge">Read-only in Phase 0</span>
      <div className="card" style={{ padding: 0 }}>
        {provas.map((p) => (
          <div key={p.id} className="proof-item">
            <div>
              {p.afirmacao}
              <div className="meta">
                Source: {p.fonte}
                {p.cliente ? ` · Client: ${p.cliente}` : ''}
                {p.nota ? ` · ${p.nota}` : ''}
              </div>
            </div>
            <span className={`pill ${p.estado === 'verificada' ? 'ok' : 'warn'}`}>
              {p.estado === 'verificada' ? 'Verified' : 'Pending'}
            </span>
          </div>
        ))}
      </div>
    </>
  )
}
