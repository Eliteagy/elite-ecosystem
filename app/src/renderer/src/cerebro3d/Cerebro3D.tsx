import { useEffect, useMemo, useRef, useState } from 'react'
import type { MapaCerebro } from '../../../shared/cerebro'
import { criarCena, FORMAS, LOBOS, procurar, TIPO_NOME, type CenaCerebro, type Forma } from './cena'
import './cerebro3d.css'

/**
 * Cérebro 3D em grande (IAs > Cérebro), igual ao da Elite: todas as skills, agentes, MCP, regras e
 * os instintos do Cérebro como neurónios por lobo. Arrastar roda, roda do rato aproxima, clique num
 * neurónio mostra o que é; duplo clique volta a baloiçar sozinho.
 */

const TOTAIS: [string, string][] = [['skill', 'skills'], ['agente', 'agentes'], ['mcp', 'MCP'], ['regra', 'regras'], ['instinto', 'memórias'], ['projeto', 'projetos']]

function formaGuardada(): Forma {
  try {
    const f = localStorage.getItem('cerebroForma')
    return FORMAS.some((x) => x[0] === f) ? (f as Forma) : 'humano'
  } catch {
    return 'humano'
  }
}

export function Cerebro3D({ mapa, aPensar }: { mapa: MapaCerebro | null; aPensar: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const cena = useRef<CenaCerebro | null>(null)
  const [forma, setForma] = useState<Forma>(formaGuardada)
  const [lobo, setLobo] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [escolhido, setEscolhido] = useState<number>(-1)
  const [semWebgl, setSemWebgl] = useState(false)
  const itens = useMemo(() => mapa?.itens ?? [], [mapa])
  const resultados = useMemo(() => procurar(itens, q), [itens, q])

  useEffect(() => {
    if (!canvas.current || !itens.length) return
    const c = criarCena(canvas.current, itens, { forma: formaGuardada(), aoEscolher: setEscolhido })
    if (!c) {
      setSemWebgl(true)
      return
    }
    cena.current = c
    return () => {
      c.destruir()
      cena.current = null
    }
  }, [itens])

  useEffect(() => cena.current?.setPensar(aPensar), [aPensar, itens])
  useEffect(() => {
    cena.current?.setForma(forma)
    try {
      localStorage.setItem('cerebroForma', forma)
    } catch {
      // sem localStorage a forma fica só nesta sessão
    }
  }, [forma, itens])
  useEffect(() => {
    const c = cena.current
    if (!c) return
    if (q.trim()) {
      const ids = new Set(resultados)
      c.destacar((_it, i) => ids.has(i))
    } else if (lobo) c.destacar((it) => it.l === lobo)
    else if (escolhido >= 0) c.destacar((_it, i) => i === escolhido)
    else c.destacar(null)
  }, [q, resultados, lobo, escolhido, itens])
  useEffect(() => {
    if (q.trim() && resultados.length) setEscolhido(resultados[0]!)
  }, [q, resultados])

  const contagem = useMemo(() => {
    const c: Record<string, number> = {}
    for (const it of itens) c[it.l] = (c[it.l] ?? 0) + 1
    return c
  }, [itens])
  const it = escolhido >= 0 ? itens[escolhido] : undefined
  const n = (x: number): string => x.toLocaleString('pt-PT')

  return (
    <div className="c3d" aria-label={`Cérebro 3D com ${n(itens.length)} neurónios${aPensar ? ', a pensar' : ''}`}>
      <canvas ref={canvas} />
      {semWebgl && <p className="c3d-aviso mut">Este computador não deixou abrir o 3D (WebGL).</p>}
      {!mapa && <p className="c3d-aviso mut"><span className="spin" /> A acordar os neurónios…</p>}
      <aside className="c3d-lado">
        <p className="c3d-sub">{n(itens.length)} neurónios{mapa ? ` · atualizado ${mapa.gerado}` : ''}</p>
        <div className="c3d-tot">
          {TOTAIS.filter(([k]) => mapa?.totais[k]).map(([k, nome]) => (
            <div key={k}><b>{n(mapa!.totais[k]!)}</b><span>{nome}</span></div>
          ))}
        </div>
        <div className="c3d-lobos" role="list">
          {Object.keys(LOBOS).filter((k) => contagem[k]).map((k) => (
            <button key={k} type="button" role="listitem" className={lobo === k ? 'on' : ''} style={{ ['--c' as string]: LOBOS[k]!.cor }} onClick={() => { setLobo(lobo === k ? null : k); setQ('') }}>
              <i />{mapa?.lobos[k] ?? k}<span>{n(contagem[k]!)}</span>
            </button>
          ))}
        </div>
        <label className="c3d-proc">
          <input type="search" aria-label="Procurar no cérebro" placeholder="Procurar: legendas, proposta, seo…" value={q} maxLength={80} onChange={(e) => { setQ(e.target.value); setLobo(null) }} />
        </label>
        {q.trim() && (
          <ol className="c3d-res">
            {resultados.length === 0 && <li className="mut">Nada com isso.</li>}
            {resultados.slice(0, 8).map((i) => (
              <li key={i}><button type="button" onClick={() => setEscolhido(i)}>{itens[i]!.n}<span>{TIPO_NOME[itens[i]!.t] ?? ''}</span></button></li>
            ))}
          </ol>
        )}
      </aside>
      <div className="c3d-formas" role="radiogroup" aria-label="Forma do cérebro">
        {FORMAS.map(([k, nome]) => (
          <button key={k} type="button" role="radio" aria-checked={forma === k} onClick={() => setForma(k)}>{nome}</button>
        ))}
      </div>
      {it && (
        <article className="c3d-card">
          <button type="button" className="c3d-x" aria-label="Fechar" onClick={() => setEscolhido(-1)}>×</button>
          <p className="c3d-kind" style={{ ['--c' as string]: (LOBOS[it.l] ?? LOBOS['outros']!).cor }}>{TIPO_NOME[it.t] ?? it.t} · {mapa?.lobos[it.l] ?? it.l}</p>
          <h3>{it.n}</h3>
          <p>{it.d || 'Sem descrição.'}</p>
          {it.p && <p className="c3d-path">{it.p}</p>}
          <p className="c3d-path">Origem: {it.f}</p>
        </article>
      )}
      <i className="hc tl" /><i className="hc tr" /><i className="hc bl" /><i className="hc br" />
    </div>
  )
}
