import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Layers, MessageCircle, Search, Trash2, X } from 'lucide-react'
import type { Instinto, MapaCerebro } from '../../../shared/cerebro'
import { criarCena, FORMAS, LOBOS, procurar, TIPO_NOME, type CenaCerebro, type Forma } from './cena'
import { paletaDe } from './paleta'
import './cerebro3d.css'

/** Cor de destaque da página (--accent-rgb, Definições → Aparência); muda ao vivo quando o Gui a troca. */
function useCorPagina(): string {
  const ler = (): string => getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim() || '214, 163, 105'
  const [cor, setCor] = useState(ler)
  useEffect(() => {
    const mo = new MutationObserver(() => setCor(ler()))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] })
    return () => mo.disconnect()
  }, [])
  return cor
}

/**
 * Palco do Cérebro 3D (mock E "Constelação", aprovado pelo Gui a 12/12/2026): painel à esquerda com os
 * contadores, os lobos, as memórias e o WhatsApp; o cérebro de partículas ao centro, onde cada ponto de
 * luz é uma skill, agente, MCP, regra ou memória; passar o rato mostra o que é, clicar abre o cartão.
 * Em baixo, o que vier em `children` (a barra de pergunta). Arrastar roda, roda do rato aproxima.
 */

const CHAVE_FORMA = 'cerebroForma.v2'
const CONTADORES: [string, string][] = [['skill', 'skills'], ['agente', 'agentes'], ['mcp', 'MCP'], ['regra', 'regras']]

function formaGuardada(): Forma {
  try {
    const f = localStorage.getItem(CHAVE_FORMA)
    return FORMAS.some((x) => x[0] === f) ? (f as Forma) : 'constelacao'
  } catch {
    return 'constelacao'
  }
}

export interface Cerebro3DProps {
  mapa: MapaCerebro | null
  aPensar: boolean
  instintos: Instinto[]
  onApagarInstinto: (id: string) => void
  whatsapp: { texto: string; ligado: boolean }
  uso: { hoje: number; teto: number }
  /** Canto superior direito (ex.: separadores Cérebro 3D / Conversa). */
  topo?: ReactNode
  /** Fundo ao centro (barra de pergunta e última resposta). */
  children?: ReactNode
}

