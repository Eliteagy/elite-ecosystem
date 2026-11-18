import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CamposCriativo, Criativo, EstadoCriativo, FiltroCriativo, FormatoCriativo, ValorCampo } from '../../shared/tipos'
import { camposPorOmissao, DIMENSOES, fotosUsadas, medirLayout, MODELOS, modeloPorId, type Campo, type Modelo } from '../../shared/criativos/templates'

// Referencias: grelha de cartoes com miniatura + selo de estado (Optimizer/Teads library); editor com pre-visualizacao 1:1
// ao vivo e formulario ao lado (Adobe Creative Studio); mudar o formato reflui o mesmo texto (Coinis).
const msg = (x: unknown): string => (x instanceof Error ? x.message : String(x))
const ESTADOS: EstadoCriativo[] = ['draft', 'ready', 'live', 'paused']
const NICHOS: Record<string, string> = { vet: 'Niche A', oficinas: 'Niche B', oticas: 'Niche C', fisio: 'Niche D', ginasios: 'Niche E', seguros: 'Niche F' }
export const nomeNicho = (n: string): string => NICHOS[n] ?? n

// ---- fotos (cache de data URIs por largura) ----
const cacheFotos = new Map<string, string>()
export function useFotos(nomes: string[], largura: number): Record<string, string> {
  const chave = nomes.join('|')
  const [, forcar] = useState(0)
  useEffect(() => {
    const falta = nomes.filter((n) => n && !cacheFotos.has(`${n}@${largura}`))
    if (!falta.length) return
    let vivo = true
    window.api.criativos
      .fotos(falta, largura)
      .then((r) => {
        for (const [n, u] of Object.entries(r)) cacheFotos.set(`${n}@${largura}`, u)
        if (vivo) forcar((x) => x + 1)
      })
      .catch(() => undefined)
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, largura])
  return Object.fromEntries(nomes.filter((n) => cacheFotos.has(`${n}@${largura}`)).map((n) => [n, cacheFotos.get(`${n}@${largura}`) as string]))
}

/** Pre-visualizacao AO VIVO: o mesmo HTML do export, a 1080 de largura, reduzido por escala. */
export function Previa({ modelo, campos, formato, fotoLargura = 720, aMedir }: { modelo: Modelo; campos: CamposCriativo; formato: FormatoCriativo; fotoLargura?: number; aMedir?: (p: string[]) => void }) {
  const caixa = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(400)
  const fotos = useFotos(fotosUsadas(modelo, campos), fotoLargura)
  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const html = useMemo(() => modelo.render(campos, { formato, fotos }), [modelo, campos, formato, fotos])
  const { h } = DIMENSOES[formato]
  const k = w / 1080
  const medir = (f: HTMLIFrameElement): void => {
    if (!aMedir) return
    const doc = f.contentDocument
    if (!doc) return
    void doc.fonts.ready.then(() => {
      try {
        aMedir(medirLayout(doc))
      } catch (e) {
        aMedir([`measure failed: ${msg(e)}`])
      }
    })
  }
  return (
    <div ref={caixa} className="cr-prev" style={{ height: h * k }}>
      <iframe title="Creative preview" srcDoc={html} sandbox="allow-same-origin" tabIndex={-1} style={{ width: 1080, height: h, transform: `scale(${k})` }} onLoad={(e) => medir(e.currentTarget)} />
    </div>
  )
}

