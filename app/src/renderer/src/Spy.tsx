// Ecra Spy (Biblioteca). Referencias: o ecra Spy do prototipo aprovado (prototipo/v2/adscaleai-v2.html, vSpy); Foreplay (guardar o anuncio
// a partir da propria Biblioteca, com "quadro" = espaco e "etiquetas" = estilos); Linear (lista: tabs-pill, estado como ponto de cor).
// Fluxo diario: Recomendar -> clicar no anuncio -> escolher estilo -> Guardar. A pagina da Meta e conteudo nao confiavel: so se le texto e numeros.
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import type { AnexoRec } from '../../shared/tipos'
import { contarNovos, ESTADOS_REC, lerAnunciante, lerInicio, lerTipoDoTexto, TIPOS_REC, urlBibliotecaMeta, type EstadoRec, type OrigemRec, type Recomendacao, type Seguido, type TipoRec } from '../../shared/spy'
import { useT } from './i18n'
import { SCRIPT_CANCELAR, SCRIPT_COLETAR, SCRIPT_ESCOLHER } from './spy-pagina'

interface Webview extends HTMLElement {
  loadURL(u: string): Promise<void>
  executeJavaScript(c: string): Promise<unknown>
  getWebContentsId(): number
  getURL(): string
}
interface EspacoLite {
  id: number
  nome: string
}
type Aba = 'explorar' | 'recs' | 'seguidos'
type Fonte = 'meta' | 'tiktok' | 'colar'

const URL_TIKTOK = 'https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en'
const PAISES = ['PT', 'BR', 'ES', 'US']
const MIDIAS: Array<'all' | 'image' | 'video'> = ['all', 'image', 'video']
const COR_ESTADO: Record<EstadoRec, string> = { novo: 'var(--info)', a_analisar: 'var(--warn)', virou_template: 'var(--ok)', virou_guiao: 'var(--ok)', em_teste: 'var(--signal)' }
const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))
const lerFicheiro = (f: File): Promise<string> =>
  new Promise((ok, no) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result))
    r.onerror = () => no(new Error('read'))
    r.readAsDataURL(f)
  })

interface Form {
  origem: OrigemRec
  url: string
  anunciante: string
  inicio: string | null
  dias: number | null
  tipo: TipoRec
  estilos: string[]
  nota: string
  espacoId: number
  anexo: AnexoRec
  preview: string | null
  nomeFicheiro: string | null
}

