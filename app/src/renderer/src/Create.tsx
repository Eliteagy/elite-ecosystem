import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as RPointerEvent } from 'react'
import { BookmarkPlus, Bold, ChevronLeft, Copy, Heart, History, Maximize2, MessageCircle, Move, Redo2, RotateCcw, Save, Send, Shield, Smartphone, Sparkles, Square, Underline, Undo2, Upload, X } from 'lucide-react'
import type { CamposCriativo, Criativo, FiltroCriativo, FormatoCriativo, MeuTemplate, ValorCampo, VersaoCriativo } from '../../shared/tipos'
import { rico } from '../../shared/criativos/rico'
import { camposPorOmissao, DIMENSOES, IDS_VENCEDORES, MODELOS, modeloPorId, type Campo, type Modelo } from '../../shared/criativos/templates'
import { escreverLayout, lerLayout, type Disp } from '../../shared/criativos/layout'
import { codigoLivre, colarEixo, encaixar, exemploDe, fotosDoEspaco, gerarVariantes, Historico, htmlParaMarcacao, itensLista, type Marca } from '../../shared/criativos/editor'
import { Previa, useFotos } from './Criativos'
import { useT } from './i18n'

// Referencias: prototipo aprovado (prototipo/v2 -> Create) + zonas seguras Meta (topo ~250 / base ~340-350, "Safe Zone Guardrail" do Ads Manager).
const msg = (x: unknown): string => (x instanceof Error ? x.message : String(x))
interface Snap {
  modeloId: string
  formato: FormatoCriativo
  campos: CamposCriativo
}
interface Inicial extends Snap {
  criativo: Criativo | null
  nicho?: string | undefined
}
export interface PropsCreate {
  espacoId: number
  espacoNome: string
  nicho?: string | undefined
  abrirId: number | null
  preset: MeuTemplate | null
  onMudou: () => void
  onReview: (id: number) => void
}


// ================================================================= entrada: escolher template ou abrir
export function Create(p: PropsCreate) {
  const { t } = useT()
  const [ini, setIni] = useState<Inicial | null>(null)
  const [carregando, setCarregando] = useState(!!p.abrirId && !p.preset)
  const [meus, setMeus] = useState<MeuTemplate[]>([])
  const [seeds, setSeeds] = useState<{ ativos: Criativo[]; outros: Criativo[] }>({ ativos: [], outros: [] })
  useEffect(() => {
    let vivo = true
    void (async () => {
      const ativos = await window.api.criativos.list(p.espacoId)
      const todos = await window.api.espacos()
      const outros = (await Promise.all(todos.filter((e) => e.id !== p.espacoId).map((e) => window.api.criativos.list(e.id)))).flat()
      if (vivo) setSeeds({ ativos, outros })
    })()
    if (p.preset) {
      const m = modeloPorId(p.preset.modelo)
      if (m) setIni({ modeloId: m.id, formato: p.preset.formato, campos: { ...p.preset.campos }, criativo: null })
    } else if (p.abrirId) {
      void window.api.criativos.get(p.abrirId).then((c) => {
        if (!vivo) return
        const m = c ? modeloPorId(c.modelo) : undefined
        if (c && m) setIni({ modeloId: m.id, formato: c.formato, campos: { ...camposPorOmissao(m), ...c.campos }, criativo: c })
        setCarregando(false)
      })
    }
    void window.api.criativos.meusTemplates(p.espacoId).then((l) => vivo && setMeus(l))
    return () => {
      vivo = false
    }
  }, [p.abrirId, p.preset, p.espacoId])

  if (ini) return <Editor key={`${ini.criativo?.id ?? 'novo'}-${ini.modeloId}`} {...p} inicial={ini} onTrocar={() => setIni(null)} />
  if (carregando) return <div className="pad" />
  const nichoAtivo = ((): string => {
    if (p.nicho) return p.nicho
    const n = new Map<string, number>()
    for (const c of seeds.ativos) n.set(c.nicho, (n.get(c.nicho) ?? 0) + 1)
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? (p.espacoNome.trim() || 'geral')
  })()
  const exemplo = (m: Modelo) => exemploDe(m, seeds.ativos, seeds.outros, nichoAtivo, p.espacoNome)
  const abrirModelo = (m: Modelo): void => {
    const e = exemplo(m)
    setIni({ modeloId: m.id, formato: e.formato, campos: e.campos, criativo: null, nicho: e.nicho })
  }
  const sec = (titulo: string, lista: Modelo[]) => (
    <section key={titulo}>
      <div className="tcat">{titulo}</div>
      <div className="agrid">
        {lista.map((m) => (
          <div key={m.id} className="acard">
            <button type="button" className="ath" data-tpl={m.id} onClick={() => abrirModelo(m)} aria-label={m.nome}>
              <Previa modelo={m} campos={exemplo(m).campos} formato={exemplo(m).formato} fotoLargura={360} />
            </button>
            <span className="t1">{m.nome}</span>
            <span className="t2">{m.formatos.join(' · ')}</span>
          </div>
        ))}
      </div>
    </section>
  )
  return (
    <div className="pad wide" data-screen="create-pick">
      <h2 className="cz-h">{t('cz.pickTitle')}</h2>
      <p className="hint">{t('cz.pickSub')}</p>
      {meus.length > 0 && (
        <section>
          <div className="tcat">{t('cz.mine')}<span>{t('cz.mineSub')}</span></div>
          <div className="agrid">
            {meus.map((m) => {
              const mod = modeloPorId(m.modelo)
              return (
                <div key={m.id} className="acard">
                  <button type="button" className="ath" data-meu={m.id} onClick={() => mod && setIni({ modeloId: mod.id, formato: m.formato, campos: { ...m.campos }, criativo: null })} aria-label={m.nome}>
                    {mod && <Previa modelo={mod} campos={{ ...camposPorOmissao(mod), ...m.campos }} formato={m.formato} fotoLargura={360} />}
                  </button>
                  <span className="t1">{m.nome}</span>
                </div>
              )
            })}
          </div>
        </section>
      )}
      {sec(t('cz.winners'), MODELOS.filter((m) => IDS_VENCEDORES.has(m.id)))}
      {sec(t('cz.other'), MODELOS.filter((m) => !IDS_VENCEDORES.has(m.id)))}
    </div>
  )
}

