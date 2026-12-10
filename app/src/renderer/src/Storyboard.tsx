import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Combine, Download, FileText, Film, Shapes, LayoutGrid, Link2, Maximize, Minus, PenLine, Plus, StickyNote, Trash2, Upload, Wand2 } from 'lucide-react'
import {
  arrumar,
  BLOCOS,
  CARTAO_H,
  CARTAO_W,
  NOME_BLOCO,
  PAD_GRUPO,
  TOPO_GRUPO,
  tempo,
  urlFrame,
  type AnaliseVideoStoryboard,
  type Bloco,
  type Plano,
  type ResumoStoryboard,
  type Storyboard as Quadro,
} from '../../shared/storyboard'
import type { Espaco } from '../../shared/tipos'
import './storyboard.css'

interface Props {
  /** Análise vinda da Engenharia reversa ("Abrir storyboard"). */
  analiseInicial: number | null
  onConsumido: () => void
  onRelatorio: () => void
  onGuiao: (tema: string, contexto: string) => void
}

type Vista = { x: number; y: number; k: number }
const ZOOM_MIN = 0.2
const ZOOM_MAX = 2
const dur = (p: Plano): string => `${(p.fim - p.inicio).toFixed(1).replace('.', ',')} s`
const nn = (n: number): string => String(n).padStart(2, '0')
const renumerar = (ps: Plano[]): Plano[] => [...ps].sort((a, b) => a.n - b.n).map((p, i) => ({ ...p, n: i + 1 }))

export function Storyboard({ analiseInicial, onConsumido, onRelatorio, onGuiao }: Props) {
  const [lista, setLista] = useState<ResumoStoryboard[]>([])
  const [abertoId, setAbertoId] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [info, setInfo] = useState('')

  const recarregar = useCallback(async () => setLista(await window.api.storyboard.listar()), [])
  useEffect(() => {
    void recarregar()
    return window.api.storyboard.aoEvento((e) => setLista((l) => (l.some((x) => x.id === e.resumo.id) ? l.map((x) => (x.id === e.resumo.id ? e.resumo : x)) : [e.resumo, ...l])))
  }, [recarregar])

  // "Abrir storyboard" na Engenharia reversa: cria a partir da análise e abre.
  useEffect(() => {
    if (analiseInicial === null) return
    onConsumido()
    window.api.storyboard.deAnalise(analiseInicial).then((r) => setAbertoId(r.id), (e: Error) => setErro(e.message))
  }, [analiseInicial, onConsumido])

  const aviso = (m: string): void => {
    setInfo(m)
    window.setTimeout(() => setInfo((x) => (x === m ? '' : x)), 6000)
  }

  return (
    <div className="sb-pag">
      {abertoId ? (
        <Tabuleiro id={abertoId} resumo={lista.find((x) => x.id === abertoId) ?? null} onVoltar={() => setAbertoId(null)} onRelatorio={onRelatorio} onAbrir={setAbertoId} onGuiao={onGuiao} onErro={setErro} onInfo={aviso} />
      ) : (
        <Inicio lista={lista} onAbrir={setAbertoId} onErro={setErro} onRelatorio={onRelatorio} onApagado={() => void recarregar()} />
      )}
      {(erro || info) && (
        <div className={`sb-toast ${erro ? 'err' : ''}`} role={erro ? 'alert' : 'status'} onClick={() => { setErro(''); setInfo('') }}>
          {erro || info}
        </div>
      )}
    </div>
  )
}

// ── Início: criar e escolher quadros ──────────────────────────────────────────────────────────────

function Separadores({ onRelatorio }: { onRelatorio: () => void }) {
  return (
    <div className="sb-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={false} onClick={onRelatorio}>Relatório</button>
      <button type="button" role="tab" aria-selected className="on">Storyboard</button>
    </div>
  )
}