export function Spy({ espacoId, espacos, onMudou }: { espacoId: number; espacos: EspacoLite[]; onMudou: () => void }) {
  const { t, lang } = useT()
  const [aba, setAba] = useState<Aba>('explorar')
  const [fonte, setFonte] = useState<Fonte>('meta')
  const [q, setQ] = useState('serviços locais')
  const [pais, setPais] = useState('PT')
  const [midia, setMidia] = useState<'all' | 'image' | 'video'>('all')
  const [ativos60, setAtivos60] = useState(false)
  const [estilos, setEstilos] = useState<string[]>([])
  const [editEstilos, setEditEstilos] = useState(false)
  const [novoEstilo, setNovoEstilo] = useState('')
  const [form, setForm] = useState<Form | null>(null)
  const [escolhendo, setEscolhendo] = useState(false)
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null)
  const [recs, setRecs] = useState<Recomendacao[]>([])
  const [fEspaco, setFEspaco] = useState<number>(espacoId)
  const [fTipo, setFTipo] = useState<'' | TipoRec>('')
  const [fEstado, setFEstado] = useState<'' | EstadoRec>('')
  const [seguidos, setSeguidos] = useState<Seguido[]>([])
  const [nomeSeguir, setNomeSeguir] = useState('')
  const [lerSeg, setLerSeg] = useState<{ nome: string; texto: string } | null>(null)
  const [pronto, setPronto] = useState(false)
  const [urlColar, setUrlColar] = useState('')
  const wv = useRef<Webview | null>(null)
  const prontoRef = useRef(false)
  const pendente = useRef<string | null>(null)
  const nomeEsp = (id: number): string => espacos.find((e) => e.id === id)?.nome ?? String(id)

  const falha = (x: unknown): void => setAviso({ erro: true, texto: msg(x) })
  const carregarRecs = useCallback(async () => {
    const ids = fEspaco ? [fEspaco] : espacos.map((e) => e.id)
    const l = await Promise.all(ids.map((i) => window.api.spy.listar(i)))
    setRecs(l.flat().sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)))
  }, [fEspaco, espacos])
  const carregarSeguidos = useCallback(() => window.api.spy.seguidos(espacoId).then(setSeguidos).catch(falha), [espacoId])

  useEffect(() => {
    window.api.spy.estilos().then(setEstilos).catch(falha)
    window.api.spy.importarTelegram(espacoId).then((r) => { if (r.novos > 0) { onMudou(); void carregarRecs() } }).catch(() => undefined)
    // so ao abrir o ecra
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { void carregarRecs().catch(falha) }, [carregarRecs])
  useEffect(() => { void carregarSeguidos() }, [carregarSeguidos])
  useEffect(() => { setFEspaco(espacoId); setForm((f) => (f ? { ...f, espacoId } : f)) }, [espacoId])

  // ---- webview ----
  useEffect(() => {
    const el = wv.current
    if (!el) return
    const pronta = (): void => {
      prontoRef.current = true
      setPronto(true)
      if (pendente.current) { void el.loadURL(pendente.current).catch(() => undefined); pendente.current = null }
    }
    el.addEventListener('dom-ready', pronta)
    return () => el.removeEventListener('dom-ready', pronta)
  }, [])
  const abrirUrl = useCallback((u: string): void => {
    const el = wv.current
    if (el && prontoRef.current) void el.loadURL(u).catch(() => undefined)
    else pendente.current = u
  }, [])

  const pesquisar = (o: { q?: string; pais?: string; midia?: 'all' | 'image' | 'video'; ativos?: boolean } = {}): void => {
    abrirUrl(urlBibliotecaMeta(o.q ?? q, { pais: o.pais ?? pais, midia: o.midia ?? midia, ativosHaDias: (o.ativos ?? ativos60) ? 60 : 0 }))
    setFonte('meta')
    setAba('explorar')
  }

  // ---- recomendar: clicar num anuncio da pagina ----
  const novoForm = (p: Partial<Form>): Form => ({ origem: 'meta', url: '', anunciante: '', inicio: null, dias: null, tipo: 'estatico', estilos: [], nota: '', espacoId, anexo: {}, preview: null, nomeFicheiro: null, ...p })
  const escolher = async (): Promise<void> => {
    const el = wv.current
    if (!el || !pronto) return
    setAviso(null)
    setEscolhendo(true)
    try {
      const r = (await el.executeJavaScript(SCRIPT_ESCOLHER)) as { rect: { x: number; y: number; width: number; height: number }; text: string; libraryId: string; hasVideo: boolean } | null
      if (!r) return
      const ini = lerInicio(r.text)
      const cap = await window.api.spy.capturar(el.getWebContentsId(), r.rect)
      const origem: OrigemRec = /tiktok\./i.test(el.getURL()) ? 'tiktok' : 'meta'
      setForm(novoForm({ origem, url: r.libraryId ? `https://www.facebook.com/ads/library/?id=${r.libraryId}` : el.getURL(), anunciante: lerAnunciante(r.text), inicio: ini?.inicio ?? null, dias: ini?.dias ?? null, tipo: lerTipoDoTexto(r.text, r.hasVideo), anexo: { capturaId: cap.capturaId }, preview: cap.preview }))
    } catch (x) {
      falha(x)
    } finally {
      setEscolhendo(false)
    }
  }
  const cancelarEscolha = (): void => { void wv.current?.executeJavaScript(SCRIPT_CANCELAR).catch(() => undefined) }

  // ---- colar link / arrastar imagem ou video ----
  const dosFicheiros = async (fs: FileList | File[] | null): Promise<void> => {
    const f = fs && fs[0]
    if (!f) return
    try {
      if (f.type.startsWith('video/')) setForm(novoForm({ origem: 'ficheiro', tipo: 'video', anexo: { caminho: window.api.spy.caminhoDe(f) }, nomeFicheiro: f.name }))
      else if (f.type.startsWith('image/')) {
        const d = await lerFicheiro(f)
        setForm(novoForm({ origem: 'ficheiro', anexo: { dataUrl: d }, preview: d, nomeFicheiro: f.name }))
      } else setAviso({ erro: true, texto: t('spy.badFile') })
    } catch (x) {
      falha(x)
    }
  }
  const aoSoltar = (e: DragEvent): void => { e.preventDefault(); void dosFicheiros(e.dataTransfer.files) }
  const usarLink = (): void => {
    const u = urlColar.trim()
    if (!/^https?:\/\//i.test(u)) return setAviso({ erro: true, texto: t('spy.badUrl') })
    const origem: OrigemRec = /facebook\.com\/ads\/library/i.test(u) ? 'meta' : /tiktok\./i.test(u) ? 'tiktok' : 'link'
    setForm(novoForm({ origem, url: u }))
    setUrlColar('')
  }

  const guardar = async (): Promise<void> => {
    if (!form) return
    try {
      await window.api.spy.guardar({ espacoId: form.espacoId, origem: form.origem, url: form.url, anunciante: form.anunciante, inicio: form.inicio, dias: form.dias, tipo: form.tipo, estilos: form.estilos, nota: form.nota }, form.anexo)
      setForm(null)
      setAviso({ erro: false, texto: t('spy.saved', { sp: nomeEsp(form.espacoId) }) })
      onMudou()
      void carregarRecs()
    } catch (x) {
      falha(x)
    }
  }
  const trocaEstilo = (s: string): void => setForm((f) => (f ? { ...f, estilos: f.estilos.includes(s) ? f.estilos.filter((x) => x !== s) : [...f.estilos, s] } : f))
  const gravarEstilos = (l: string[]): void => { window.api.spy.guardarEstilos(l).then(setEstilos).catch(falha) }

  // ---- recomendacoes ----
  const mudarEstado = (r: Recomendacao, e: EstadoRec): void => {
    window.api.spy.estado(r.espacoId, r.id, e).then((n) => { setRecs((o) => o.map((x) => (x.id === n.id ? n : x))); onMudou() }).catch(falha)
  }
  const visiveis = useMemo(() => recs.filter((r) => (!fTipo || r.tipo === fTipo) && (!fEstado || r.estado === fEstado)), [recs, fTipo, fEstado])
  const nNovos = recs.filter((r) => r.estado === 'novo' && r.espacoId === espacoId).length

  // ---- seguidos: abre a pagina e conta os anuncios com inicio posterior a ultima visita (so os carregados) ----
  const abrirSeguido = (s: Seguido): void => {
    setLerSeg({ nome: s.nome, texto: t('spy.reading') })
    abrirUrl(s.url)
    setFonte('meta')
    setAba('explorar')
    window.setTimeout(() => {
      wv.current?.executeJavaScript(SCRIPT_COLETAR).then((r) => {
        const segs = Array.isArray(r) ? r.filter((x): x is string => typeof x === 'string') : []
        const { novos, lidos } = contarNovos(segs, s.ultimaVisita)
        const quando = s.ultimaVisita ? new Date(s.ultimaVisita).toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-GB') : ''
        setLerSeg({ nome: s.nome, texto: lidos === 0 ? t('spy.seg.cantRead') : !s.ultimaVisita ? t('spy.seg.first', { n: lidos }) : t('spy.seg.news', { n: novos, d: quando, m: lidos }) })
        return window.api.spy.visitar(espacoId, s.id, lidos === 0 || !s.ultimaVisita ? null : novos).then(setSeguidos)
      }).catch(() => setLerSeg({ nome: s.nome, texto: t('spy.seg.cantRead') }))
    }, 6000)
  }
  const seguir = (): void => {
    if (!nomeSeguir.trim()) return
    window.api.spy.seguir(espacoId, nomeSeguir).then((l) => { setSeguidos(l); setNomeSeguir('') }).catch(falha)
  }

  const emExplorar = aba === 'explorar'
  return (
    <div className="pad wide sp" data-spy>
      <div className="sp-bar">
        <div className="sp-tabs" role="tablist">
          {(['explorar', 'recs', 'seguidos'] as Aba[]).map((a) => (
            <button key={a} type="button" role="tab" aria-selected={aba === a} className={`tab ${aba === a ? 'on' : ''}`} data-spy-aba={a} onClick={() => setAba(a)}>
              {t(`spy.tab.${a}`)}
              {a === 'recs' && <span className="n">{recs.filter((r) => r.espacoId === espacoId).length}</span>}
              {a === 'seguidos' && <span className="n">{seguidos.length}</span>}
            </button>
          ))}
        </div>
        <span className="sp-space">{t('spy.space')}: <b>{nomeEsp(espacoId)}</b></span>
      </div>
      {aviso && <p className={aviso.erro ? 'err' : 'sp-ok'} role={aviso.erro ? 'alert' : 'status'} data-spy-aviso>{aviso.texto}</p>}

      {/* O navegador fica montado sempre (a sessao e a pagina nao se perdem ao trocar de aba) */}
      <div className="sp-cols" style={{ display: emExplorar ? undefined : 'none' }}>
        <div className="sp-browser">
          <div className="sp-src">
            {(['meta', 'tiktok', 'colar'] as Fonte[]).map((f) => (
              <button key={f} type="button" className={`tab ${fonte === f ? 'on' : ''}`} data-spy-fonte={f} onClick={() => { setFonte(f); if (f === 'meta') pesquisar(); if (f === 'tiktok') abrirUrl(URL_TIKTOK) }}>{t(`spy.src.${f}`)}</button>
            ))}
            <span style={{ flex: 1 }} />
            {fonte !== 'colar' && (
              escolhendo
                ? <button type="button" className="btn sm" data-spy-cancel onClick={cancelarEscolha}>{t('spy.cancel')}</button>
                : <button type="button" className="btn pri sm" data-spy-recomendar disabled={!pronto} onClick={() => void escolher()}>{t('spy.recommend')}</button>
            )}
          </div>
          {fonte === 'meta' && (
            <div className="sp-filtros">
              <input className="inp sp-q" data-spy-q value={q} placeholder={t('spy.search')} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') pesquisar() }} />
              <button type="button" className="btn sm" data-spy-buscar onClick={() => pesquisar()}>{t('spy.go')}</button>
              <button type="button" className="sp-chip" data-spy-pais onClick={() => { const n = PAISES[(PAISES.indexOf(pais) + 1) % PAISES.length] as string; setPais(n); pesquisar({ pais: n }) }}>{t('spy.country')}: {pais}</button>
              <button type="button" className={`sp-chip ${ativos60 ? 'on' : ''}`} data-spy-60 aria-pressed={ativos60} onClick={() => { setAtivos60(!ativos60); pesquisar({ ativos: !ativos60 }) }}>{t('spy.active60')}</button>
              <button type="button" className="sp-chip" data-spy-midia onClick={() => { const n = MIDIAS[(MIDIAS.indexOf(midia) + 1) % MIDIAS.length] as 'all' | 'image' | 'video'; setMidia(n); pesquisar({ midia: n }) }}>{t(`spy.media.${midia}`)}</button>
            </div>
          )}
          {lerSeg && fonte === 'meta' && <div className="sp-seg-info" data-spy-seg-info><b>{lerSeg.nome}</b> · {lerSeg.texto}</div>}
          {escolhendo && <div className="sp-pick" data-spy-pick>{t('spy.pickHint')}</div>}
          <div className="sp-wv" style={{ display: fonte === 'colar' ? 'none' : undefined }}>
            <webview ref={wv as unknown as React.Ref<HTMLElement>} src={urlBibliotecaMeta('serviços locais', { pais: 'PT' })} partition="persist:spy" webpreferences="contextIsolation=yes,nodeIntegration=no,sandbox=yes" className="sp-webview" />
          </div>
          {fonte === 'colar' && (
            <div className="sp-colar" onDragOver={(e) => e.preventDefault()} onDrop={aoSoltar} onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); void dosFicheiros(e.clipboardData.files) } }} data-spy-colar>
              <div className="sp-drop" tabIndex={0}>{t('spy.dropHint')}</div>
              <div className="sp-linha">
                <input className="inp" data-spy-url placeholder="https://…" value={urlColar} onChange={(e) => setUrlColar(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') usarLink() }} />
                <button type="button" className="btn sm" data-spy-usar-link onClick={usarLink}>{t('spy.useLink')}</button>
              </div>
            </div>
          )}
        </div>

        <div className="sp-form" data-spy-form>
          <h4>{t('spy.form.title')}</h4>
          {!form ? (
            <p className="sp-vazio" data-spy-form-vazio>{t('spy.form.empty')}</p>
          ) : (
            <>
              <div className="sp-cap">
                {form.preview ? <img src={form.preview} alt="" data-spy-preview /> : <div className="sp-nofoto">{form.nomeFicheiro ?? t('spy.noPreview')}</div>}
                <div className="sp-cap-meta">
                  <input className="inp" data-spy-anunciante value={form.anunciante} placeholder={t('spy.advertiser')} onChange={(e) => setForm({ ...form, anunciante: e.target.value })} />
                  <div className="sp-dias" data-spy-dias>{form.dias != null ? <><b>{form.dias}</b> {t('spy.daysLive')}</> : <span className="sp-mudo">{t('spy.noDays')}</span>}</div>
                </div>
              </div>
              <div className="ptitle">{t('spy.type')}</div>
              <div className="sp-chips">{TIPOS_REC.map((x) => <button key={x} type="button" className={`tab ${form.tipo === x ? 'on' : ''}`} data-spy-tipo={x} aria-pressed={form.tipo === x} onClick={() => setForm({ ...form, tipo: x })}>{t(`spy.tipo.${x}`)}</button>)}</div>
              <div className="ptitle">{t('spy.style')} <button type="button" className="sp-lnk" data-spy-edit-estilos onClick={() => setEditEstilos(!editEstilos)}>{editEstilos ? t('spy.done') : t('spy.edit')}</button></div>
              <div className="sp-chips">
                {estilos.map((s) => (
                  <span key={s} className="sp-estilo">
                    <button type="button" className={`tab ${form.estilos.includes(s) ? 'on' : ''}`} data-spy-estilo={s} aria-pressed={form.estilos.includes(s)} onClick={() => trocaEstilo(s)}>{s}</button>
                    {editEstilos && <button type="button" className="sp-x" aria-label={t('spy.remove')} onClick={() => gravarEstilos(estilos.filter((x) => x !== s))}>×</button>}
                  </span>
                ))}
                {editEstilos && <input className="inp sp-novo" data-spy-novo-estilo placeholder={t('spy.newStyle')} value={novoEstilo} onChange={(e) => setNovoEstilo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && novoEstilo.trim()) { gravarEstilos([...estilos, novoEstilo.trim()]); setNovoEstilo('') } }} />}
              </div>
              <div className="ptitle">{t('spy.forSpace')}</div>
              <div className="sp-chips">{espacos.map((e) => <button key={e.id} type="button" className={`tab ${form.espacoId === e.id ? 'on' : ''}`} data-spy-espaco={e.nome} aria-pressed={form.espacoId === e.id} onClick={() => setForm({ ...form, espacoId: e.id })}>{e.nome}</button>)}</div>
              <div className="ptitle">{t('spy.why')}</div>
              <textarea className="inp sp-nota" data-spy-nota rows={3} value={form.nota} placeholder={t('spy.whyHint')} onChange={(e) => setForm({ ...form, nota: e.target.value })} />
              <div className="sp-acoes">
                <button type="button" className="btn pri" data-spy-guardar onClick={() => void guardar()}>{t('spy.save')}</button>
                <button type="button" className="btn" onClick={() => setForm(null)}>{t('spy.discard')}</button>
              </div>
            </>
          )}
          <p className="sp-rodape">{t('spy.after')}</p>
        </div>
      </div>

      {aba === 'recs' && (
        <div data-spy-recs>
          <div className="sp-filtros sp-f2">
            <select className="inp" data-spy-f-espaco value={fEspaco} onChange={(e) => setFEspaco(Number(e.target.value))}>
              <option value={0}>{t('spy.f.allSpaces')}</option>
              {espacos.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </select>
            <select className="inp" data-spy-f-tipo value={fTipo} onChange={(e) => setFTipo(e.target.value as '' | TipoRec)}>
              <option value="">{t('spy.f.allTypes')}</option>
              {TIPOS_REC.map((x) => <option key={x} value={x}>{t(`spy.tipo.${x}`)}</option>)}
            </select>
            <select className="inp" data-spy-f-estado value={fEstado} onChange={(e) => setFEstado(e.target.value as '' | EstadoRec)}>
              <option value="">{t('spy.f.allStatus')}</option>
              {ESTADOS_REC.map((x) => <option key={x} value={x}>{t(`spy.st.${x}`)}</option>)}
            </select>
            <span className="sp-mudo">{t('spy.f.count', { n: visiveis.length, novos: nNovos })}</span>
          </div>
          {visiveis.length === 0 ? <p className="sp-vazio" data-spy-recs-vazio>{t('spy.recs.empty')}</p> : (
            <div className="tbl">
              <table>
                <thead><tr><th>{t('spy.col.ad')}</th><th>{t('spy.col.adv')}</th><th>{t('spy.col.type')}</th><th>{t('spy.col.styles')}</th><th>{t('spy.col.note')}</th><th>{t('spy.col.status')}</th></tr></thead>
                <tbody>
                  {visiveis.map((r) => (
                    <tr key={r.id} data-spy-rec={r.id} data-spy-rec-estado={r.estado}>
                      <td>{r.ficheiros.some((f) => /\.(png|jpe?g|webp|gif)$/i.test(f)) ? <img className="sp-thumb" src={`adscale-rec://${r.id}/ref`} alt="" /> : <div className="sp-thumb sp-nofoto">{r.tipo === 'video' ? '▶' : '·'}</div>}</td>
                      <td><b>{r.anunciante || '—'}</b>{r.dias != null && <> · <b className="sp-lima">{r.dias}</b> {t('spy.daysShort')}</>}<div className="sp-mudo">{nomeEsp(r.espacoId)} · {t(`spy.origin.${r.origem}`)}</div></td>
                      <td>{t(`spy.tipo.${r.tipo}`)}</td>
                      <td>{r.estilos.map((s) => <span key={s} className="sp-chip static">{s}</span>)}</td>
                      <td className="sp-notacel">{r.nota || <span className="sp-mudo">—</span>}</td>
                      <td>
                        <span className="sp-est"><span className="dot" style={{ background: COR_ESTADO[r.estado] }} />
                          <select className="sp-sel" aria-label={t('spy.col.status')} data-spy-estado value={r.estado} onChange={(e) => mudarEstado(r, e.target.value as EstadoRec)}>
                            {ESTADOS_REC.map((x) => <option key={x} value={x}>{t(`spy.st.${x}`)}</option>)}
                          </select>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {aba === 'seguidos' && (
        <div data-spy-seguidos>
          <p className="sp-mudo">{t('spy.seg.hint', { sp: nomeEsp(espacoId) })}</p>
          {seguidos.length === 0 && <p className="sp-vazio" data-spy-seg-vazio>{t('spy.seg.empty')}</p>}
          {seguidos.length > 0 && (
            <div className="tbl">
              <table>
                <thead><tr><th>{t('spy.seg.adv')}</th><th>{t('spy.seg.last')}</th><th>{t('spy.seg.new')}</th><th /></tr></thead>
                <tbody>
                  {seguidos.map((s) => (
                    <tr key={s.id} data-spy-seg={s.nome}>
                      <td><b>{s.nome}</b></td>
                      <td>{s.ultimaVisita ? new Date(s.ultimaVisita).toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-GB') : <span className="sp-mudo">{t('spy.seg.never')}</span>}</td>
                      <td>{s.ultimosNovos != null ? <b className="sp-lima">{s.ultimosNovos}</b> : <span className="sp-mudo">—</span>}</td>
                      <td className="sp-dir">
                        <button type="button" className="btn sm pri" data-spy-seg-abrir={s.nome} onClick={() => abrirSeguido(s)}>{t('spy.seg.open')}</button>
                        <button type="button" className="btn sm" aria-label={t('spy.remove')} onClick={() => window.api.spy.arquivarSeguido(espacoId, s.id).then(setSeguidos).catch(falha)}>×</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="sp-linha" style={{ marginTop: 12 }}>
            <input className="inp" data-spy-seg-nome value={nomeSeguir} placeholder={t('spy.seg.add')} onChange={(e) => setNomeSeguir(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') seguir() }} />
            <button type="button" className="btn sm" data-spy-seg-seguir onClick={seguir}>{t('spy.seg.follow')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
