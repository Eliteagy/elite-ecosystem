import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { pecasPorGravar, type MatrizScript } from '../../shared/scripts'

interface Slide {
  etiqueta: string
  texto: string
  motion: string
  peca: string
}

export type ModoTp = 'variante' | 'checklist'

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v))

export function Teleprompter({
  script,
  modo: modo0,
  gancho0 = 0,
  corpo0 = 0,
  cta0 = 0,
  onSair,
}: {
  script: MatrizScript
  modo: ModoTp
  gancho0?: number
  corpo0?: number
  cta0?: number
  onSair: () => void
}) {
  const [modoLista, setModoLista] = useState<ModoTp>(modo0)
  const [gancho, setGancho] = useState(gancho0)
  const [corpo, setCorpo] = useState(corpo0)
  const [cta, setCta] = useState(cta0)
  const [i, setI] = useState(0)
  const [tam, setTam] = useState(7.5) // em vmin: 7.5 = 67 px num ecra 1440x900
  const [espelho, setEspelho] = useState(false)
  const [notas, setNotas] = useState(true)
  const [modo, setModo] = useState<'slides' | 'scroll'>('slides')
  const [vel, setVel] = useState(60) // px por segundo
  const [pausa, setPausa] = useState(false)
  const rolo = useRef<HTMLDivElement>(null)

  const slides = useMemo<Slide[]>(() => {
    const lista: Slide[] = []
    if (modoLista === 'variante') {
      const g = script.ganchos[gancho]
      const b = script.corpos[corpo]
      const c = script.ctas[cta]
      if (g) lista.push({ etiqueta: g.id, texto: g.texto, motion: g.motion ?? '', peca: g.id })
      if (b) b.blocos.forEach((x, n) => lista.push({ etiqueta: `${b.id} · block ${n + 1}`, texto: x.fala, motion: x.motion, peca: b.id }))
      if (c) lista.push({ etiqueta: c.id, texto: c.texto, motion: c.motion, peca: c.id })
      return lista
    }
    for (const p of pecasPorGravar(script)) {
      if (p.tipo === 'gancho') {
        const g = script.ganchos.find((x) => x.id === p.id)
        if (g) lista.push({ etiqueta: g.id, texto: g.texto, motion: g.motion ?? '', peca: g.id })
      } else if (p.tipo === 'corpo') {
        const b = script.corpos.find((x) => x.id === p.id)
        if (b) b.blocos.forEach((x, n) => lista.push({ etiqueta: `${b.id} · block ${n + 1}`, texto: x.fala, motion: x.motion, peca: b.id }))
      } else {
        const c = script.ctas.find((x) => x.id === p.id)
        if (c) lista.push({ etiqueta: c.id, texto: c.texto, motion: c.motion, peca: c.id })
      }
    }
    return lista
  }, [script, modoLista, gancho, corpo, cta])

  const total = slides.length
  const idx = clamp(i, 0, Math.max(0, total - 1))
  const atual = slides[idx]
  const pecasChecklist = useMemo(() => [...new Set(slides.map((s) => s.peca))], [slides])
  const codigoAtual =
    modoLista === 'variante' ? `${script.ganchos[gancho]?.id ?? '–'} · ${script.corpos[corpo]?.id ?? '–'} · ${script.ctas[cta]?.id ?? '–'}` : 'Lista para gravar'

  const sair = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    onSair()
  }, [onSair])

  useEffect(() => {
    void document.documentElement.requestFullscreen?.().catch(() => undefined)
    return () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    }
  }, [])

  useEffect(() => {
    const k = (e: KeyboardEvent): void => {
      const tecla = e.key
      if (tecla === 'Escape') return sair()
      if (tecla === 'm' || tecla === 'M') return setEspelho((v) => !v)
      if (tecla === 'n' || tecla === 'N') return setNotas((v) => !v)
      if (tecla === 'l' || tecla === 'L') {
        setModoLista((m) => (m === 'variante' ? 'checklist' : 'variante'))
        setI(0)
        return
      }
      if (tecla === 'b' || tecla === 'B') {
        if (modoLista === 'variante' && script.corpos.length) {
          setCorpo((n) => (n + 1) % script.corpos.length)
          setI(0)
        }
        return
      }
      if (tecla === 'c' || tecla === 'C') {
        if (modoLista === 'variante' && script.ctas.length) {
          setCta((n) => (n + 1) % script.ctas.length)
          setI(0)
        }
        return
      }
      if (tecla === 's' || tecla === 'S') {
        setModo((m) => (m === 'slides' ? 'scroll' : 'slides'))
        setPausa(false)
        return
      }
      if (tecla === '+' || tecla === '=') return setTam((t) => clamp(t + 0.5, 3, 14))
      if (tecla === '-' || tecla === '_') return setTam((t) => clamp(t - 0.5, 3, 14))
      if (/^[1-9]$/.test(tecla) && modoLista === 'variante' && Number(tecla) <= script.ganchos.length) {
        setGancho(Number(tecla) - 1)
        setI(0)
        return
      }
      if (modo === 'slides') {
        if (tecla === 'ArrowRight' || tecla === ' ') {
          e.preventDefault()
          setI((n) => clamp(n + 1, 0, total - 1))
        } else if (tecla === 'ArrowLeft') {
          e.preventDefault()
          setI((n) => clamp(n - 1, 0, total - 1))
        }
      } else {
        if (tecla === ' ') {
          e.preventDefault()
          setPausa((p) => !p)
        } else if (tecla === 'ArrowUp') {
          e.preventDefault()
          setVel((v) => clamp(v + 10, 10, 400))
        } else if (tecla === 'ArrowDown') {
          e.preventDefault()
          setVel((v) => clamp(v - 10, 10, 400))
        }
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [modo, modoLista, total, script.ganchos.length, script.corpos.length, script.ctas.length, sair])

  // Auto-scroll continuo: rAF com acumulador (scrollTop arredonda, por isso guarda-se o decimal).
  useEffect(() => {
    if (modo !== 'scroll' || pausa) return
    const el = rolo.current
    if (!el) return
    let raf = 0
    let ultimo = performance.now()
    let pos = el.scrollTop
    const passo = (agora: number): void => {
      pos += ((agora - ultimo) / 1000) * vel
      ultimo = agora
      el.scrollTop = pos
      if (pos < el.scrollHeight - el.clientHeight) raf = requestAnimationFrame(passo)
    }
    raf = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(raf)
  }, [modo, pausa, vel])

  useEffect(() => {
    if (modo === 'scroll' && rolo.current) rolo.current.scrollTop = 0
  }, [modo, gancho, corpo, cta, modoLista])

  const estiloTexto = { fontSize: `${tam}vmin` }
  const grupo = (rotulo: string, ids: string[], ativo: number, escolher: (n: number) => void) => (
    <span className="tp-chips" role="group" aria-label={rotulo}>
      {ids.map((id, n) => (
        <button
          key={id}
          type="button"
          className={n === ativo ? 'on' : ''}
          onClick={() => {
            escolher(n)
            setI(0)
          }}
          aria-label={`${rotulo} ${id}`}
          aria-pressed={n === ativo}
        >
          {id}
        </button>
      ))}
    </span>
  )

  return (
    <div className="tp" role="dialog" aria-modal="true" aria-label="Teleprompter">
      <div className="tp-top">
        {modoLista === 'variante' ? (
          <span className="tp-groups">
            {grupo('Gancho', script.ganchos.map((g) => g.id), gancho, setGancho)}
            {grupo('Corpo', script.corpos.map((b) => b.id), corpo, setCorpo)}
            {grupo('CTA', script.ctas.map((c) => c.id), cta, setCta)}
          </span>
        ) : (
          <span className="tp-chips" role="group" aria-label="Pieces to record">
            {pecasChecklist.map((p) => (
              <button key={p} type="button" className={atual?.peca === p ? 'on' : ''} onClick={() => setI(Math.max(0, slides.findIndex((s) => s.peca === p)))}>
                {p}
              </button>
            ))}
          </span>
        )}
        <span className="tp-count num" aria-live="polite">
          <span className="tp-code">{codigoAtual}</span>
          {modo === 'slides' ? `${total === 0 ? 0 : idx + 1} / ${total}` : pausa ? 'Em pausa' : `A rolar · ${vel} px/s`}
        </span>
      </div>

      {modo === 'slides' ? (
        <div className={`tp-stage ${espelho ? 'mir' : ''}`}>
          {atual ? (
            <>
              <div className="tp-label">{atual.etiqueta}</div>
              <p className="tp-text" style={estiloTexto}>{atual.texto}</p>
              {notas && atual.motion && <p className="tp-motion">{atual.motion}</p>}
            </>
          ) : (
            <>
              <div className="tp-label">Lista para gravar</div>
              <p className="tp-text" style={estiloTexto}>
                {modoLista === 'checklist' ? 'Tudo o que está em teste já foi gravado.' : 'Este guião ainda não tem falas.'}
              </p>
            </>
          )}
        </div>
      ) : (
        <div className={`tp-roll ${espelho ? 'mir' : ''}`} ref={rolo}>
          <div className="tp-roll-in">
            {slides.map((s, n) => (
              <div key={n} className="tp-roll-blk">
                <div className="tp-label">{s.etiqueta}</div>
                <p className="tp-text" style={estiloTexto}>{s.texto}</p>
                {notas && s.motion && <p className="tp-motion">{s.motion}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="tp-keys" aria-hidden="true">
        {modo === 'slides'
          ? `→ / Espaço seguinte · ← anterior · ${modoLista === 'variante' ? '1–9 gancho · B corpo · C CTA · ' : ''}L lista · + / − tamanho · M espelho · N notas · S rolar · Esc sair`
          : 'Espaço pausa · ↑ / ↓ velocidade · L lista · + / − tamanho · M espelho · N notas · S slides · Esc sair'}
      </div>
    </div>
  )
}