export function Cerebro3D({ mapa, aPensar, instintos, onApagarInstinto, whatsapp, uso, topo, children }: Cerebro3DProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const corPagina = useCorPagina()
  const paleta = useMemo(() => paletaDe(corPagina), [corPagina])
  const corInicial = useRef(corPagina)
  const marcador = useRef<HTMLDivElement>(null)
  const cena = useRef<CenaCerebro | null>(null)
  const [forma, setForma] = useState<Forma>(formaGuardada)
  const [lobo, setLobo] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [escolhido, setEscolhido] = useState<number>(-1)
  const [pairado, setPairado] = useState<number>(-1)
  const [memorias, setMemorias] = useState(false)
  const [semWebgl, setSemWebgl] = useState(false)
  const itens = useMemo(() => mapa?.itens ?? [], [mapa])
  const resultados = useMemo(() => procurar(itens, q), [itens, q])

  useEffect(() => {
    if (!canvas.current || !itens.length) return
    const c = criarCena(canvas.current, itens, { forma: formaGuardada(), aoEscolher: setEscolhido, aoPairar: setPairado, marcador: marcador.current, cor: corInicial.current })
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
    corInicial.current = corPagina
    cena.current?.setCor(corPagina)
  }, [corPagina, itens])
  useEffect(() => {
    cena.current?.setForma(forma)
    try {
      localStorage.setItem(CHAVE_FORMA, forma)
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
  const pa = pairado >= 0 ? itens[pairado] : undefined
  // pt-PT só agrupa a partir de 5 algarismos; o mock mostra "3 547"
  const n = (x: number): string => String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')
  const cor = (l: string): string => paleta.lobos[l] ?? paleta.lobos['outros']!

  return (
    <div className="c3d" aria-label={`Cérebro 3D com ${n(itens.length)} neurónios${aPensar ? ', a pensar' : ''}`}>
      <canvas ref={canvas} />
      <div ref={marcador} className="c3d-tip" hidden aria-hidden={!pa}>
        <i className="c3d-tip-ponto" />
        <i className="c3d-tip-linha" />
        {pa && <span className="c3d-tip-txt">{pa.n} · {TIPO_NOME[pa.t] ?? pa.t} · {mapa?.lobos[pa.l] ?? pa.l}</span>}
      </div>
      {semWebgl && <p className="c3d-aviso mut">Este computador não deixou abrir o 3D (WebGL).</p>}
      {!mapa && <p className="c3d-aviso mut"><span className="spin" /> A acordar os neurónios…</p>}

      <aside className="c3d-lado">
        <h1>Cérebro</h1>
        <div className="c3d-tiles">
          <div className="c3d-tile"><b>{n(itens.length)}</b><span>neurónios</span></div>
          {CONTADORES.map(([k, nome]) => (
            <div key={k} className="c3d-tile"><b>{n(mapa?.totais[k] ?? 0)}</b><span>{nome}</span></div>
          ))}
        </div>
        <label className="c3d-proc">
          <Search size={13} aria-hidden />
          <input type="search" aria-label="Procurar no cérebro" placeholder="Procurar…" value={q} maxLength={80} onChange={(e) => { setQ(e.target.value); setLobo(null) }} />
        </label>
        {q.trim() ? (
          <ol className="c3d-res">
            {resultados.length === 0 && <li className="mut">Nada com isso.</li>}
            {resultados.slice(0, 8).map((i) => (
              <li key={i}><button type="button" onClick={() => setEscolhido(i)}>{itens[i]!.n}<span>{TIPO_NOME[itens[i]!.t] ?? ''}</span></button></li>
            ))}
          </ol>
        ) : (
          <div className="c3d-lobos" role="list">
            {Object.keys(LOBOS).filter((k) => contagem[k]).map((k) => (
              <button key={k} type="button" role="listitem" className={lobo === k ? 'on' : ''} style={{ ['--c' as string]: cor(k) }} onClick={() => setLobo(lobo === k ? null : k)}>
                <i />{mapa?.lobos[k] ?? k}<span>{n(contagem[k]!)}</span>
              </button>
            ))}
          </div>
        )}
        <div className="c3d-fundo">
          <button type="button" className={`c3d-mem-btn ${memorias ? 'on' : ''}`} onClick={() => setMemorias(!memorias)} aria-expanded={memorias}>
            <Layers size={16} aria-hidden /> Memórias <span>{n(instintos.length)}</span><ChevronRight size={14} aria-hidden />
          </button>
          <div className="c3d-wa">
            <MessageCircle size={20} aria-hidden />
            <div>
              <b><i className={whatsapp.ligado ? 'ok' : ''} />{whatsapp.texto}</b>
              <span>Hoje: {uso.hoje} de {uso.teto} mensagens</span>
            </div>
          </div>
        </div>
      </aside>

      {memorias && (
        <section className="c3d-gaveta" aria-label="Memórias">
          <header><h2>Memórias</h2><button type="button" className="c3d-x" aria-label="Fechar" onClick={() => setMemorias(false)}><X size={15} /></button></header>
          {instintos.length === 0 && <p className="mut small">Ainda não aprendeu nada. Guarda preferências e decisões à medida que falas com ele.</p>}
          <ul>
            {instintos.map((i) => (
              <li key={i.id}>
                <p>{i.texto}</p>
                <div className="c3d-barra"><i style={{ width: `${Math.round(i.confianca * 100)}%` }} /></div>
                <span>{Math.round(i.confianca * 100)} %</span>
                <button type="button" className="c3d-x" aria-label={`Apagar: ${i.texto}`} onClick={() => onApagarInstinto(i.id)}><Trash2 size={13} /></button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="c3d-topo">
        {topo}
        <div className="c3d-formas" role="radiogroup" aria-label="Forma do cérebro">
          {FORMAS.map(([k, nome]) => (
            <button key={k} type="button" role="radio" aria-checked={forma === k} onClick={() => setForma(k)}>{nome}</button>
          ))}
        </div>
      </div>

      {it && (
        <article className="c3d-card">
          <button type="button" className="c3d-x" aria-label="Fechar" onClick={() => setEscolhido(-1)}><X size={15} /></button>
          <p className="c3d-kind" style={{ ['--c' as string]: cor(it.l) }}>{TIPO_NOME[it.t] ?? it.t} · {mapa?.lobos[it.l] ?? it.l}</p>
          <h3>{it.n}</h3>
          <p>{it.d || 'Sem descrição.'}</p>
          {it.p && <p className="c3d-path">{it.p}</p>}
          <p className="c3d-path">Origem: {it.f}</p>
        </article>
      )}

      <div className="c3d-baixo">{children}</div>
    </div>
  )
}