function Inicio({ lista, onAbrir, onErro, onRelatorio, onApagado }: { lista: ResumoStoryboard[]; onAbrir: (id: string) => void; onErro: (m: string) => void; onRelatorio: () => void; onApagado: () => void }) {
  const [link, setLink] = useState('')
  const [analises, setAnalises] = useState<AnaliseVideoStoryboard[]>([])
  const [anSel, setAnSel] = useState<number | ''>('')
  const [arrastar, setArrastar] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    window.api.storyboard.analises().then(setAnalises).catch(() => {})
  }, [])

  const correr = async (fn: () => Promise<ResumoStoryboard | null>): Promise<void> => {
    setOcupado(true)
    onErro('')
    try {
      const r = await fn()
      if (r) onAbrir(r.id)
    } catch (e) {
      onErro((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setOcupado(false)
    }
  }
  const soltar = (e: React.DragEvent): void => {
    e.preventDefault()
    setArrastar(false)
    const fs = [...e.dataTransfer.files].map((f) => window.api.storyboard.caminhoDe(f)).filter(Boolean)
    if (fs.length) void correr(() => window.api.storyboard.dePlanos(fs, ''))
  }
  const apagar = async (s: ResumoStoryboard): Promise<void> => {
    await window.api.storyboard.apagar(s.id)
    onApagado()
  }

  return (
    <div className="pad wide cnt sb-inicio">
      <header className="tend-h">
        <div>
          <h1>Storyboard</h1>
          <p className="mut">Cola o link de um vídeo ou arrasta os teus planos. Cada plano vira um cartão com a imagem, o tempo, a fala e como foi filmado, num quadro livre como no Figma.</p>
        </div>
        <Separadores onRelatorio={onRelatorio} />
      </header>

      <div className="sb-entradas">
        <section className="card sb-entrada">
          <h3><Link2 size={15} /> A partir de um link</h3>
          <div className="row">
            <input className="inp" placeholder="https://… (reel, TikTok, Short, YouTube)" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && link.trim() && void correr(() => window.api.storyboard.deLink(link.trim()))} aria-label="Link do vídeo" />
            <button type="button" className="btn pri" disabled={!link.trim() || ocupado} onClick={() => void correr(() => window.api.storyboard.deLink(link.trim()))}>Criar storyboard</button>
          </div>
          {analises.length > 0 && (
            <div className="row">
              <select className="inp" value={anSel} onChange={(e) => setAnSel(e.target.value ? Number(e.target.value) : '')} aria-label="Análise de vídeo já feita">
                <option value="">Ou usa uma análise de vídeo já feita…</option>
                {analises.map((a) => (
                  <option key={a.id} value={a.id}>{a.nome}</option>
                ))}
              </select>
              <button type="button" className="btn" disabled={anSel === '' || ocupado} onClick={() => anSel !== '' && void correr(() => window.api.storyboard.deAnalise(anSel))}>Usar</button>
            </div>
          )}
        </section>
        <section
          className={`card sb-entrada sb-drop ${arrastar ? 'on' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setArrastar(true)
          }}
          onDragLeave={() => setArrastar(false)}
          onDrop={soltar}
        >
          <h3><Upload size={15} /> Os teus planos</h3>
          <p className="mut small">Arrasta vídeos ou imagens para aqui, pela ordem do vídeo. Os vídeos longos são cortados em planos sozinhos.</p>
          <button type="button" className="btn" disabled={ocupado} onClick={() => void correr(() => window.api.storyboard.dePlanos(null, ''))}>Escolher ficheiros</button>
        </section>
      </div>

      {lista.length === 0 ? (
        <div className="empty"><h3>Ainda não há storyboards</h3><p>Cola um link em cima para criar o primeiro.</p></div>
      ) : (
        <div className="sb-lista">
          {lista.map((s) => (
            <article key={s.id} className="card sb-item" onClick={() => onAbrir(s.id)} onKeyDown={(e) => e.key === 'Enter' && onAbrir(s.id)} tabIndex={0} role="button" aria-label={`Abrir ${s.nome}`}>
              <div className="sb-item-capa">{s.capa ? <img src={s.capa} alt="" /> : <Film size={22} />}</div>
              <div className="sb-item-t">
                <h4>{s.nome}</h4>
                <span className="mut small">
                  {s.estado === 'a-preparar' ? (<><span className="spin" /> {s.passo}</>) : s.estado === 'erro' ? <span className="sb-erro">Falhou</span> : `${s.nPlanos} planos · ${tempo(s.duracao)}`}
                  {s.para ? ` · para ${s.para}` : ''}
                </span>
              </div>
              <button type="button" className="icobtn" aria-label={`Apagar ${s.nome}`} onClick={(e) => { e.stopPropagation(); void apagar(s) }}><Trash2 size={15} /></button>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Quadro ────────────────────────────────────────────────────────────────────────────────────────

interface PropsTab {
  id: string
  resumo: ResumoStoryboard | null
  onVoltar: () => void
  onRelatorio: () => void
  onAbrir: (id: string) => void
  onGuiao: (tema: string, contexto: string) => void
  onErro: (m: string) => void
  onInfo: (m: string) => void
}

function Tabuleiro({ id, resumo, onVoltar, onRelatorio, onAbrir, onGuiao, onErro, onInfo }: PropsTab) {
  const [q, setQ] = useState<Quadro | null>(null)
  const [sel, setSel] = useState<string[]>([])
  const [vista, setVista] = useState<Vista>({ x: 40, y: 30, k: 0.85 })
  const [menu, setMenu] = useState<'' | 'adaptar' | 'exportar'>('')
  const vp = useRef<HTMLDivElement>(null)
  const sujo = useRef(false)
  const tGuardar = useRef<number | undefined>(undefined)
  const ajustado = useRef(false)

  const carregar = useCallback(async () => {
    const s = await window.api.storyboard.abrir(id)
    if (s) setQ(s)
  }, [id])
  useEffect(() => {
    ajustado.current = false
    setSel([])
    void carregar()
  }, [carregar])
  // Enquanto prepara, cada passo recarrega; depois só se não houver edições por gravar.
  useEffect(() => {
    if (!resumo || sujo.current) return
    if (!q || q.estado !== 'pronto' || resumo.estado !== q.estado || resumo.passo !== q.passo) void carregar()
  }, [resumo?.passo, resumo?.estado]) // eslint-disable-line react-hooks/exhaustive-deps

  const mudar = (fn: (s: Quadro) => Quadro): void => {
    setQ((s) => {
      if (!s) return s
      const n = fn(s)
      sujo.current = true
      window.clearTimeout(tGuardar.current)
      tGuardar.current = window.setTimeout(() => {
        void window.api.storyboard.guardar(n).finally(() => (sujo.current = false))
      }, 450)
      return n
    })
  }
  useEffect(() => () => window.clearTimeout(tGuardar.current), [])

  const planos = useMemo(() => (q ? [...q.planos].sort((a, b) => a.n - b.n) : []), [q])
  const atual = sel.length === 1 ? (planos.find((p) => p.id === sel[0]) ?? null) : null

  // ── vista: ajustar, centrar, zoom ──
  const limites = useMemo(() => {
    const xs = planos.map((p) => p.x)
    const ys = planos.map((p) => p.y)
    if (!xs.length) return { x0: 0, y0: 0, x1: 800, y1: 500 }
    return { x0: Math.min(...xs) - PAD_GRUPO, y0: Math.min(...ys) - TOPO_GRUPO, x1: Math.max(...xs) + CARTAO_W + PAD_GRUPO, y1: Math.max(...ys) + CARTAO_H + PAD_GRUPO }
  }, [planos])
  const ajustar = useCallback(() => {
    const el = vp.current
    if (!el) return
    const w = el.clientWidth
    const h = el.clientHeight
    const k = Math.max(ZOOM_MIN, Math.min(1, (w - 60) / (limites.x1 - limites.x0), (h - 60) / (limites.y1 - limites.y0)))
    setVista({ k, x: (w - (limites.x1 - limites.x0) * k) / 2 - limites.x0 * k, y: 30 - limites.y0 * k })
  }, [limites])
  useEffect(() => {
    if (!ajustado.current && planos.length && vp.current) {
      ajustado.current = true
      ajustar()
    }
  }, [planos.length, ajustar])
  const centrar = (p: Plano): void => {
    const el = vp.current
    if (!el) return
    setVista((v) => ({ ...v, x: el.clientWidth / 2 - (p.x + CARTAO_W / 2) * v.k, y: el.clientHeight / 2 - (p.y + CARTAO_H / 2) * v.k }))
  }
  const zoomEm = (fator: number, cx?: number, cy?: number): void => {
    const el = vp.current
    if (!el) return
    const px = cx ?? el.clientWidth / 2
    const py = cy ?? el.clientHeight / 2
    setVista((v) => {
      const k = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, v.k * fator))
      return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k }
    })
  }
  // Roda: Ctrl/pinça = zoom no cursor; sem Ctrl = deslocar.
  useEffect(() => {
    const el = vp.current
    if (!el) return
    const h = (e: WheelEvent): void => {
      if ((e.target as HTMLElement).closest('textarea')) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) zoomEm(Math.exp(-e.deltaY * 0.0022), e.clientX - r.left, e.clientY - r.top)
      else setVista((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }))
    }
    el.addEventListener('wheel', h, { passive: false })
    return () => el.removeEventListener('wheel', h)
  }, [q !== null]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── arrastar: fundo = deslocar; cartão = mover os selecionados ──
  const gesto = useRef<{ tipo: 'pan' | 'mover'; x: number; y: number; ids: string[]; moveu: boolean } | null>(null)
  const naoArrasta = (t: EventTarget): boolean => !!(t as HTMLElement).closest('textarea, input, button, select')
  const baixoFundo = (e: RPointerEvent): void => {
    if (e.button !== 0 && e.button !== 1) return
    if (naoArrasta(e.target)) return
    gesto.current = { tipo: 'pan', x: e.clientX, y: e.clientY, ids: [], moveu: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const baixoCartao = (e: RPointerEvent, pid: string): void => {
    if (e.button !== 0 || naoArrasta(e.target)) return
    e.stopPropagation()
    let ids = sel
    if (e.shiftKey) ids = sel.includes(pid) ? sel.filter((x) => x !== pid) : [...sel, pid]
    else if (!sel.includes(pid)) ids = [pid]
    setSel(ids)
    gesto.current = { tipo: 'mover', x: e.clientX, y: e.clientY, ids, moveu: false }
    vp.current?.setPointerCapture(e.pointerId)
  }
  const mover = (e: RPointerEvent): void => {
    const g = gesto.current
    if (!g) return
    const dx = e.clientX - g.x
    const dy = e.clientY - g.y
    if (!g.moveu && Math.abs(dx) + Math.abs(dy) < 3) return
    g.moveu = true
    g.x = e.clientX
    g.y = e.clientY
    if (g.tipo === 'pan') setVista((v) => ({ ...v, x: v.x + dx, y: v.y + dy }))
    else setQ((s) => (s ? { ...s, planos: s.planos.map((p) => (g.ids.includes(p.id) ? { ...p, x: p.x + dx / vista.k, y: p.y + dy / vista.k } : p)), notas: s.notas.map((n) => (g.ids.includes(n.id) ? { ...n, x: n.x + dx / vista.k, y: n.y + dy / vista.k } : n)) } : s))
  }
  const cima = (): void => {
    const g = gesto.current
    gesto.current = null
    if (!g) return
    if (g.tipo === 'pan' && !g.moveu) setSel([])
    if (g.tipo === 'mover' && g.moveu) mudar((s) => s)
  }

  // ── edição ──
  const editarPlano = (pid: string, m: Partial<Plano>): void => mudar((s) => ({ ...s, planos: s.planos.map((p) => (p.id === pid ? { ...p, ...m } : p)) }))
  const apagarSel = (): void => {
    if (!sel.length) return
    mudar((s) => ({ ...s, planos: renumerar(s.planos.filter((p) => !sel.includes(p.id))), notas: s.notas.filter((n) => !sel.includes(n.id)) }))
    setSel([])
  }
  const moverOrdem = (p: Plano, d: -1 | 1): void => {
    const viz = planos.find((x) => x.n === p.n + d)
    if (!viz) return
    mudar((s) => ({ ...s, planos: s.planos.map((x) => (x.id === p.id ? { ...x, n: viz.n, x: viz.x, y: viz.y } : x.id === viz.id ? { ...x, n: p.n, x: p.x, y: p.y } : x)) }))
  }
  const juntar = (p: Plano): void => {
    const seg = planos.find((x) => x.n === p.n + 1)
    if (!seg) return
    const frames = [p.frames[0], p.frames[1] ?? p.frames[0], seg.frames[seg.frames.length - 1]].filter((f): f is string => !!f)
    mudar((s) => ({
      ...s,
      planos: renumerar(
        s.planos
          .filter((x) => x.id !== seg.id)
          .map((x) => (x.id === p.id ? { ...x, fim: seg.fim, frames: [...new Set(frames)].slice(0, 3), fala: [p.fala, seg.fala].filter(Boolean).join(' '), textoEcra: [p.textoEcra, seg.textoEcra].filter(Boolean).join(' / ') } : x)),
      ),
    }))
  }
  const centroMundo = (): { x: number; y: number } => {
    const el = vp.current
    return { x: ((el?.clientWidth ?? 800) / 2 - vista.x) / vista.k - CARTAO_W / 2, y: ((el?.clientHeight ?? 500) / 2 - vista.y) / vista.k - CARTAO_H / 2 }
  }
  const novoPlano = (): void => {
    if (!q) return
    const c = centroMundo()
    const ult = planos[planos.length - 1]
    const p: Plano = { id: `p-${Date.now().toString(36)}`, n: planos.length + 1, inicio: ult?.fim ?? 0, fim: (ult?.fim ?? 0) + 2, frames: [], fala: '', textoEcra: '', plano: '', movimento: '', luz: '', som: '', filmar: '', nota: '', bloco: 'meio', x: c.x, y: c.y }
    mudar((s) => ({ ...s, planos: [...s.planos, p] }))
    setSel([p.id])
  }
  const novaNota = (): void => {
    const c = centroMundo()
    const n = { id: `n-${Date.now().toString(36)}`, texto: '', x: c.x, y: c.y }
    mudar((s) => ({ ...s, notas: [...s.notas, n] }))
  }

  useEffect(() => {
    const h = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select')) return
      if (e.key === 'Delete' || e.key === 'Backspace') apagarSel()
      else if (e.key === 'Escape') setSel([])
      else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && atual) {
        const v = planos.find((x) => x.n === atual.n + (e.key === 'ArrowRight' ? 1 : -1))
        if (v) {
          setSel([v.id])
          centrar(v)
        }
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  // ── exportar e adaptar ──
  const exportar = async (f: 'png' | 'pdf'): Promise<void> => {
    setMenu('')
    try {
      const r = await window.api.storyboard.exportar(id, f)
      if (r) onInfo(`Exportado: ${r}`)
    } catch (e) {
      onErro((e as Error).message)
    }
  }
  const paraGuiao = async (): Promise<void> => {
    setMenu('')
    if (!q) return
    const texto = await window.api.storyboard.textoGuiao(id)
    void navigator.clipboard.writeText(texto).catch(() => {})
    const p1 = planos[0]
    const estrutura = BLOCOS.map((b) => {
      const ps = planos.filter((p) => p.bloco === b)
      return ps.length ? `${NOME_BLOCO[b]}: ${ps.length} planos, ${ps.reduce((t, p) => t + p.fim - p.inicio, 0).toFixed(0)} s` : ''
    })
      .filter(Boolean)
      .join(' · ')
    onGuiao(`Guião com a estrutura do storyboard "${q.nome}"${p1?.fala ? `. Hook de referência: "${p1.fala}"` : ''}`.slice(0, 400), `Storyboard de ${planos.length} planos (${Math.round(q.duracao)} s). ${estrutura}`.slice(0, 600))
  }
  const paraFigma = async (): Promise<void> => {
    setMenu('')
    try {
      const pasta = await window.api.storyboard.paraFigma(id)
      const pedido = `Cria um ficheiro FigJam com o storyboard desta pasta: ${pasta} (lê board.json e PEDIDO-FIGMA.md)`
      void navigator.clipboard.writeText(pedido).catch(() => {})
      onInfo('Pasta pronta para o Figma. O pedido para o Claude ficou copiado: cola-o numa conversa com o Figma ligado.')
    } catch (e) {
      onErro((e as Error).message)
    }
  }

  if (!q) return <div className="pad"><p className="mut"><span className="spin" /> A abrir…</p></div>

  const preparar = q.estado === 'a-preparar'
  const adaptado = q.origem === 'adaptado'

  return (
    <div className="sb-tab">
      <header className="sb-topo">
        <div className="sb-titulo">
          <button type="button" className="icobtn" aria-label="Voltar aos storyboards" onClick={onVoltar}><ArrowLeft size={17} /></button>
          <div>
            <input className="sb-nome" value={q.nome} onChange={(e) => mudar((s) => ({ ...s, nome: e.target.value }))} aria-label="Nome do storyboard" disabled={preparar} />
            <span className="mut small">
              {tempo(q.duracao)} · {planos.length} planos{q.para ? ` · para ${q.para}` : ''}
              {preparar && <> · <span className="spin" /> {q.passo}</>}
              {q.estado === 'erro' && <span className="sb-erro"> · {q.erro}</span>}
              {q.estado === 'pronto' && q.passo && q.passo !== 'Pronto' && ` · ${q.passo}`}
            </span>
          </div>
        </div>
        <Separadores onRelatorio={onRelatorio} />
        <div className="sb-acoes">
          <button type="button" className="btn sm" onClick={novoPlano} disabled={preparar} title="Plano vazio no centro do quadro"><Plus size={14} /> Plano</button>
          <button type="button" className="btn sm" onClick={novaNota} disabled={preparar}><StickyNote size={14} /> Nota</button>
          <button type="button" className="btn sm" onClick={() => { mudar((s) => ({ ...s, planos: arrumar(s.planos) })); window.setTimeout(ajustar, 30) }} disabled={preparar} title="Arrumar por Hook / Desenvolvimento / CTA"><LayoutGrid size={14} /> Arrumar</button>
          <div className="sb-menu-w">
            <button type="button" className="btn pri sm" disabled={q.estado !== 'pronto' || !planos.length} onClick={() => setMenu(menu === 'adaptar' ? '' : 'adaptar')}><Wand2 size={14} /> Adaptar para… <ChevronDown size={13} /></button>
            {menu === 'adaptar' && <Adaptar id={id} onFeito={(r) => { setMenu(''); onAbrir(r.id) }} onErro={onErro} />}
          </div>
          <div className="sb-menu-w">
            <button type="button" className="btn sm" disabled={!planos.length || preparar} onClick={() => setMenu(menu === 'exportar' ? '' : 'exportar')}><Download size={14} /> Exportar <ChevronDown size={13} /></button>
            {menu === 'exportar' && (
              <div className="sb-menu" role="menu">
                <button type="button" role="menuitem" onClick={() => void exportar('png')}><Download size={14} /> Imagem PNG</button>
                <button type="button" role="menuitem" onClick={() => void exportar('pdf')}><FileText size={14} /> PDF</button>
                <button type="button" role="menuitem" onClick={() => void paraGuiao()}><PenLine size={14} /> Para Guiões</button>
                <button type="button" role="menuitem" onClick={() => void paraFigma()}><Shapes size={14} /> Para o Figma</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="sb-corpo">
        <aside className="sb-esq" aria-label="Planos">
          <div className="sb-esq-h">Planos ({planos.length})</div>
          <ol>
            {planos.map((p) => (
              <li key={p.id}>
                <button type="button" className={sel.includes(p.id) ? 'on' : ''} onClick={() => { setSel([p.id]); centrar(p) }}>
                  <span className="sb-n">{nn(p.n)}</span>
                  <span className="sb-mini">{p.frames.length ? <img src={urlFrame(q.id, p.frames[1] ?? p.frames[0]!)} alt="" loading="lazy" /> : null}</span>
                  <span className="sb-esq-t">
                    <b>P{nn(p.n)} · {tempo(p.inicio)}</b>
                    <span>{p.fala || p.filmar || p.textoEcra || '—'}</span>
                  </span>
                  <span className="sb-dur">{dur(p)}</span>
                </button>
              </li>
            ))}
          </ol>
        </aside>

        <div className="sb-canvas" ref={vp} onPointerDown={baixoFundo} onPointerMove={mover} onPointerUp={cima} onPointerCancel={cima} style={{ backgroundPosition: `${vista.x}px ${vista.y}px`, backgroundSize: `${22 * vista.k}px ${22 * vista.k}px` }}>
          <div className="sb-mundo" style={{ transform: `translate(${vista.x}px, ${vista.y}px) scale(${vista.k})` }}>
            <Grupos planos={planos} />
            <Setas planos={planos} />
            {planos.map((p) => (
              <Cartao key={p.id} quadro={q.id} p={p} sel={sel.includes(p.id)} adaptado={adaptado} onDown={(e) => baixoCartao(e, p.id)} />
            ))}
            {q.notas.map((n) => (
              <div key={n.id} className={`sb-nota ${sel.includes(n.id) ? 'sel' : ''}`} style={{ left: n.x, top: n.y }} onPointerDown={(e) => baixoCartao(e, n.id)}>
                <textarea value={n.texto} placeholder="Nota…" onChange={(e) => mudar((s) => ({ ...s, notas: s.notas.map((x) => (x.id === n.id ? { ...x, texto: e.target.value } : x)) }))} aria-label="Nota" />
              </div>
            ))}
          </div>
          {preparar && planos.length === 0 && (
            <div className="sb-prep"><span className="spin" /> {q.passo}<span className="mut small">Um reel de 30–60 s demora 1 a 3 minutos.</span></div>
          )}
          {q.estado === 'erro' && planos.length === 0 && <div className="sb-prep sb-erro">{q.erro}</div>}
          <Minimapa planos={planos} vista={vista} vp={vp.current} limites={limites} onIr={(x, y) => setVista((v) => ({ ...v, x, y }))} />
          <div className="sb-zoom">
            <button type="button" aria-label="Afastar" onClick={() => zoomEm(1 / 1.2)}><Minus size={14} /></button>
            <span className="num">{Math.round(vista.k * 100)}%</span>
            <button type="button" aria-label="Aproximar" onClick={() => zoomEm(1.2)}><Plus size={14} /></button>
            <button type="button" aria-label="Ajustar ao ecrã" onClick={ajustar}><Maximize size={13} /></button>
          </div>
        </div>

        <aside className="sb-dir" aria-label="Detalhe do plano">
          {atual ? (
            <Detalhe q={q} p={atual} total={planos.length} adaptado={adaptado} onEditar={(m) => editarPlano(atual.id, m)} onIr={(d) => { const v = planos.find((x) => x.n === atual.n + d); if (v) { setSel([v.id]); centrar(v) } }} onMover={(d) => moverOrdem(atual, d)} onJuntar={() => juntar(atual)} onApagar={apagarSel} />
          ) : (
            <div className="sb-dir-vazio">
              <h3>{sel.length > 1 ? `${sel.length} selecionados` : 'Nenhum plano escolhido'}</h3>
              {sel.length > 1 ? (
                <button type="button" className="btn sm" onClick={apagarSel}><Trash2 size={14} /> Apagar selecionados</button>
              ) : (
                <ul className="mut small">
                  <li>Clica num cartão para ver e editar o plano.</li>
                  <li>Arrasta o fundo para andar; Ctrl + roda para zoom.</li>
                  <li>Shift + clique escolhe vários; Delete apaga.</li>
                  <li>Setas ← → passam de plano.</li>
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

// ── Peças do quadro ──────────────────────────────────────────────────────────────────────────────

function Cartao({ quadro, p, sel, adaptado, onDown }: { quadro: string; p: Plano; sel: boolean; adaptado: boolean; onDown: (e: RPointerEvent) => void }) {
  const [fi, setFi] = useState<number | null>(null)
  const f = p.frames[fi ?? (p.frames.length > 1 ? 1 : 0)]
  const chips = [p.plano, p.movimento, p.luz, p.som].filter(Boolean)
  const texto = adaptado ? p.fala || p.filmar : p.fala
  return (
    <div className={`sb-cartao ${sel ? 'sel' : ''}`} style={{ left: p.x, top: p.y, width: CARTAO_W, height: CARTAO_H }} onPointerDown={onDown}>
      <div
        className="sb-img"
        onMouseMove={(e) => {
          if (p.frames.length < 2) return
          const r = e.currentTarget.getBoundingClientRect()
          setFi(Math.min(p.frames.length - 1, Math.floor(((e.clientX - r.left) / r.width) * p.frames.length)))
        }}
        onMouseLeave={() => setFi(null)}
      >
        {f ? <img src={urlFrame(quadro, f)} alt="" draggable={false} /> : <span className="sb-img-vazia"><Film size={20} /></span>}
        {adaptado && f && <span className="sb-ref">Referência</span>}
      </div>
      <div className="sb-cartao-t">
        <b>P{nn(p.n)} · {tempo(p.inicio)} · {dur(p)}</b>
        {texto ? <p className="sb-fala">“{texto}”</p> : <p className="sb-fala mut">Sem fala</p>}
        {adaptado && p.filmar && p.fala && <p className="sb-filmar">{p.filmar}</p>}
        <div className="sb-chips">
          {chips.slice(0, 4).map((c, i) => (
            <span key={i}>{c}</span>
          ))}
        </div>
      </div>
    </div>
  )
}

function Grupos({ planos }: { planos: Plano[] }) {
  return (
    <>
      {BLOCOS.map((b: Bloco) => {
        const ps = planos.filter((p) => p.bloco === b)
        if (!ps.length) return null
        const x0 = Math.min(...ps.map((p) => p.x)) - PAD_GRUPO
        const y0 = Math.min(...ps.map((p) => p.y)) - TOPO_GRUPO
        const x1 = Math.max(...ps.map((p) => p.x)) + CARTAO_W + PAD_GRUPO
        const y1 = Math.max(...ps.map((p) => p.y)) + CARTAO_H + PAD_GRUPO
        const s = ps.reduce((t, p) => t + p.fim - p.inicio, 0)
        return (
          <div key={b} className={`sb-grupo g-${b}`} style={{ left: x0, top: y0, width: x1 - x0, height: y1 - y0 }}>
            <span>{NOME_BLOCO[b]}<em>{ps.length} {ps.length === 1 ? 'plano' : 'planos'} · {s.toFixed(1).replace('.', ',')} s</em></span>
          </div>
        )
      })}
    </>
  )
}

function Setas({ planos }: { planos: Plano[] }) {
  if (planos.length < 2) return null
  const xs = planos.map((p) => p.x)
  const ys = planos.map((p) => p.y)
  const ox = Math.min(...xs) - 200
  const oy = Math.min(...ys) - 200
  const w = Math.max(...xs) + CARTAO_W + 400 - ox
  const h = Math.max(...ys) + CARTAO_H + 400 - oy
  const caminhos: string[] = []
  for (let i = 0; i < planos.length - 1; i++) {
    const a = planos[i]!
    const b = planos[i + 1]!
    const ax = a.x + CARTAO_W - ox
    const ay = a.y + CARTAO_H / 2 - oy
    const bx = b.x - ox
    const by = b.y + CARTAO_H / 2 - oy
    if (bx > ax + 8 && Math.abs(by - ay) < 40) caminhos.push(`M${ax + 6},${ay} L${bx - 8},${by}`)
    else {
      // mudança de linha ou de bloco: curva por baixo do cartão
      const ax2 = a.x + CARTAO_W / 2 - ox
      const ay2 = a.y + CARTAO_H - oy
      const bx2 = b.x + CARTAO_W / 2 - ox
      const by2 = b.y - oy
      const m = (ay2 + by2) / 2
      caminhos.push(`M${ax2},${ay2 + 4} C${ax2},${m} ${bx2},${m} ${bx2},${by2 - 8}`)
    }
  }
  return (
    <svg className="sb-setas" style={{ left: ox, top: oy }} width={w} height={h} aria-hidden>
      <defs>
        <marker id="sb-ponta" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,1 L8,5 L0,9" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </marker>
      </defs>
      {caminhos.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="currentColor" strokeWidth="1.4" markerEnd="url(#sb-ponta)" />
      ))}
    </svg>
  )
}

function Minimapa({ planos, vista, vp, limites, onIr }: { planos: Plano[]; vista: Vista; vp: HTMLDivElement | null; limites: { x0: number; y0: number; x1: number; y1: number }; onIr: (x: number, y: number) => void }) {
  if (!planos.length || !vp) return null
  const W = 170
  const H = 104
  const lw = limites.x1 - limites.x0
  const lh = limites.y1 - limites.y0
  const e = Math.min(W / lw, H / lh)
  const ox = (W - lw * e) / 2
  const oy = (H - lh * e) / 2
  const vx = (-vista.x / vista.k - limites.x0) * e + ox
  const vy = (-vista.y / vista.k - limites.y0) * e + oy
  const vw = (vp.clientWidth / vista.k) * e
  const vh = (vp.clientHeight / vista.k) * e
  return (
    <div
      className="sb-minimapa"
      style={{ width: W, height: H }}
      onPointerDown={(ev) => {
        ev.stopPropagation()
        const r = ev.currentTarget.getBoundingClientRect()
        const wx = (ev.clientX - r.left - ox) / e + limites.x0
        const wy = (ev.clientY - r.top - oy) / e + limites.y0
        onIr(vp.clientWidth / 2 - wx * vista.k, vp.clientHeight / 2 - wy * vista.k)
      }}
    >
      {planos.map((p) => (
        <span key={p.id} className={`g-${p.bloco}`} style={{ left: (p.x - limites.x0) * e + ox, top: (p.y - limites.y0) * e + oy, width: CARTAO_W * e, height: CARTAO_H * e }} />
      ))}
      <i style={{ left: vx, top: vy, width: vw, height: vh }} />
    </div>
  )
}

function Detalhe({ q, p, total, adaptado, onEditar, onIr, onMover, onJuntar, onApagar }: { q: Quadro; p: Plano; total: number; adaptado: boolean; onEditar: (m: Partial<Plano>) => void; onIr: (d: -1 | 1) => void; onMover: (d: -1 | 1) => void; onJuntar: () => void; onApagar: () => void }) {
  const campo = (rot: string, k: 'textoEcra' | 'plano' | 'movimento' | 'luz' | 'som') => (
    <label className="sb-campo">
      <span>{rot}</span>
      <input className="inp" value={p[k]} onChange={(e) => onEditar({ [k]: e.target.value })} />
    </label>
  )
  const nomes = ['início', 'meio', 'fim']
  const ts = p.frames.length === 3 ? [p.inicio, (p.inicio + p.fim) / 2, p.fim] : [(p.inicio + p.fim) / 2]
  return (
    <div className="sb-det">
      <div className="sb-det-h">
        <h3>P{nn(p.n)} · {tempo(p.inicio)} · {dur(p)}</h3>
        <div className="row">
          <button type="button" className="icobtn" aria-label="Plano anterior" disabled={p.n <= 1} onClick={() => onIr(-1)}><ChevronLeft size={16} /></button>
          <button type="button" className="icobtn" aria-label="Plano seguinte" disabled={p.n >= total} onClick={() => onIr(1)}><ChevronRight size={16} /></button>
        </div>
      </div>
      {p.frames.length > 0 && (
        <>
          <span className="mut small">Frames ({p.frames.length === 3 ? 'início · meio · fim' : 'meio'}){adaptado ? ' · da referência' : ''}</span>
          <div className={`sb-frames n${p.frames.length}`}>
            {p.frames.map((f, i) => (
              <figure key={f}>
                <img src={urlFrame(q.id, f)} alt={`Frame ${p.frames.length === 3 ? nomes[i] : 'do meio'}`} />
                <figcaption className="num">{tempo(ts[i] ?? p.inicio)}</figcaption>
              </figure>
            ))}
          </div>
        </>
      )}
      <label className="sb-campo">
        <span>Fala</span>
        <textarea className="inp" rows={3} value={p.fala} onChange={(e) => onEditar({ fala: e.target.value })} />
      </label>
      {(adaptado || p.filmar) && (
        <label className="sb-campo">
          <span>O que filmar</span>
          <textarea className="inp" rows={2} value={p.filmar} onChange={(e) => onEditar({ filmar: e.target.value })} />
        </label>
      )}
      {campo('Texto no ecrã', 'textoEcra')}
      {campo('Plano', 'plano')}
      {campo('Movimento', 'movimento')}
      {campo('Luz', 'luz')}
      {campo('Som', 'som')}
      <label className="sb-campo">
        <span>Bloco</span>
        <select className="inp" value={p.bloco} onChange={(e) => onEditar({ bloco: e.target.value as Bloco })}>
          {BLOCOS.map((b) => (
            <option key={b} value={b}>{NOME_BLOCO[b]}</option>
          ))}
        </select>
      </label>
      <label className="sb-campo">
        <span>Nota</span>
        <textarea className="inp" rows={2} value={p.nota} onChange={(e) => onEditar({ nota: e.target.value })} />
      </label>
      <div className="sb-det-acoes">
        <button type="button" className="btn sm" disabled={p.n <= 1} onClick={() => onMover(-1)}><ChevronLeft size={14} /> Mover</button>
        <button type="button" className="btn sm" disabled={p.n >= total} onClick={() => onMover(1)}>Mover <ChevronRight size={14} /></button>
        <button type="button" className="btn sm" disabled={p.n >= total} onClick={onJuntar} title="Juntar com o plano seguinte"><Combine size={14} /> Juntar</button>
        <button type="button" className="btn sm" onClick={onApagar}><Trash2 size={14} /> Apagar</button>
      </div>
    </div>
  )
}

function Adaptar({ id, onFeito, onErro }: { id: string; onFeito: (r: ResumoStoryboard) => void; onErro: (m: string) => void }) {
  const [espacos, setEspacos] = useState<Espaco[]>([])
  const [para, setPara] = useState('')
  const [outro, setOutro] = useState('')
  const [briefing, setBriefing] = useState('')
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    window.api.espacos().then(setEspacos).catch(() => {})
  }, [])
  const opcoes = [...new Set(['Gui (@goldrajch_)', 'Elite Agency', ...espacos.map((e) => e.nome)])]
  const quem = para === '__outro' ? outro.trim() : para
  const gerar = async (): Promise<void> => {
    setOcupado(true)
    try {
      onFeito(await window.api.storyboard.adaptar(id, quem, briefing))
    } catch (e) {
      onErro((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
      setOcupado(false)
    }
  }
  return (
    <div className="sb-menu sb-adaptar" role="dialog" aria-label="Adaptar para">
      <span className="mut small">Para quem é a nova versão?</span>
      <div className="sb-opcoes">
        {opcoes.map((o) => (
          <button key={o} type="button" className={`chip-btn ${para === o ? 'on' : ''}`} onClick={() => setPara(o)}>{o}</button>
        ))}
        <button type="button" className={`chip-btn ${para === '__outro' ? 'on' : ''}`} onClick={() => setPara('__outro')}>Outro…</button>
      </div>
      {para === '__outro' && <input className="inp" autoFocus placeholder="Nome e nicho (ex.: Marisa, consultora em Cascais)" value={outro} onChange={(e) => setOutro(e.target.value)} />}
      <textarea className="inp" rows={3} placeholder="Briefing (opcional): tema, imóvel, oferta, tom…" value={briefing} onChange={(e) => setBriefing(e.target.value)} />
      <button type="button" className="btn pri sm" disabled={!quem || ocupado} onClick={() => void gerar()}>{ocupado ? <><span className="spin" /> A criar…</> : <><Wand2 size={14} /> Criar versão adaptada</>}</button>
      <span className="mut small">Abre ao lado como um storyboard novo; a referência fica igual.</span>
    </div>
  )
}