// ================================================================= Library
export function Criativos({ espacoId, abrirId = null }: { espacoId: number | null; abrirId?: number | null }) {
  const [lista, setLista] = useState<Criativo[] | null>(null)
  const [aberto, setAberto] = useState<number | null>(abrirId)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [fNicho, setFNicho] = useState('')
  const [fEstilo, setFEstilo] = useState('')
  const [fFormato, setFFormato] = useState('')
  const [fEstado, setFEstado] = useState('')

  const carregar = useCallback(() => {
    if (espacoId === null) return
    window.api.criativos.list(espacoId).then(setLista).catch((x: unknown) => setErro(msg(x)))
  }, [espacoId])
  useEffect(() => {
    setAberto(abrirId)
    setLista(null)
    carregar()
  }, [carregar, abrirId])

  if (aberto !== null && espacoId !== null)
    return <Editor id={aberto} espacoId={espacoId} onVoltar={() => { setAberto(null); carregar() }} />

  const nichos = [...new Set((lista ?? []).map((c) => c.nicho))]
  const vis = (lista ?? []).filter((c) => (!fNicho || c.nicho === fNicho) && (!fEstilo || c.modelo === fEstilo) && (!fFormato || c.formato === fFormato) && (!fEstado || c.estado === fEstado))

  const duplicar = async (c: Criativo): Promise<void> => {
    try {
      const n = await window.api.criativos.duplicate(c.id)
      if (n) setAviso(`Created ${n.codigo}`)
      carregar()
    } catch (x) {
      setErro(msg(x))
    }
  }
  const exportar = async (c: Criativo): Promise<void> => {
    setAviso(`Exporting ${c.codigo}...`)
    try {
      const r = await window.api.criativos.exportarPng(c.id)
      setAviso(r.ok ? `Exported ${c.codigo} to ${r.caminho ?? ''}` : `${c.codigo}: ${r.erro ?? 'export failed'}`)
      carregar()
    } catch (x) {
      setErro(msg(x))
    }
  }
  const viva = async (c: Criativo): Promise<void> => {
    await window.api.criativos.setEstado(c.id, c.estado === 'live' ? 'paused' : 'live')
    carregar()
  }

  return (
    <div className="cr-wrap">
      <div className="cr-filtros" role="group" aria-label="Filters">
        <Sel nome="Niche" v={fNicho} set={setFNicho} ops={nichos.map((n) => [n, nomeNicho(n)])} />
        <Sel nome="Style" v={fEstilo} set={setFEstilo} ops={MODELOS.map((m) => [m.id, m.nome])} />
        <Sel nome="Format" v={fFormato} set={setFFormato} ops={[['feed', 'Feed 1080x1350'], ['story', 'Story 1080x1920']]} />
        <Sel nome="State" v={fEstado} set={setFEstado} ops={ESTADOS.map((e) => [e, e])} />
        <span className="muted cr-count">{lista ? `${vis.length} of ${lista.length}` : 'Loading...'}</span>
      </div>
      {erro && <p className="err" role="alert">{erro}</p>}
      {aviso && <p className="hint" role="status">{aviso}</p>}
      <div className="cr-grid">
        {vis.map((c) => {
          const m = modeloPorId(c.modelo)
          return (
            <article key={c.id} className="cr-card">
              <button type="button" className="cr-thumb" onClick={() => setAberto(c.id)} aria-label={`Edit ${c.codigo}`}>
                {m ? <Previa modelo={m} campos={c.campos} formato={c.formato} fotoLargura={360} /> : <p className="err">Unknown style</p>}
              </button>
              <div className="cr-meta">
                <b className="mono">{c.codigo}</b>
                <span className={`pill ${c.estado === 'live' ? 'ok' : c.estado === 'paused' ? 'stop' : c.estado === 'ready' ? 'info' : 'mute'}`}>{c.estado}</span>
              </div>
              <div className="muted cr-sub">{m?.nome ?? c.modelo} · {c.formato}{c.pngPath ? ' · exported' : ''}</div>
              <div className="cr-acts">
                <button type="button" className="btn sm" onClick={() => setAberto(c.id)}>Edit</button>
                <button type="button" className="btn sm" onClick={() => void duplicar(c)}>Duplicate</button>
                <button type="button" className="btn sm" onClick={() => void exportar(c)}>Export PNG</button>
                <button type="button" className="btn sm" onClick={() => void viva(c)}>{c.estado === 'live' ? 'Pause' : 'Mark live'}</button>
                <button type="button" className="btn sm" onClick={() => void window.api.criativos.abrirPasta(c.id)}>Open folder</button>
              </div>
            </article>
          )
        })}
      </div>
      {lista && vis.length === 0 && <p className="hint">No creatives match these filters.</p>}
    </div>
  )
}

function Sel({ nome, v, set, ops }: { nome: string; v: string; set: (x: string) => void; ops: string[][] }) {
  return (
    <label className="fld cr-sel">
      <span className="lbl">{nome}</span>
      <select className="inp" value={v} onChange={(e) => set(e.target.value)}>
        <option value="">All</option>
        {ops.map(([a, b]) => (
          <option key={a} value={a}>{b}</option>
        ))}
      </select>
    </label>
  )
}

