import { useEffect, useMemo, useState } from 'react'
import { Check } from 'lucide-react'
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

export function Ads({ espacoId, espacoNome, criativos, estados, camp, picked, setPicked, msg, onAbrir, onCriar }: {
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

  return (
    <>
      <div className="bar">
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'all'} className={`tab ${tab === 'all' ? 'on' : ''}`} onClick={() => setTab('all')}>{t('st.all')}<span className="n">{base.length}</span></button>
          {ESTK.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{t(`st.${k}`)}<span className="n">{conta(k)}</span></button>
          ))}
        </div>
        <span style={{ flex: 1 }} />
        <div className="tabs">
          <label className="pillsel"><span>{t('ads.campaign')}:</span>
            <select value={campAtiva} onChange={(e) => setFCamp(e.target.value)} disabled={!!camp}>
              <option value="">{t('ads.all')}</option>
              {nichos.map((n) => <option key={n} value={n}>{nome(n)}</option>)}
            </select>
          </label>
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
              <div key={c.id} className="acard">
                <div className="thw">
                  <button type="button" className="ath" onClick={() => onAbrir(c, k)} aria-label={c.codigo}>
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
    </>
  )
}