// ================================================================= editor
const completar = (modeloId: string, campos: CamposCriativo): CamposCriativo => ({ ...camposPorOmissao(modeloPorId(modeloId) as Modelo), ...campos })
const valorBruto = (campos: CamposCriativo, key: string): string => {
  const [id, i] = key.split('#') as [string, string | undefined]
  const v = campos[id]
  if (i === undefined) return typeof v === 'string' ? v : Array.isArray(v) ? v.join('\n') : ''
  return itensLista(v)[Number(i)] ?? ''
}
const comValor = (campos: CamposCriativo, key: string, novo: string): CamposCriativo => {
  const [id, i] = key.split('#') as [string, string | undefined]
  if (i === undefined) return { ...campos, [id]: novo }
  const itens = itensLista(campos[id])
  itens[Number(i)] = novo
  return { ...campos, [id]: itens.filter((s) => s.trim() !== '') as ValorCampo }
}

function Editor({ inicial, espacoId, espacoNome, nicho, onMudou, onReview, onTrocar }: PropsCreate & { inicial: Inicial; onTrocar: () => void }) {
  const { t } = useT()
  const hist = useRef(new Historico<Snap>({ modeloId: inicial.modeloId, formato: inicial.formato, campos: inicial.campos }))
  const [snap, setSnap] = useState<Snap>(hist.current.atual)
  const [criativo, setCriativo] = useState<Criativo | null>(inicial.criativo)
  const [aviso, setAviso] = useState<{ k: 'ok' | 'err'; txt: string } | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [editando, setEditando] = useState(false)
  const [rev, setRev] = useState(0)
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [guias, setGuias] = useState({ x: false, y: false })
  const [zonas, setZonas] = useState(false)
  const [ig, setIg] = useState(false)
  const [versoes, setVersoes] = useState<VersaoCriativo[] | null>(null)
  const [filtro, setFiltro] = useState<FiltroCriativo | null>(null)
  const [frases, setFrases] = useState<string[]>([])
  const [fotosLista, setFotosLista] = useState<string[]>([])
  const nichoBase = inicial.criativo?.nicho ?? inicial.nicho ?? nicho ?? ''
  const [pasta, setPasta] = useState('__espaco')
  const [quantas, setQuantas] = useState(18)
  const [campoFoto, setCampoFoto] = useState('')
  const [nomeTpl, setNomeTpl] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [caixa, setCaixa] = useState({ w: 700, h: 700 })

  const modelo = modeloPorId(snap.modeloId) as Modelo
  const completos = useMemo(() => completar(snap.modeloId, snap.campos), [snap.modeloId, snap.campos])
  const DIM = DIMENSOES[snap.formato]
  const nomesFotos = useMemo(() => modelo.campos.filter((c) => c.tipo === 'foto').map((c) => String(completos[c.id] ?? '')).filter(Boolean), [modelo, completos])
  const fotos = useFotos(nomesFotos, 1080)
  const html = useMemo(() => modelo.render(completos, { formato: snap.formato, fotos }), [modelo, completos, snap.formato, fotos])

  const fr = useRef<HTMLIFrameElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const edRef = useRef<HTMLElement | null>(null)
  const edKey = useRef<string | null>(null)
  const selRef = useRef<string | null>(null)
  const pend = useRef<string | null>(null)
  const snapRef = useRef(snap)
  snapRef.current = snap
  selRef.current = sel

  const k = Math.min(1, (caixa.w - 48) / DIM.w, (caixa.h - 48) / DIM.h)

  useEffect(() => {
    const el = stage.current
    if (!el) return
    const ro = new ResizeObserver(() => setCaixa({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setCaixa({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    void window.api.criativos.frases(espacoId).then(setFrases)
    void window.api.criativos.listarFotos().then(setFotosLista)
  }, [])
  useEffect(() => {
    const f = modelo.campos.find((c) => c.tipo === 'foto')
    setCampoFoto((c) => (modelo.campos.some((x) => x.id === c) ? c : (f?.id ?? '')))
  }, [modelo])

  // ---- estado / historico ----
  const mudar = useCallback((n: Partial<Snap>, grupo = '') => {
    const s = { ...hist.current.atual, ...n }
    hist.current.empurrar(s, grupo)
    setSnap(s)
  }, [])
  const desfazer = (): void => {
    const s = hist.current.desfazer()
    if (s) {
      setSnap(s)
      setRev((r) => r + 1)
    }
  }
  const refazer = (): void => {
    const s = hist.current.refazer()
    if (s) {
      setSnap(s)
      setRev((r) => r + 1)
    }
  }
  useEffect(() => {
    const h = (e: KeyboardEvent): void => {
      const alvo = e.target as HTMLElement | null
      if (alvo && /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName)) return
      if (!(e.ctrlKey || e.metaKey)) return
      const z = e.key.toLowerCase()
      if (z === 'z' && !e.shiftKey) {
        e.preventDefault()
        desfazer()
      } else if ((z === 'z' && e.shiftKey) || z === 'y') {
        e.preventDefault()
        refazer()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  // ---- filtro PT-PT ao vivo ----
  useEffect(() => {
    const id = setTimeout(() => {
      window.api.criativos.filtrar(espacoId, modelo.id, completos).then(setFiltro).catch(() => undefined)
    }, 250)
    return () => clearTimeout(id)
  }, [espacoId, modelo.id, completos])

  // ---- edicao no anuncio ----
  const elDe = (key: string | null): HTMLElement | null => (key ? (fr.current?.contentDocument?.querySelector(`[data-campo="${key}"]`) as HTMLElement | null) : null)
  const medir = useCallback((key: string | null) => {
    const el = elDe(key)
    if (!el) return setRect(null)
    const r = el.getBoundingClientRect()
    setRect({ x: r.left, y: r.top, w: r.width, h: r.height })
  }, [])
  useEffect(() => {
    fr.current?.contentDocument?.querySelectorAll('.cz-sel').forEach((e) => e.classList.remove('cz-sel'))
    elDe(sel)?.classList.add('cz-sel')
    medir(sel)
  }, [sel, rev, snap, medir, html])

  const comitir = (): void => {
    const el = edRef.current
    const key = edKey.current
    if (!el || !key) return
    const novo = htmlParaMarcacao(el.innerHTML)
    edRef.current = null
    edKey.current = null
    setEditando(false)
    const s = snapRef.current
    const atual = completar(s.modeloId, s.campos)
    if (novo !== valorBruto(atual, key)) mudar({ campos: comValor(atual, key, novo) }, `txt:${key}`)
    setRev((r) => r + 1)
  }
  const comecar = (el: HTMLElement, key: string): void => {
    const doc = el.ownerDocument
    const s = snapRef.current
    el.innerHTML = rico(valorBruto(completar(s.modeloId, s.campos), key)) || '<br>'
    el.contentEditable = 'true'
    edRef.current = el
    edKey.current = key
    setEditando(true)
    el.focus()
    const r = doc.createRange()
    r.selectNodeContents(el)
    r.collapse(false)
    const sl = doc.getSelection()
    sl?.removeAllRanges()
    sl?.addRange(r)
    el.addEventListener('paste', (e) => {
      e.preventDefault()
      doc.execCommand('insertText', false, e.clipboardData?.getData('text/plain') ?? '')
    })
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        doc.execCommand('insertLineBreak')
      } else if (e.key === 'Escape') {
        e.preventDefault()
        edRef.current = null
        edKey.current = null
        setEditando(false)
        setRev((x) => x + 1)
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        comitir()
      }
    })
    el.addEventListener('blur', () => {
      if (edRef.current === el) comitir()
    })
    medir(key)
  }
  const aoCarregar = (): void => {
    const doc = fr.current?.contentDocument
    if (!doc) return
    const st = doc.createElement('style')
    st.textContent = '[data-campo]{cursor:text}[data-campo]:hover{outline:2px dashed rgba(200,240,60,.8);outline-offset:6px}.cz-sel{outline:2px solid #C8F03C!important;outline-offset:6px}'
    doc.head.appendChild(st)
    doc.addEventListener('mousedown', (ev) => {
      const el = (ev.target as Element).closest?.('[data-campo]') as HTMLElement | null
      if (!el) {
        if (edRef.current) comitir()
        setSel(null)
        return
      }
      const key = el.dataset.campo as string
      if (edRef.current === el) return
      ev.preventDefault()
      setSel(key)
      if (edRef.current) {
        pend.current = key
        comitir()
      } else comecar(el, key)
    })
    elDe(selRef.current)?.classList.add('cz-sel')
    medir(selRef.current)
    if (pend.current) {
      const key = pend.current
      pend.current = null
      const el = elDe(key)
      if (el) comecar(el, key)
    }
  }

  const marcar = (tipo: Marca): void => {
    const el = edRef.current
    if (!el) return
    const doc = el.ownerDocument
    const sl = doc.getSelection()
    if (!sl) return
    let r: Range
    if (sl.rangeCount && el.contains(sl.getRangeAt(0).startContainer) && !sl.getRangeAt(0).collapsed) r = sl.getRangeAt(0)
    else {
      r = doc.createRange()
      r.selectNodeContents(el)
    }
    const no = r.commonAncestorContainer
    const base = (no.nodeType === 3 ? no.parentElement : (no as Element)) as Element | null
    const seletor = { b: 'b,strong', mark: 'mark', chip: 'span.chip', ac: 'span.ac' }[tipo]
    const ja = base?.closest(seletor) ?? null
    if (ja && ja !== el && el.contains(ja)) {
      while (ja.firstChild) ja.parentNode?.insertBefore(ja.firstChild, ja)
      ja.remove()
    } else {
      const w = doc.createElement(tipo === 'b' ? 'b' : tipo === 'mark' ? 'mark' : 'span')
      if (tipo === 'mark') w.className = 'hy'
      if (tipo === 'chip') w.className = 'chip'
      if (tipo === 'ac') w.className = 'ac'
      w.appendChild(r.extractContents())
      r.insertNode(w)
      sl.removeAllRanges()
      const nr = doc.createRange()
      nr.selectNodeContents(w)
      sl.addRange(nr)
    }
    el.focus()
  }
  const inserirFrase = (f: string): void => {
    if (edRef.current) {
      edRef.current.ownerDocument.execCommand('insertText', false, f)
      edRef.current.focus()
    } else if (sel) {
      mudar({ campos: comValor(completos, sel, f) })
      setRev((r) => r + 1)
    } else setAviso({ k: 'err', txt: t('cz.pickBlock') })
  }

  // ---- mover e redimensionar ----
  const aplicarLayout = (key: string, d: Disp): void => mudar({ campos: escreverLayout(completos, { ...lerLayout(completos), [key]: d }) })
  const repor = (): void => {
    const l = lerLayout(completos)
    if (sel) delete l[sel]
    mudar({ campos: escreverLayout(completos, sel ? l : {}) })
    setRev((r) => r + 1)
  }
  const iniciar = (modo: 'move' | 'scale') => (ev: RPointerEvent<HTMLElement>): void => {
    ev.preventDefault()
    ev.stopPropagation()
    const key = sel
    const el = elDe(key)
    if (!el || !key) return
    const r = el.getBoundingClientRect()
    const l0 = lerLayout(completos)[key] ?? { dx: 0, dy: 0, s: 1 }
    const base = { cx: r.left + r.width / 2 - l0.dx, cy: r.top + r.height / 2 - l0.dy, w: r.width / l0.s, h: r.height / l0.s }
    const ov = (ev.currentTarget.parentElement as HTMLElement).getBoundingClientRect()
    const c = { x: ov.left + ov.width / 2, y: ov.top + ov.height / 2 }
    const p0 = { x: ev.clientX, y: ev.clientY }
    let ultimo: Disp = l0
    const mv = (e: PointerEvent): void => {
      let l: Disp
      if (modo === 'move') l = { dx: l0.dx + (e.clientX - p0.x) / k, dy: l0.dy + (e.clientY - p0.y) / k, s: l0.s }
      else l = { ...l0, s: l0.s * (Math.hypot(e.clientX - c.x, e.clientY - c.y) / (Math.hypot(p0.x - c.x, p0.y - c.y) || 1)) }
      l = encaixar(base, l, DIM)
      let gx = false
      let gy = false
      if (modo === 'move') {
        const sx = colarEixo(base.cx + l.dx, DIM.w / 2)
        const sy = colarEixo(base.cy + l.dy, DIM.h / 2)
        gx = sx.colou
        gy = sy.colou
        l = { ...l, dx: sx.v - base.cx, dy: sy.v - base.cy }
      }
      ultimo = l
      el.style.transformOrigin = '50% 50%'
      el.style.transform = `translate(${l.dx}px,${l.dy}px) scale(${l.s})`
      setGuias({ x: gx, y: gy })
      medir(key)
    }
    const up = (): void => {
      window.removeEventListener('pointermove', mv)
      window.removeEventListener('pointerup', up)
      setGuias({ x: false, y: false })
      aplicarLayout(key, ultimo)
    }
    window.addEventListener('pointermove', mv)
    window.addEventListener('pointerup', up)
  }

  // ---- fotos e uploads ----
  const pastas = useMemo(() => [...new Set(fotosLista.map((f) => f.split('/').slice(0, -1).join('/')))].sort(), [fotosLista])
  const doEspaco = useMemo(() => fotosDoEspaco(fotosLista, espacoNome, nichoBase), [fotosLista, espacoNome, nichoBase])
  const visiveis = useMemo(() => (pasta === '__espaco' ? doEspaco : fotosLista.filter((f) => !pasta || f.split('/').slice(0, -1).join('/') === pasta)), [fotosLista, doEspaco, pasta])
  const mostradas = visiveis.slice(0, quantas)
  const miniaturas = useFotos(mostradas, 160)
  const subir = async (lista: FileList | File[]): Promise<void> => {
    const arr = [...lista]
    if (!arr.length) return
    try {
      const fich = await Promise.all(arr.map(async (f) => ({ nome: f.name, dados: new Uint8Array(await f.arrayBuffer()) })))
      const r = await window.api.criativos.upload(espacoNome, fich)
      setFotosLista(await window.api.criativos.listarFotos())
      const novo = r.guardadas[0]
      if (novo) {
        setPasta('__espaco')
        if (campoFoto && arr.length === 1 && /\.(jpe?g|png|webp)$/i.test(arr[0]?.name ?? '')) mudar({ campos: { ...completos, [campoFoto]: novo } })
      }
      setAviso(r.precisaFrame ? { k: 'err', txt: t('cz.needFrame') } : { k: 'ok', txt: t('cz.uploaded', { n: r.guardadas.length }) })
    } catch (e) {
      setAviso({ k: 'err', txt: t('cz.error', { m: msg(e) }) })
    }
  }
  const largar = (e: DragEvent): void => {
    e.preventDefault()
    void subir(e.dataTransfer.files)
  }

  // ---- accoes ----
  const nichoPadrao = (lista: Criativo[]): string => {
    if (nichoBase) return nichoBase
    const n = new Map<string, number>()
    for (const c of lista) n.set(c.nicho, (n.get(c.nicho) ?? 0) + 1)
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? (espacoNome.trim() || 'geral')
  }
  const guardar = async (): Promise<Criativo> => {
    let r: Criativo
    if (criativo) r = await window.api.criativos.save({ id: criativo.id, espacoId, nicho: criativo.nicho, codigo: criativo.codigo, modelo: modelo.id, formato: snap.formato, campos: completos, estado: criativo.estado, notas: criativo.notas })
    else {
      const lista = await window.api.criativos.list(espacoId)
      const codigo = codigoLivre(`${nichoPadrao(lista).toUpperCase().replace(/[^A-Z0-9]/g, '')}_J_`, new Set(lista.map((c) => c.codigo)))
      r = await window.api.criativos.save({ espacoId, nicho: nichoPadrao(lista), codigo, modelo: modelo.id, formato: snap.formato, campos: completos, estado: 'draft', notas: '', autor: 'dono' })
    }
    setCriativo(r)
    onMudou()
    return r
  }
  const correr = async (f: () => Promise<void>): Promise<void> => {
    setOcupado(true)
    try {
      await f()
    } catch (e) {
      setAviso({ k: 'err', txt: t('cz.error', { m: msg(e) }) })
    } finally {
      setOcupado(false)
    }
  }
  const aoGuardar = (): Promise<void> => correr(async () => setAviso({ k: 'ok', txt: t('cz.saved', { codigo: (await guardar()).codigo }) }))
  const aoDuplicar = (): Promise<void> =>
    correr(async () => {
      const pai = await guardar()
      const lista = await window.api.criativos.list(espacoId)
      const codigo = codigoLivre(`${pai.codigo}_V`, new Set(lista.map((c) => c.codigo)))
      const v = await window.api.criativos.save({ espacoId, nicho: pai.nicho, codigo, modelo: modelo.id, formato: snap.formato, campos: completos, estado: 'draft', notas: '', autor: 'dono', paiId: pai.id })
      onMudou()
      setAviso({ k: 'ok', txt: t('cz.variantDone', { codigo: v.codigo }) })
    })
  const aoGerar = (): Promise<void> =>
    correr(async () => {
      const pai = await guardar()
      const vs = gerarVariantes(modelo, completos, snap.formato, fotosLista, 5)
      if (!vs.length) return setAviso({ k: 'err', txt: t('cz.variantsNone') })
      const existentes = new Set((await window.api.criativos.list(espacoId)).map((c) => c.codigo))
      for (const v of vs) {
        const codigo = codigoLivre(`${pai.codigo}_V`, existentes)
        existentes.add(codigo)
        await window.api.criativos.save({ espacoId, nicho: pai.nicho, codigo, modelo: v.modelo, formato: v.formato, campos: v.campos, estado: 'draft', notas: '', autor: 'dono', paiId: pai.id })
      }
      onMudou()
      setAviso({ k: 'ok', txt: t('cz.variantsDone', { n: vs.length }) })
    })
  const aoGuardarTemplate = (nome: string): Promise<void> =>
    correr(async () => {
      await window.api.criativos.guardarMeuTemplate({ espacoId, nome, modelo: modelo.id, formato: snap.formato, campos: completos })
      setNomeTpl(null)
      setAviso({ k: 'ok', txt: t('cz.tplSaved', { nome }) })
    })
  const aoReview = (): Promise<void> => correr(async () => onReview((await guardar()).id))
  const abrirVersoes = async (): Promise<void> => {
    if (versoes) return setVersoes(null)
    setVersoes(criativo ? await window.api.criativos.versoes(criativo.id) : [])
  }

  const bloqueado = filtro?.bloqueado ?? false
  const entradas = Object.entries(filtro?.campos ?? {}).filter(([, f]) => f.bloqueios.length || f.avisos.length || f.exclamacoes > 1)
  const camposTexto = modelo.campos.filter((c) => c.tipo === 'texto' || c.tipo === 'texto-rico' || c.tipo === 'lista')
  const camposEstilo = modelo.campos.filter((c) => c.tipo === 'escolha' || c.tipo === 'cor')
  const camposFoto = modelo.campos.filter((c) => c.tipo === 'foto')
  const zt = snap.formato === 'story' ? 250 : 64
  const zb = snap.formato === 'story' ? 350 : 72
  const noMeio = (e: { preventDefault: () => void }): void => e.preventDefault()

  const camadaEd = (c: Campo) => {
    const v = completos[c.id]
    const str = typeof v === 'string' ? v : Array.isArray(v) ? v.join('\n') : ''
    return (
      <label key={c.id} className={`cz-lay${sel && sel.split('#')[0] === c.id ? ' on' : ''}`}>
        <span className="lbl">{c.rotulo}</span>
        {c.tipo === 'texto' ? (
          <input className="inp" value={str} maxLength={c.max} onChange={(e) => mudar({ campos: { ...completos, [c.id]: e.target.value } }, `f:${c.id}`)} />
        ) : (
          <textarea className="inp" rows={c.tipo === 'lista' ? 3 : 2} value={str} onChange={(e) => mudar({ campos: { ...completos, [c.id]: c.tipo === 'lista' ? e.target.value.split('\n') : e.target.value } }, `f:${c.id}`)} />
        )}
      </label>
    )
  }

  return (
    <div className="cz" data-screen="create" onDragOver={noMeio} onDrop={largar}>
      {/* ---- esquerda ---- */}
      <aside className="cz-l">
        <button type="button" className="btn" onClick={onTrocar}><ChevronLeft size={15} />{t('cz.back')}</button>
        <div className="cz-tn">{modelo.nome}<span>{criativo ? criativo.codigo : t('cz.unsaved')} · {t('cz.autor')}</span></div>
        <div className="cz-sec">{t('cz.layers')}</div>
        <p className="hint">{t('cz.layerHint')}</p>
        {camposTexto.map(camadaEd)}
        <div className="cz-sec">{t('cz.phrases')}</div>
        <p className="hint">{t('cz.phrasesHint')}</p>
        <div className="cz-frases">
          {frases.length === 0 && <p className="hint">{t('cz.phrasesNone')}</p>}
          {frases.map((f) => (
            <button key={f} type="button" className="cz-fr-b" onMouseDown={noMeio} onClick={() => inserirFrase(f)}>{f}</button>
          ))}
        </div>
      </aside>

      {/* ---- centro ---- */}
      <section className="cz-c">
        <div className="cbar">
          <div className="seg" role="group" aria-label="Format">
            {modelo.formatos.map((f) => (
              <button key={f} type="button" className={snap.formato === f ? 'on' : ''} data-fmt={f} onClick={() => { setSel(null); mudar({ formato: f }) }}>{f === 'feed' ? t('cz.feed') : t('cz.story')}</button>
            ))}
          </div>
          <button type="button" className="ib" title={t('cz.undo')} aria-label={t('cz.undo')} data-act="undo" disabled={!hist.current.podeDesfazer} onClick={desfazer}><Undo2 size={15} /></button>
          <button type="button" className="ib" title={t('cz.redo')} aria-label={t('cz.redo')} data-act="redo" disabled={!hist.current.podeRefazer} onClick={refazer}><Redo2 size={15} /></button>
          <button type="button" className={`btn sm${versoes ? ' on' : ''}`} data-act="history" onClick={() => void abrirVersoes()}><History size={14} />{t('cz.history')}</button>
          <button type="button" className={`btn sm${zonas ? ' on' : ''}`} data-act="safe" onClick={() => setZonas((z) => !z)}><Shield size={14} />{t('cz.safe')}</button>
          <button type="button" className="btn sm" data-act="ig" onClick={() => setIg(true)}><Smartphone size={14} />{t('cz.ig')}</button>
          <button type="button" className="btn sm" data-act="reset" onClick={repor}><RotateCcw size={14} />{sel ? t('cz.resetBlock') : t('cz.resetAll')}</button>
          {aviso && <span className={`cz-av ${aviso.k}`} role="status">{aviso.txt}</span>}
        </div>
        <div className="cz-tbrow" role="toolbar" onMouseDown={noMeio}>
          <button type="button" title={t('cz.bold')} aria-label={t('cz.bold')} data-mk="b" disabled={!editando} onClick={() => marcar('b')}><Bold size={14} /></button>
          <button type="button" title={t('cz.underline')} aria-label={t('cz.underline')} data-mk="mark" disabled={!editando} onClick={() => marcar('mark')}><Underline size={14} /></button>
          <button type="button" title={t('cz.box')} aria-label={t('cz.box')} data-mk="chip" disabled={!editando} onClick={() => marcar('chip')}><Square size={14} fill="currentColor" /></button>
          <button type="button" title={t('cz.red')} aria-label={t('cz.red')} data-mk="ac" className="red" disabled={!editando} onClick={() => marcar('ac')}><span>A</span></button>
          <em>{editando ? t('cz.markupLive') : t('cz.layerHint')}</em>
        </div>
        {versoes && (
          <div className="cz-pop" role="dialog" aria-label={t('cz.history')}>
            {versoes.length === 0 && <p className="hint">{t('cz.historyNone')}</p>}
            {versoes.map((v) => (
              <div key={v.id} className="cz-ver">
                <span>{v.em}</span>
                <button type="button" className="btn sm" onClick={() => { mudar({ modeloId: v.modelo, formato: v.formato, campos: v.campos }); setRev((r) => r + 1); setVersoes(null) }}>{t('cz.restore')}</button>
              </div>
            ))}
          </div>
        )}
        <div className="cz-stage" ref={stage} onMouseDown={(e) => { if (e.target === e.currentTarget) setSel(null) }}>
          <div className="cz-frame" style={{ width: DIM.w * k, height: DIM.h * k }}>
            <iframe key={rev} ref={fr} className="cz-fr" title="Ad canvas" srcDoc={html} sandbox="allow-same-origin" style={{ width: DIM.w, height: DIM.h, transform: `scale(${k})` }} onLoad={aoCarregar} />
            {zonas && (
              <div className="cz-zonas" aria-hidden="true">
                <div className="z top" style={{ height: zt * k }}><span>{t('cz.safeTop', { n: zt })}</span></div>
                <div className="z bot" style={{ height: zb * k }}><span>{t('cz.safeBottom', { n: zb })}</span></div>
              </div>
            )}
            {guias.x && <div className="cz-guia v" style={{ left: (DIM.w / 2) * k }} />}
            {guias.y && <div className="cz-guia h" style={{ top: (DIM.h / 2) * k }} />}
            {sel && rect && (
              <div className="cz-ov" data-ov style={{ left: rect.x * k, top: rect.y * k, width: rect.w * k, height: rect.h * k }}>
                <span className="hnd mv" title={t('cz.move')} data-h="move" onPointerDown={iniciar('move')}><Move size={13} /></span>
                <span className="hnd sc" title={t('cz.scale')} data-h="scale" onPointerDown={iniciar('scale')}><Maximize2 size={11} /></span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ---- direita ---- */}
      <aside className="cz-r">
        <div className="cz-sec">{t('cz.background')}</div>
        {camposEstilo.length === 0 && <p className="hint">{t('cz.noStyle')}</p>}
        {camposEstilo.map((c) => (
          <label key={c.id} className="fld"><span className="lbl">{c.rotulo}</span>
            <select className="inp" value={String(completos[c.id] ?? '')} onChange={(e) => mudar({ campos: { ...completos, [c.id]: e.target.value } })}>
              {(c.opcoes ?? []).map((o) => <option key={o.v} value={o.v}>{o.rotulo}</option>)}
            </select>
          </label>
        ))}

        <div className="cz-sec">{t('cz.photos')}</div>
        {camposFoto.length > 1 && (
          <select className="inp" aria-label={t('cz.photoField')} value={campoFoto} onChange={(e) => setCampoFoto(e.target.value)}>
            {camposFoto.map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
          </select>
        )}
        <label className="cz-drop" data-drop>
          <Upload size={16} /><b>{t('cz.upload')}</b><span>{t('cz.uploadHint')}</span>
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,video/*" hidden data-upload onChange={(e) => { void subir(e.target.files ?? []); e.target.value = '' }} />
        </label>
        <select className="inp" aria-label={t('cz.folder')} value={pasta} onChange={(e) => { setPasta(e.target.value); setQuantas(18) }}>
          <option value="__espaco">{t('cz.spacePhotos')}</option>
          <option value="">{t('cz.allFolders')}</option>
          {pastas.map((p) => <option key={p} value={p}>{p || '/'}</option>)}
        </select>
        <div className="cz-fotos">
          {mostradas.map((f) => (
            <button key={f} type="button" className={String(completos[campoFoto] ?? '') === f ? 'on' : ''} title={f} onClick={() => campoFoto && mudar({ campos: { ...completos, [campoFoto]: f } })}>
              {miniaturas[f] ? <img src={miniaturas[f]} alt={f} /> : <i />}
            </button>
          ))}
        </div>
        {visiveis.length > quantas && <button type="button" className="btn sm" onClick={() => setQuantas((q) => q + 18)}>{t('cz.more')}</button>}

        <div className="cz-sec">{t('cz.filter')} <span className={`pill ${bloqueado ? 'stop' : entradas.length ? 'warn' : 'ok'}`}>{bloqueado ? t('cz.fBlocked') : entradas.length ? t('cz.fWarn') : t('cz.fClean')}</span></div>
        <div className="cz-filtro" aria-live="polite">
          {entradas.length === 0 && <p className="hint">{t('cz.fNone')}</p>}
          {entradas.map(([key, r]) => (
            <div key={key} className="cr-regra">
              <b>{r.rotulo}</b>
              {r.bloqueios.map((b) => <p key={b.id} className="cr-bl"><span className="pill stop">{t('cz.fBlock')}</span> {b.porque}{b.trocar ? <> {t('cz.fTry')} <b>{b.trocar}</b></> : null}</p>)}
              {r.exclamacoes > 1 && <p className="cr-bl"><span className="pill stop">{t('cz.fBlock')}</span> {t('cz.fExcl', { n: r.exclamacoes })}</p>}
              {r.avisos.map((b) => <p key={b.id} className="cr-av"><span className="pill warn">{t('cz.fWarnTag')}</span> {b.porque}{b.trocar ? <> {t('cz.fTry')} <b>{b.trocar}</b></> : null}</p>)}
            </div>
          ))}
          {bloqueado && <p className="hint">{t('cz.fNote')}</p>}
        </div>

        <div className="cz-acts">
          <button type="button" className="btn pri" data-act="save" disabled={ocupado} onClick={() => void aoGuardar()}><Save size={15} />{t('cz.save')}</button>
          <button type="button" className="btn" data-act="variant" disabled={ocupado} onClick={() => void aoDuplicar()}><Copy size={15} />{t('cz.variant')}</button>
          <button type="button" className="btn" data-act="gen5" disabled={ocupado} onClick={() => void aoGerar()}><Sparkles size={15} />{t('cz.variants5')}</button>
          {nomeTpl === null ? (
            <button type="button" className="btn" data-act="tpl" disabled={ocupado} onClick={() => setNomeTpl(modelo.nome)}><BookmarkPlus size={15} />{t('cz.saveTpl')}</button>
          ) : (
            <form className="cz-tplf" onSubmit={(e) => { e.preventDefault(); if (nomeTpl.trim()) void aoGuardarTemplate(nomeTpl.trim()) }}>
              <input className="inp" autoFocus aria-label={t('cz.tplName')} placeholder={t('cz.tplName')} value={nomeTpl} onChange={(e) => setNomeTpl(e.target.value)} />
              <button type="submit" className="btn pri sm" data-act="tpl-ok">{t('cz.save')}</button>
              <button type="button" className="ib" aria-label={t('cz.close')} onClick={() => setNomeTpl(null)}><X size={14} /></button>
            </form>
          )}
          <button type="button" className="btn" data-act="review" disabled={ocupado} onClick={() => void aoReview()}><Send size={15} />{t('cz.toReview')}</button>
        </div>
      </aside>

      {ig && (
        <div className="cz-modal" role="dialog" aria-label={t('cz.ig')} onMouseDown={(e) => { if (e.target === e.currentTarget) setIg(false) }}>
          <div className="cz-phone">
            <button type="button" className="ib cz-x" aria-label={t('cz.close')} onClick={() => setIg(false)}><X size={15} /></button>
            <div className="ig-h"><i /><div><b>{espacoNome.toLowerCase().replace(/\s+/g, '')}</b><span>{t('cz.igSponsored')}</span></div></div>
            <Previa modelo={modelo} campos={completos} formato={snap.formato} fotoLargura={720} />
            <div className="ig-f"><Heart size={20} /><MessageCircle size={20} /><Send size={20} /></div>
          </div>
          <p className="hint cz-igno">{t('cz.igNote')}</p>
        </div>
      )}
    </div>
  )
}