// ================================================================= Editor
function Editor({ id, espacoId, onVoltar }: { id: number; espacoId: number; onVoltar: () => void }) {
  const [c, setC] = useState<Criativo | null>(null)
  const [campos, setCampos] = useState<CamposCriativo>({})
  const [formato, setFormato] = useState<FormatoCriativo>('feed')
  const [codigo, setCodigo] = useState('')
  const [estado, setEstado] = useState<EstadoCriativo>('draft')
  const [notas, setNotas] = useState('')
  const [modeloId, setModeloId] = useState('')
  const [sujo, setSujo] = useState(false)
  const [filtro, setFiltro] = useState<FiltroCriativo | null>(null)
  const [layout, setLayout] = useState<string[]>([])
  const [info, setInfo] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [fotosLista, setFotosLista] = useState<string[]>([])

  useEffect(() => {
    window.api.criativos.get(id).then((x) => {
      if (!x) return
      setC(x); setCampos(x.campos); setFormato(x.formato); setCodigo(x.codigo); setEstado(x.estado); setNotas(x.notas); setModeloId(x.modelo); setSujo(false)
    }).catch((e: unknown) => setErro(msg(e)))
    window.api.criativos.listarFotos().then(setFotosLista).catch(() => undefined)
  }, [id])

  const modelo = modeloPorId(modeloId)
  const completos = useMemo(() => (modelo ? { ...camposPorOmissao(modelo), ...campos } : campos), [modelo, campos])

  // filtro PT-PT ao vivo (pausa de 250 ms)
  useEffect(() => {
    if (!modelo) return
    const t = setTimeout(() => {
      window.api.criativos.filtrar(espacoId, modelo.id, completos).then(setFiltro).catch((e: unknown) => setErro(msg(e)))
    }, 250)
    return () => clearTimeout(t)
  }, [modelo, completos, espacoId])

  const mudar = (campo: string, v: ValorCampo): void => {
    setCampos((o) => ({ ...o, [campo]: v }))
    setSujo(true)
  }
  const guardar = async (): Promise<Criativo | null> => {
    if (!c) return null
    try {
      const g = await window.api.criativos.save({ id: c.id, espacoId: c.espacoId, nicho: c.nicho, codigo, modelo: modeloId, formato, campos: completos, estado, notas })
      setC(g); setSujo(false); setInfo('Saved')
      return g
    } catch (e) {
      setErro(msg(e))
      return null
    }
  }
  const exportar = async (): Promise<void> => {
    setInfo('Exporting...'); setErro(null)
    const g = await guardar()
    if (!g) return
    try {
      const r = await window.api.criativos.exportarPng(g.id)
      if (r.filtro) setFiltro(r.filtro)
      setInfo(r.ok ? `Exported to ${r.caminho ?? ''}${r.transbordo?.length ? ` (layout warnings: ${r.transbordo.length})` : ''}` : (r.erro ?? 'Export failed'))
    } catch (e) {
      setErro(msg(e))
    }
  }

  if (!c || !modelo) return <div className="cr-wrap">{erro ? <p className="err">{erro}</p> : <p className="hint">Loading...</p>}</div>
  const bloqueado = filtro?.bloqueado ?? false
  const entradas = Object.entries(filtro?.campos ?? {}).filter(([, f]) => f.bloqueios.length || f.avisos.length || f.exclamacoes > 1)

  return (
    <div className="cr-wrap">
      <div className="cr-bar">
        <button type="button" className="btn" onClick={onVoltar}>Back to library</button>
        <h2 className="cr-h">{modelo.nome}</h2>
        <div className="cr-bar-r">
          <button type="button" className="btn" disabled={!sujo} onClick={() => void guardar()}>Save</button>
          <button type="button" className="btn pri" disabled={bloqueado} title={bloqueado ? 'Blocked by the PT-PT filter. Fix the red fields first.' : 'Save and export the PNG'} onClick={() => void exportar()}>
            Export PNG
          </button>
        </div>
      </div>
      {(info || erro) && <p className={erro ? 'err' : 'hint'} role="status">{erro ?? info}</p>}
      {bloqueado && <p className="err" role="alert">Export is blocked: the PT-PT filter found a blocking rule. Fix the red fields.</p>}

      <div className="cr-ed">
        <div className="cr-form card">
          <div className="fgrid2">
            <label className="fld"><span className="lbl">Code (Meta ad name)</span><input className="inp mono" value={codigo} onChange={(e) => { setCodigo(e.target.value); setSujo(true) }} /></label>
            <label className="fld"><span className="lbl">State</span>
              <select className="inp" value={estado} onChange={(e) => { setEstado(e.target.value as EstadoCriativo); setSujo(true) }}>{ESTADOS.map((s) => <option key={s}>{s}</option>)}</select>
            </label>
          </div>
          <div className="cr-seg" role="group" aria-label="Format">
            {(['feed', 'story'] as const).map((f) => (
              <button key={f} type="button" className={formato === f ? 'on' : ''} aria-pressed={formato === f} onClick={() => { setFormato(f); setSujo(true) }}>
                {f === 'feed' ? 'Feed 1080x1350' : 'Story 1080x1920'}
              </button>
            ))}
          </div>
          {modelo.campos.map((f) => (
            <FieldEd key={f.id} f={f} v={completos[f.id] ?? ''} onChange={(v) => mudar(f.id, v)} fotos={fotosLista} bloqueado={!!filtro?.campos[f.id]?.bloqueado} />
          ))}
          <label className="fld"><span className="lbl">Notes</span><textarea className="inp" rows={2} value={notas} onChange={(e) => { setNotas(e.target.value); setSujo(true) }} /></label>
          <p className="hint">Markup: **bold** · ==yellow highlight== · [[black chip]] · {'{{accent colour}}'}</p>
        </div>

        <div className="cr-right">
          <div className="card cr-previa">
            <Previa modelo={modelo} campos={completos} formato={formato} aMedir={setLayout} />
            <p className={layout.length ? 'err' : 'hint'}>{layout.length ? `Layout: ${layout.length} problem(s), e.g. ${layout[0]}` : 'Layout: nothing cut or overflowing.'}</p>
          </div>
          <div className="card cr-filtro" aria-live="polite">
            <div className="card-h"><h3>PT-PT filter</h3><span className={`pill ${bloqueado ? 'stop' : entradas.length ? 'warn' : 'ok'}`}>{bloqueado ? 'blocked' : entradas.length ? 'warnings' : 'clean'}</span></div>
            {entradas.length === 0 && <p className="hint">No rule fired on any text field.</p>}
            {entradas.map(([k, r]) => (
              <div key={k} className="cr-regra">
                <b>{r.rotulo}</b>
                {r.bloqueios.map((b) => <p key={b.id} className="cr-bl"><span className="pill stop">block</span> {b.porque}{b.trocar ? <> Try: <b>{b.trocar}</b></> : null}</p>)}
                {r.exclamacoes > 1 && <p className="cr-bl"><span className="pill stop">block</span> Too many exclamation marks ({r.exclamacoes}).</p>}
                {r.avisos.map((b) => <p key={b.id} className="cr-av"><span className="pill warn">warn</span> {b.porque}{b.trocar ? <> Try: <b>{b.trocar}</b></> : null}</p>)}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function FieldEd({ f, v, onChange, fotos, bloqueado }: { f: Campo; v: ValorCampo; onChange: (v: ValorCampo) => void; fotos: string[]; bloqueado: boolean }) {
  const cls = `inp${bloqueado ? ' bad' : ''}`
  const str = typeof v === 'string' ? v : v.join('\n')
  if (f.tipo === 'escolha' || f.tipo === 'cor')
    return (
      <label className="fld"><span className="lbl">{f.rotulo}</span>
        <select className="inp" value={str} onChange={(e) => onChange(e.target.value)}>{(f.opcoes ?? []).map((o) => <option key={o.v} value={o.v}>{o.rotulo}</option>)}</select>
      </label>
    )
  if (f.tipo === 'foto') return <FotoEd f={f} v={str} fotos={fotos} onChange={onChange} />
  if (f.tipo === 'lista')
    return (
      <label className="fld"><span className="lbl">{f.rotulo} · one per line</span>
        <textarea className={cls} rows={Math.min(f.itens ?? 4, 5)} value={str} onChange={(e) => onChange(e.target.value.split('\n'))} />
      </label>
    )
  const longo = f.tipo === 'texto-rico' && f.max > 90
  return (
    <label className="fld"><span className="lbl">{f.rotulo} <span className="num cr-ct">{str.length}/{f.max}</span></span>
      {longo ? <textarea className={cls} rows={f.linhas ?? 3} maxLength={f.max} value={str} onChange={(e) => onChange(e.target.value)} /> : <input className={cls} maxLength={f.max} value={str} onChange={(e) => onChange(e.target.value)} />}
    </label>
  )
}

function FotoEd({ f, v, fotos, onChange }: { f: Campo; v: string; fotos: string[]; onChange: (v: string) => void }) {
  const [aberto, setAberto] = useState(false)
  const mini = useFotos(aberto ? fotos : v ? [v] : [], 140)
  return (
    <div className="fld">
      <span className="lbl">{f.rotulo}</span>
      <div className="cr-foto-row">
        {v && mini[v] ? <img src={mini[v]} alt="" className="cr-foto-sel" /> : <span className="cr-foto-sel none">none</span>}
        <button type="button" className="btn sm" onClick={() => setAberto((a) => !a)} aria-expanded={aberto}>{aberto ? 'Close' : 'Choose photo'}</button>
        {v && <button type="button" className="btn sm" onClick={() => onChange('')}>Remove</button>}
        <span className="muted mono cr-foto-n">{v}</span>
      </div>
      {aberto && (
        <div className="cr-fotos">
          {fotos.map((n) => (
            <button key={n} type="button" className={n === v ? 'on' : ''} onClick={() => { onChange(n); setAberto(false) }} title={n}>
              {mini[n] ? <img src={mini[n]} alt={n} /> : <span>{n}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
