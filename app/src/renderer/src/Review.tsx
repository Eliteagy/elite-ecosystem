import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MetricaCriativo } from '../../shared/meta'
import { Check, X } from 'lucide-react'
import type { Criativo, Dimensao, FiltroCriativo, Validacao, Veredicto } from '../../shared/tipos'
import { DIMENSOES, calcularEstado } from '../../shared/validacao'
import { winnerNn } from '../../shared/biblioteca'
import { camposPorOmissao, modeloPorId } from '../../shared/criativos/templates'
import { Previa } from './Criativos'
import { useT } from './i18n'
import { Badge, COR_EST, VazioEspaco, useBiblioteca, useRefs, type EstK } from './ui'

type Julg = Partial<Record<Dimensao, { v: Veredicto; m?: string }>>
const msg = (x: unknown): string => (x instanceof Error ? x.message : String(x))

/** Ultimo veredicto de cada dimensao a partir do historico (so por acrescimo; o ultimo manda). */
const ultimos = (h: Validacao[]): Julg => {
  const j: Julg = {}
  for (const v of [...h].sort((a, b) => a.id - b.id)) j[v.dimensao] = v.motivo ? { v: v.veredicto, m: v.motivo } : { v: v.veredicto }
  return j
}

export function Review({ espacoId, espacoNome, selId, onMudou, onCriar, onAtual }: { espacoId: number; espacoNome: string; selId: number | null; onMudou: () => Promise<void> | void; onCriar: () => void; onAtual?: (c: Criativo | null) => void }) {
  const { t, lang } = useT()
  const [fila, setFila] = useState<Criativo[] | null>(null)
  const [i, setI] = useState(0)
  const [julg, setJulg] = useState<Julg>({})
  const [previo, setPrevio] = useState<Julg>({})
  const [filtro, setFiltro] = useState<FiltroCriativo | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aGuardar, setAGuardar] = useState(false)
  const atual = fila?.[i] ?? null
  useEffect(() => {
    onAtual?.(atual)
  }, [atual, onAtual])
  const bib = useBiblioteca()
  const refs = useRefs(600)

  const carregar = useCallback(async (): Promise<Criativo[]> => {
    const f = await window.api.validacao.fila({ espacoId })
    setFila(f)
    return f
  }, [espacoId])
  useEffect(() => {
    setFila(null)
    setI(0)
    carregar().then((f) => {
      const k = selId === null ? -1 : f.findIndex((c) => c.id === selId)
      if (k >= 0) setI(k)
    }).catch((e: unknown) => setErro(msg(e)))
  }, [carregar, selId])

  const c = fila && fila.length ? (fila[Math.min(i, fila.length - 1)] ?? null) : null
  const cid = c?.id ?? null
  const [metricas, setMetricas] = useState<MetricaCriativo[]>([])
  useEffect(() => {
    let vivo = true
    window.api.meta.metricas(espacoId).then((m) => { if (vivo) setMetricas(m) }).catch(() => undefined)
    return () => { vivo = false }
  }, [espacoId, cid])
  const naMeta = c ? (metricas.find((x) => x.codigo.toLowerCase() === c.codigo.toLowerCase()) ?? null) : null
  const dinheiro = (v: number | null, moeda: string | null): string => (v === null ? '—' : new Intl.NumberFormat(lang === 'pt' ? 'pt-PT' : 'en-GB', { style: 'currency', currency: moeda || 'EUR' }).format(v))
  useEffect(() => {
    if (cid === null) return
    let vivo = true
    setJulg({})
    setPrevio({})
    window.api.validacao.historico(cid).then((h) => {
      if (!vivo) return
      const u = ultimos(h)
      setJulg(u)
      setPrevio(u)
    }).catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [cid])
  useEffect(() => {
    if (!c) return
    const m = modeloPorId(c.modelo)
    if (!m) return
    window.api.criativos.filtrar(c.espacoId, m.id, { ...camposPorOmissao(m), ...c.campos }).then(setFiltro).catch(() => setFiltro(null))
  }, [c])

  const julgadas = DIMENSOES.filter((d) => julg[d.codigo])
  const faltaMotivo = julgadas.filter((d) => julg[d.codigo]?.v === 'nao' && !julg[d.codigo]?.m)
  const estado = useMemo(() => calcularEstado(Object.fromEntries(julgadas.map((d) => [d.codigo, julg[d.codigo]?.v]))), [julg, julgadas])
  const estK: EstK = estado === 'aprovado' ? 'approved' : estado === 'a_refazer' ? 'redo' : estado === 'morto' ? 'dead' : 'review'
  const dica = !julgadas.length ? t('rev.nothingJudged') : estado === 'morto' ? t('rev.deadHint') : estado === 'a_refazer' ? t('rev.redoHint') : estado === 'aprovado' ? t('rev.approvedHint') : t('rev.needIdea')

  const marcar = (d: Dimensao, v: Veredicto): void => setJulg((o) => ({ ...o, [d]: o[d]?.v === v ? undefined : { v } }))
  const guardarSeguinte = useCallback(async (): Promise<void> => {
    if (!c || aGuardar || faltaMotivo.length) return
    setAGuardar(true)
    setErro(null)
    try {
      for (const d of julgadas) {
        const j = julg[d.codigo]
        const p = previo[d.codigo]
        if (!j || (p && p.v === j.v && (p.m ?? '') === (j.m ?? ''))) continue
        await window.api.validacao.validar(c.id, d.codigo, j.v, j.m)
      }
      const antes = i
      const f = await carregar()
      await onMudou()
      setI(f.length ? (antes + 1) % f.length : 0)
    } catch (e) {
      setErro(t('rev.err', { e: msg(e) }))
    } finally {
      setAGuardar(false)
    }
  }, [c, aGuardar, faltaMotivo.length, julgadas, julg, previo, i, carregar, onMudou, t])

  const vivo = useRef({ c, julg, guardarSeguinte })
  vivo.current = { c, julg, guardarSeguinte }
  useEffect(() => {
    const h = (e: KeyboardEvent): void => {
      const alvo = e.target as HTMLElement
      if (alvo.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName) || e.ctrlKey || e.metaKey || !vivo.current.c) return
      if (e.key === 'a' || e.key === 'A') setJulg(Object.fromEntries(DIMENSOES.map((d) => [d.codigo, { v: 'ok' as Veredicto }])))
      else if (/^[1-6]$/.test(e.key)) {
        const d = DIMENSOES[Number(e.key) - 1]?.codigo
        if (d) setJulg((o) => ({ ...o, [d]: !o[d] ? { v: 'ok' } : o[d]?.v === 'ok' ? { v: 'nao' } : undefined }))
      } else if (e.key === 'ArrowRight') void vivo.current.guardarSeguinte()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  if (erro && !fila) return <p className="err pad">{erro}</p>
  if (!fila) return <p className="hint pad">{t('ads.loading')}</p>
  if (!c) return <VazioEspaco espaco={espacoNome} o={t('empty.review')} onCriar={onCriar} />

  const nomeNicho = (n: string): string => (t(`nicho.${n}`) === `nicho.${n}` ? n : t(`nicho.${n}`))
  const m = modeloPorId(c.modelo)
  const nn = winnerNn(c.codigo)
  const w = nn ? bib?.vencedores.find((x) => x.nn === nn) : undefined
  const refImg = nn ? refs[nn] : undefined
  const larg = c.formato === 'story' ? 'min(100%, 34vh)' : 'min(100%, 50vh)'

  return (
    <div className="rev">
      <div className="queue" aria-label={t('rev.queue')}>
        {fila.map((x, k) => {
          const mm = modeloPorId(x.modelo)
          return (
            <button key={x.id} type="button" className={`qi ${k === i ? 'on' : ''}`} onClick={() => setI(k)}>
              <span className="qth">{mm ? <Previa modelo={mm} campos={{ ...camposPorOmissao(mm), ...x.campos }} formato={x.formato} fotoLargura={160} /> : null}</span>
              <span className="qm">
                <span className="qa">{x.codigo}</span>
                <span className="qb">{mm?.nome ?? x.modelo} · {t(x.formato === 'story' ? 'ads.story' : 'ads.feed')}</span>
              </span>
            </button>
          )
        })}
      </div>

      <div className="stage">
        <div className="hd">
          <b>{c.codigo}</b>
          <span className="mut">{m?.nome ?? c.modelo} · {t(c.formato === 'story' ? 'ads.story' : 'ads.feed')} · {c.autor}</span>
          <span style={{ flex: 1 }} />
          <span className="mut">{t('rev.of', { i: Math.min(i, fila.length - 1) + 1, n: fila.length })}</span>
        </div>
        <div className={`cmp ${refImg ? '' : 'solo'}`}>
          {refImg && (
            <div className="pane">
              <span className="lb r">{t('rev.original')}</span>
              <img src={refImg} alt={t('rev.original')} style={{ maxHeight: '58vh' }} />
              <span className="cap">{w ? `${w.anunciante}${w.dias ? ` · ${t('rev.daysLive', { n: w.dias })}` : ''}` : ''}</span>
            </div>
          )}
          <div className="pane">
            <span className="lb o">{t('rev.ours')}</span>
            <div style={{ width: larg }} className="big">{m && <Previa modelo={m} campos={{ ...camposPorOmissao(m), ...c.campos }} formato={c.formato} fotoLargura={720} />}</div>
            <span className="cap">{nomeNicho(c.nicho)}</span>
          </div>
        </div>
      </div>

      <div className="judge">
        <h3>{t('rev.details')}</h3>
        <dl className="dmeta">
          <dt>{t('rev.code')}</dt><dd>{c.codigo}</dd>
          <dt>{t('rev.template')}</dt><dd>{m?.nome ?? c.modelo}</dd>
          <dt>{t('rev.campaign')}</dt><dd>{nomeNicho(c.nicho)}</dd>
          <dt>{t('rev.author')}</dt><dd>{c.autor}</dd>
          <dt>{t('rev.format')}</dt><dd>{c.formato}</dd>
          <dt>{t('rev.copy')}</dt><dd>{c.autor === 'dono' ? t('rev.copyYours') : t('rev.copyDraft')}</dd>
          <dt>{t('rev.meta')}</dt>
          <dd data-rev-meta={naMeta ? 'sim' : 'nao'}>
            {naMeta ? (
              <>
                {t('rev.meta.row', { g: dinheiro(naMeta.gasto, naMeta.moeda), c: naMeta.ctr === null ? '—' : `${naMeta.ctr.toLocaleString(lang === 'pt' ? 'pt-PT' : 'en-GB', { maximumFractionDigits: 2 })}%`, p: dinheiro(naMeta.cpl, naMeta.moeda) })}
                <br /><span className="mut">{t('rev.meta.leads', { n: naMeta.leads, q: new Date(naMeta.lidoEm).toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-GB') })}</span>
              </>
            ) : <span className="mut">{t('rev.meta.none')}</span>}
          </dd>
          <dt>{t('rev.filter')}</dt>
          <dd><span style={{ color: filtro?.bloqueado ? 'var(--no)' : 'var(--ok)' }}>{t('rev.blocks', { n: filtro ? Object.values(filtro.campos).reduce((s, f) => s + f.bloqueios.length, 0) : 0 })}</span></dd>
        </dl>
        <h3>{t('rev.verdict')}</h3>
        {DIMENSOES.map((d, k) => {
          const x = julg[d.codigo]
          return (
            <div key={d.codigo} className="dim">
              <div className="row">
                <span className="k">{k + 1}</span>
                <span className="nm">{t(`dim.${d.codigo}`)}</span>
                <button type="button" className={`vb ok ${x?.v === 'ok' ? 'on' : ''}`} onClick={() => marcar(d.codigo, 'ok')} data-v={`${d.codigo}:ok`} aria-label={`${t(`dim.${d.codigo}`)} ${t('rev.approve')}`}><Check strokeWidth={2.4} /></button>
                <button type="button" className={`vb no ${x?.v === 'nao' ? 'on' : ''}`} onClick={() => marcar(d.codigo, 'nao')} data-v={`${d.codigo}:nao`} aria-label={`${t(`dim.${d.codigo}`)} ${t('rev.reject')}`}><X strokeWidth={2.4} /></button>
              </div>
              <div className="hint2">{t(`dimq.${d.codigo}`)}</div>
              {x?.v === 'nao' && (
                <>
                  <div className="chips">
                    {d.motivos.map((mo) => (
                      <button key={mo} type="button" className={`chip ${x.m === mo ? 'on' : ''}`} onClick={() => setJulg((o) => ({ ...o, [d.codigo]: { v: 'nao', m: mo } }))}>{mo}</button>
                    ))}
                  </div>
                  {!x.m && <div className="need">{t('rev.needReason')}</div>}
                </>
              )}
            </div>
          )
        })}
        <div className="verdict">
          <div className="s"><span className="dot" style={{ background: COR_EST[estK] }} /><Badge k={estK} className="plain" /></div>
          <div className="x">{dica}</div>
          {erro && <div className="need" style={{ margin: 0 }}>{erro}</div>}
          <button type="button" className={`btn ${faltaMotivo.length ? '' : 'pri'}`} disabled={!!faltaMotivo.length || aGuardar} onClick={() => void guardarSeguinte()} data-next>
            {aGuardar ? t('rev.saving') : t('rev.saveNext')}
          </button>
          <span className="x">{t('rev.telegram')} <span className="kbd">ADS: 1 ok</span> <span className="kbd">ADS: 2 c✗ não sou eu</span></span>
        </div>
      </div>
    </div>
  )
}
