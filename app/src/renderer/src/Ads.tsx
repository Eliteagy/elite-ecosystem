import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, LayoutGrid, Pencil, ClipboardCheck, X } from 'lucide-react'
import type { AutorCriativo, Criativo, EstadoValidacao } from '../../shared/tipos'
import type { MetricaCriativo } from '../../shared/meta'
import { camposPorOmissao, modeloPorId } from '../../shared/criativos/templates'
import { Previa } from './Criativos'
import { useT } from './i18n'
import { Badge, ESTK, VazioEspaco, estK, COR_EST, type EstK } from './ui'

export interface MsgLote {
  texto: string
  fora: Array<{ codigo: string; motivo: string }>
  erro?: boolean
}

export function Ads({ espacoId, espacoNome, criativos, estados, camp, picked, setPicked, msg, onAbrir, onCriar, onCamp }: {
  espacoId: number
  espacoNome: string
  criativos: Criativo[] | null
  estados: Record<number, EstadoValidacao>
  camp: string
  picked: Set<number>
  setPicked: (s: Set<number>) => void
  msg: MsgLote | null
  onAbrir: (c: Criativo, k: EstK) => void
  onCriar: () => void
  onCamp: (n: string) => void
}) {
  const { t, lang } = useT()
  const [metricas, setMetricas] = useState<MetricaCriativo[]>([])
  useEffect(() => {
    let vivo = true
    window.api.meta.metricas(espacoId).then((m) => { if (vivo) setMetricas(m) }).catch(() => undefined)
    return () => { vivo = false }
  }, [espacoId])
  const loc = lang === 'pt' ? 'pt-PT' : 'en-GB'
  const dinheiro = (v: number | null, moeda: string | null): string => (v === null ? '—' : new Intl.NumberFormat(loc, { style: 'currency', currency: moeda || 'EUR' }).format(v))
  const [tab, setTab] = useState<'all' | EstK>('all')
  const [fFormato, setFFormato] = useState('')
  const [fAutor, setFAutor] = useState('')
  const [fCamp, setFCamp] = useState('')
  // Sem campanha escolhida abre a lista de campanhas; "Ver todos" mostra a grelha de todos os anúncios.
  const [todos, setTodos] = useState(false)
  const [sel, setSel] = useState<number | null>(null)
  useEffect(() => setSel(null), [camp])
  const lista = criativos ?? []
  const campAtiva = camp || fCamp
  const base = useMemo(
    () => lista.filter((c) => (!campAtiva || c.nicho === campAtiva) && (!fFormato || c.formato === fFormato) && (!fAutor || c.autor === fAutor)),
    [lista, campAtiva, fFormato, fAutor],
  )
  const conta = (k: EstK): number => base.filter((c) => estK(c, estados) === k).length
  const vis = tab === 'all' ? base : base.filter((c) => estK(c, estados) === tab)
  const nichos = [...new Set(lista.map((c) => c.nicho))]
  const autores = [...new Set(lista.map((c) => c.autor))] as AutorCriativo[]
  const alterna = (id: number): void => {
    const s = new Set(picked)
    if (s.has(id)) s.delete(id)
    else s.add(id)
    setPicked(s)
  }

  if (criativos && !lista.length) return <VazioEspaco espaco={espacoNome} o={t('empty.ads')} onCriar={onCriar} />
  const nome = (n: string): string => t(`nicho.${n}`) === `nicho.${n}` ? n : t(`nicho.${n}`)

  if (!camp && !todos && criativos) {
    return <Campanhas lista={lista} estados={estados} metricas={metricas} dinheiro={dinheiro} nome={nome} onCamp={onCamp} onTodos={() => setTodos(true)} onCriar={onCriar} />
  }
  const escolhido = sel === null ? null : lista.find((c) => c.id === sel) ?? null

  return (
    <div className={`ads-wrap ${escolhido ? 'com-insp' : ''}`}>
    <div className="ads-col">
      <div className="ads-h">
        <button type="button" className="ads-voltar" onClick={() => { setTodos(false); if (camp) onCamp('') }}><ChevronLeft size={15} />{t('nav.campaigns')}</button>
        <h2>{camp ? nome(camp) : t('ads.allAds')}</h2>
      </div>
      <div className="bar">
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'all'} className={`tab ${tab === 'all' ? 'on' : ''}`} onClick={() => setTab('all')}>{t('st.all')}<span className="n">{base.length}</span></button>
          {ESTK.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{t(`st.${k}`)}<span className="n">{conta(k)}</span></button>
          ))}
        </div>
        <span style={{ flex: 1 }} />
        <div className="tabs">
          {!camp && (
            <label className="pillsel"><span>{t('ads.campaign')}:</span>
              <select value={campAtiva} onChange={(e) => setFCamp(e.target.value)}>
                <option value="">{t('ads.all')}</option>
                {nichos.map((n) => <option key={n} value={n}>{nome(n)}</option>)}
              </select>
            </label>
          )}
          <label className="pillsel"><span>{t('ads.format')}:</span>
            <select value={fFormato} onChange={(e) => setFFormato(e.target.value)}>
              <option value="">{t('ads.all')}</option><option value="feed">{t('ads.feed')}</option><option value="story">{t('ads.story')}</option>
            </select>
          </label>
          <label className="pillsel"><span>{t('ads.author')}:</span>
            <select value={fAutor} onChange={(e) => setFAutor(e.target.value)}>
              <option value="">{t('ads.all')}</option>
              {autores.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
        </div>
      </div>
      <p className="note2">{t('ads.hint')}</p>
      {msg && (
        <div className={`aviso ${msg.erro ? 'bad' : ''}`} role="status">
          <b>{msg.texto}</b>
          {msg.fora.length > 0 && (
            <ul>{msg.fora.map((f) => <li key={f.codigo}><span className="mono">{f.codigo}</span> · {f.motivo}</li>)}</ul>
          )}
        </div>
      )}
      {!criativos ? <p className="hint pad">{t('ads.loading')}</p> : vis.length ? (
        <div className="agrid">
          {vis.map((c) => {
            const k = estK(c, estados)
            const m = modeloPorId(c.modelo)
            const on = picked.has(c.id)
            return (
              <div key={c.id} className={`acard ${sel === c.id ? 'sel' : ''}`}>
                <div className="thw">
                  <button type="button" className="ath" onClick={() => setSel(sel === c.id ? null : c.id)} onDoubleClick={() => onAbrir(c, k)} aria-label={c.codigo} aria-pressed={sel === c.id}>
                    {m && <Previa modelo={m} campos={{ ...camposPorOmissao(m), ...c.campos }} formato={c.formato} fotoLargura={360} />}
                  </button>
                  <Badge k={k} className="tl" />
                  <span className="bd tr">{t(c.formato === 'story' ? 'ads.story' : 'ads.feed')}</span>
                  <button type="button" role="checkbox" aria-checked={on} aria-label={t('ads.select', { c: c.codigo })} className={`ckb ${on ? 'on' : ''}`} onClick={() => alterna(c.id)}>{on && <Check strokeWidth={3} />}</button>
                </div>
                <span className="t1">{c.codigo}</span>
                {(() => {
                  const nm = metricas.find((x) => x.codigo.toLowerCase() === c.codigo.toLowerCase())
                  return nm ? <span className="t2 meta-row" data-ad-meta>{t('ads.meta.row', { g: dinheiro(nm.gasto, nm.moeda), c: nm.ctr === null ? '—' : `${nm.ctr.toLocaleString(loc, { maximumFractionDigits: 2 })}%`, p: dinheiro(nm.cpl, nm.moeda) })}</span> : null
                })()}
                <span className="t2"><span>{m?.nome ?? c.modelo}</span><span>·</span><span>{c.autor}</span>{k === 'redo' && <span style={{ color: COR_EST.redo }}>{t('st.redo')}</span>}</span>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="vazio"><div><b>{t('empty.nothingState')}</b>{t('empty.nothingStateSub')}</div></div>
      )}
    </div>
      {escolhido && (() => {
        const k = estK(escolhido, estados)
        const m = modeloPorId(escolhido.modelo)
        return (
          <aside className="ads-insp" aria-label={t('ads.preview')}>
            <div className="insp-h">
              <div><b>{t('ads.preview')}</b><span className="mono">{escolhido.codigo}</span></div>
              <button type="button" className="icobtn" aria-label={t('common.close')} onClick={() => setSel(null)}><X size={15} /></button>
            </div>
            <div className="insp-prev">{m && <Previa modelo={m} campos={{ ...camposPorOmissao(m), ...escolhido.campos }} formato={escolhido.formato} fotoLargura={520} />}</div>
            <dl className="insp-dl">
              <dt>{t('ads.state')}</dt><dd><Badge k={k} /></dd>
              <dt>{t('ads.campaign')}</dt><dd>{nome(escolhido.nicho)}</dd>
              <dt>Template</dt><dd>{m?.nome ?? escolhido.modelo}</dd>
              <dt>{t('ads.format')}</dt><dd>{t(escolhido.formato === 'story' ? 'ads.story' : 'ads.feed')}</dd>
              <dt>{t('ads.author')}</dt><dd>{escolhido.autor}</dd>
            </dl>
            <div className="insp-acts">
              <button type="button" className="btn pri" onClick={() => onAbrir(escolhido, 'review')}><ClipboardCheck size={14} />{t('ads.validate')}</button>
              <button type="button" className="btn" onClick={() => onAbrir(escolhido, 'approved')}><Pencil size={14} />{t('ads.edit')}</button>
            </div>
          </aside>
        )
      })()}
    </div>
  )
}

/** Primeiro ecrã de Anúncios: uma linha por campanha, com miniaturas reais e contadores por estado. */
function Campanhas({ lista, estados, metricas, dinheiro, nome, onCamp, onTodos, onCriar }: {
  lista: Criativo[]
  estados: Record<number, EstadoValidacao>
  metricas: MetricaCriativo[]
  dinheiro: (v: number | null, moeda: string | null) => string
  nome: (n: string) => string
  onCamp: (n: string) => void
  onTodos: () => void
  onCriar: () => void
}) {
  const { t } = useT()
  const [filtro, setFiltro] = useState<'todas' | 'ativas' | 'validar'>('todas')
  const camps = useMemo(() => {
    const g = new Map<string, Criativo[]>()
    for (const c of lista) g.set(c.nicho, [...(g.get(c.nicho) ?? []), c])
    return [...g].map(([n, cs]) => {
      const por = (k: EstK): number => cs.filter((c) => estK(c, estados) === k).length
      const ms = metricas.filter((m) => cs.some((c) => c.codigo.toLowerCase() === m.codigo.toLowerCase()) && m.gasto !== null)
      const gasto = ms.length ? ms.reduce((a, m) => a + (m.gasto ?? 0), 0) : null
      return { n, cs, review: por('review'), redo: por('redo'), approved: por('approved'), live: por('live'), gasto, moeda: ms[0]?.moeda ?? null }
    }).sort((a, b) => b.cs.length - a.cs.length)
  }, [lista, estados, metricas])
  const vis = camps.filter((c) => filtro === 'todas' || (filtro === 'ativas' ? c.live > 0 : c.review + c.redo > 0))
  const pills = (c: (typeof camps)[number]): Array<[EstK, number]> => ([['review', c.review], ['redo', c.redo], ['approved', c.approved], ['live', c.live]] as Array<[EstK, number]>).filter(([, n]) => n > 0)
  return (
    <div className="camps">
      <div className="camps-h">
        <h2>{t('nav.campaigns')}</h2>
        <span className="sp" />
        <button type="button" className="btn ghost" onClick={onTodos}><LayoutGrid size={14} />{t('ads.allAds')} <span className="n">{lista.length}</span></button>
        <button type="button" className="btn pri" onClick={onCriar}>{t('top.newAd')}</button>
      </div>
      <div className="segm" role="tablist">
        {(['todas', 'ativas', 'validar'] as const).map((f) => (
          <button key={f} type="button" role="tab" aria-selected={filtro === f} className={filtro === f ? 'on' : ''} onClick={() => setFiltro(f)}>{t(`camps.${f}`)}</button>
        ))}
      </div>
      {vis.length ? (
        <ul className="camp-list">
          {vis.map((c, j) => (
            <li key={c.n}>
              <button type="button" className="camp-row" onClick={() => onCamp(c.n)}>
                <span className="camp-stack" aria-hidden>
                  {c.cs.slice(0, 3).map((x, i) => {
                    const m = modeloPorId(x.modelo)
                    return <span key={x.id} className={`st st${i}`}>{m && <Previa modelo={m} campos={{ ...camposPorOmissao(m), ...x.campos }} formato="feed" fotoLargura={160} />}</span>
                  })}
                </span>
                <span className="camp-txt">
                  <span className="camp-nm"><i className="dot" style={{ background: COR_CAMP[j % COR_CAMP.length] }} />{nome(c.n)}</span>
                  <span className="camp-pills">
                    {pills(c).map(([k, n]) => <span key={k} className="cpill"><i style={{ background: COR_EST[k] }} />{n} {t(`st.${k}`).toLowerCase()}</span>)}
                  </span>
                </span>
                <span className="camp-dir">
                  <span className="lbl">{c.gasto !== null ? t('camps.spend') : t('camps.ads')}</span>
                  <b>{c.gasto !== null ? dinheiro(c.gasto, c.moeda) : c.cs.length}</b>
                </span>
                <ChevronRight className="camp-chev" size={16} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="vazio"><div><b>{t('empty.nothingState')}</b>{t('empty.nothingStateSub')}</div></div>
      )}
    </div>
  )
}

const COR_CAMP = ['#4CC38A', '#8AB4F8', '#E8B93A', '#C58AF9', '#F28B82', '#78D9EC']
