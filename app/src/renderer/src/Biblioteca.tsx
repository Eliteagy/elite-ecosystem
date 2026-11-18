import { useEffect, useMemo, useState } from 'react'
import type { Criativo, EstadoValidacao, LinhaPlacar, Marca, MeuTemplate } from '../../shared/tipos'
import { diasNoAr, winnerNn, type RegistoVeredicto, type Vencedor, type VeredictoVencedor } from '../../shared/biblioteca'
import { DIMENSOES } from '../../shared/validacao'
import { CAMPOS_FICHA, CAMPOS_LINHA, FICHA_MAX, contarPreenchidos, fichaVazia, type Ficha } from '../../shared/ficha'
import { camposPorOmissao, modeloPorId } from '../../shared/criativos/templates'
import { Previa } from './Criativos'
import { useT } from './i18n'
import { VazioEspaco, useBiblioteca, useRefs } from './ui'

const NATIVOS = /_EST_[FGHIJ]\d$/

// ================================================================= Templates
export function Templates({ espacoId, espacoNome, criativos, estados, onCriar, onAbrir, onAbrirMeu }: {
  espacoId: number
  onAbrirMeu: (m: MeuTemplate) => void
  espacoNome: string
  criativos: Criativo[] | null
  estados: Record<number, EstadoValidacao>
  onCriar: () => void
  onAbrir: (c: Criativo) => void
}) {
  const { t } = useT()
  const bib = useBiblioteca()
  const [meus, setMeus] = useState<MeuTemplate[]>([])
  useEffect(() => {
    void window.api.criativos.meusTemplates(espacoId).then(setMeus)
  }, [espacoId])
  const grupos = useMemo(() => {
    const porModelo = new Map<string, Criativo[]>()
    for (const c of criativos ?? []) porModelo.set(c.modelo, [...(porModelo.get(c.modelo) ?? []), c])
    const g: Record<'win' | 'dense' | 'nat', Array<{ modelo: string; cs: Criativo[] }>> = { win: [], dense: [], nat: [] }
    for (const [modelo, cs] of porModelo) {
      const k = cs.some((c) => winnerNn(c.codigo)) ? 'win' : cs.every((c) => NATIVOS.test(c.codigo)) ? 'nat' : 'dense'
      g[k].push({ modelo, cs })
    }
    return g
  }, [criativos])

  if (criativos && !criativos.length) return <VazioEspaco espaco={espacoNome} o={t('empty.templates')} onCriar={onCriar} />
  const secoes = [['win', 'tpl.winners', 'tpl.winnersSub'], ['dense', 'tpl.dense', 'tpl.denseSub'], ['nat', 'tpl.native', 'tpl.nativeSub']] as const
  return (
    <>
      {meus.length > 0 && (
        <section data-sec="meus">
          <div className="tcat">{t('cz.mine')}<span>{t('cz.mineSub')}</span></div>
          <div className="agrid">
            {meus.map((m) => {
              const mod = modeloPorId(m.modelo)
              return (
                <div key={m.id} className="acard">
                  <button type="button" className="ath" data-meu={m.id} onClick={() => onAbrirMeu(m)} aria-label={m.nome}>
                    {mod && <Previa modelo={mod} campos={{ ...camposPorOmissao(mod), ...m.campos }} formato={m.formato} fotoLargura={360} />}
                  </button>
                  <span className="t1">{m.nome}</span>
                  <span className="t2">{mod?.nome ?? m.modelo}</span>
                </div>
              )
            })}
          </div>
        </section>
      )}
      {secoes.map(([k, tit, sub]) =>
        grupos[k].length ? (
          <section key={k}>
            <div className="tcat">{t(tit)}<span>{t(sub)}</span></div>
            <div className="agrid">
              {grupos[k].map(({ modelo, cs }) => {
                const m = modeloPorId(modelo)
                const rep = cs[0] as Criativo
                const ap = cs.filter((c) => estados[c.id] === 'aprovado').length
                const nn = winnerNn(rep.codigo)
                const w = nn ? bib?.vencedores.find((v) => v.nn === nn) : undefined
                return (
                  <div key={modelo} className="acard">
                    <button type="button" className="ath" onClick={() => onAbrir(rep)} aria-label={m?.nome ?? modelo}>
                      {m && <Previa modelo={m} campos={{ ...camposPorOmissao(m), ...rep.campos }} formato={rep.formato} fotoLargura={360} />}
                    </button>
                    <span className="bd tl">{t('tpl.approved')} <span className="rate">{ap}/{cs.length}</span></span>
                    <span className="t1">{m?.nome ?? modelo}</span>
                    <span className="t2">{w ? `${w.anunciante}${w.dias ? ` · ${t('tpl.days', { n: w.dias })}` : ''}` : rep.codigo}</span>
                  </div>
                )
              })}
            </div>
          </section>
        ) : null,
      )}
    </>
  )
}

// ================================================================= Winners
function Campo({ k, v }: { k: string; v: string }) {
  return v ? <><dt>{k}</dt><dd>{v}</dd></> : null
}

/** O formato da ficha ja pode trazer o aspecto ("story 9:16"): nao o repetir. */
const formatoComAspecto = (formato: string | null | undefined, aspecto: string | null | undefined): string => (!aspecto || (formato ?? '').includes(aspecto) ? (formato ?? '') : [formato, aspecto].filter(Boolean).join(' · '))

function DetalheVencedor({ v, reg, onGuardado, onFechar }: { v: Vencedor; reg: RegistoVeredicto | undefined; onGuardado: (r: RegistoVeredicto) => void; onFechar: () => void }) {
  const { t } = useT()
  const [img, setImg] = useState<string | null | undefined>(undefined)
  const [nota, setNota] = useState(reg?.nota ?? '')
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)
  const f = v.ficha ?? null
  useEffect(() => {
    let vivo = true
    window.api.biblioteca.imagem(v.nn, 1200).then((x) => vivo && setImg(x)).catch(() => vivo && setImg(null))
    return () => { vivo = false }
  }, [v.nn])
  useEffect(() => {
    const k = (e: KeyboardEvent): void => { if (e.key === 'Escape') onFechar() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onFechar])
  const dias = f?.inicio ? diasNoAr(f.inicio, new Date()) : null
  const diasTxt = dias !== null ? String(dias) : v.dias ? String(v.dias) : ''
  const guardar = (ver: VeredictoVencedor): void => {
    setMsg(null)
    window.api.biblioteca.guardarVeredicto(v.pasta, ver, nota).then((r) => { onGuardado(r); setMsg({ ok: true, texto: t('win.v.saved') }) }).catch((e: unknown) => setMsg({ ok: false, texto: t('win.v.error', { e: e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '') : String(e) }) }))
  }
  const pagina = f?.anunciante.pagina || v.anunciante
  return (
    <div className="wd-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar() }}>
      <div className="wd" role="dialog" aria-modal="true" aria-label={t('win.v.title')}>
        <div className="wd-img">{img ? <img src={img} alt={pagina} /> : <span className="mut" style={{ alignSelf: 'center' }}>{img === undefined ? '…' : t('win.v.noImage')}</span>}</div>
        <div>
          <div className="wd-head">
            <h3>{pagina}</h3>
            <button type="button" className="btn sm" autoFocus onClick={onFechar}>{t('win.v.close')} · Esc</button>
          </div>
          <dl>
            <Campo k={t('win.v.page')} v={f?.anunciante.pagina ? `${f.anunciante.pagina}${f.anunciante.programa ? ` · ${f.anunciante.programa}` : ''}` : ''} />
            <Campo k={t('win.v.founder')} v={f?.anunciante.fundador ?? ''} />
            <Campo k={t('win.v.structure')} v={f?.estrutura ?? ''} />
            <Campo k={t('win.v.start')} v={f?.inicio ? f.inicio.split('-').reverse().join('/') : ''} />
            <Campo k={t('win.v.days')} v={diasTxt} />
            <Campo k={t('win.v.format')} v={formatoComAspecto(f?.formato || v.formato, v.aspecto)} />
            <Campo k={t('win.v.headline')} v={f?.titulo ?? ''} />
            <Campo k={t('win.v.description')} v={f?.descricao ?? ''} />
            <Campo k={t('win.v.cta')} v={f?.cta ?? ''} />
            <Campo k={t('win.v.dest')} v={f?.destino ?? ''} />
            <Campo k={t('win.v.objective')} v={f?.objectivo ?? ''} />
            <Campo k={t('win.v.evidence')} v={v.evidencia} />
          </dl>
          {f?.textoPrincipal ? <><div className="mut">{t('win.v.copy')}</div><p className="wd-copy">{f.textoPrincipal}</p></> : <p className="mut">{t('win.v.noFicha')}</p>}
          <div className="mut">{t('win.v.verdict')}</div>
          <div className="wd-v">
            <button type="button" className="btn" aria-pressed={reg?.veredicto === 'sim'} onClick={() => guardar('sim')}>{t('win.v.yes')}</button>
            <button type="button" className="btn" aria-pressed={reg?.veredicto === 'nao'} onClick={() => guardar('nao')}>{t('win.v.no')}</button>
            {msg && <span className={msg.ok ? 'mut' : 'err'} role={msg.ok ? 'status' : 'alert'} style={{ alignSelf: 'center' }}>{msg.texto}</span>}
          </div>
          <textarea className="inp wd-note" maxLength={280} placeholder={t('win.v.note')} aria-label={t('win.v.note')} value={nota} onChange={(e) => setNota(e.target.value)} />
        </div>
      </div>
    </div>
  )
}

export function Winners({ criativos }: { criativos: Criativo[] | null }) {
  const { t } = useT()
  const bib = useBiblioteca()
  const refs = useRefs(120)
  const [tab, setTab] = useState<'meta' | 'tg'>('meta')
  const [aberto, setAberto] = useState<string | null>(null)
  const [vereds, setVereds] = useState<Record<string, RegistoVeredicto>>({})
  useEffect(() => {
    let vivo = true
    window.api.biblioteca.veredictos().then((r) => vivo && setVereds(r)).catch(() => undefined)
    return () => { vivo = false }
  }, [])
  const copiados = new Set((criativos ?? []).map((c) => winnerNn(c.codigo)).filter((x): x is string => !!x))
  const vs: Vencedor[] = bib?.vencedores ?? []
  const tg = bib?.telegram ?? []
  const pick = (o: Record<string, unknown>, ks: string[]): string => {
    for (const k of ks) if (typeof o[k] === 'string' && o[k]) return o[k] as string
    return ''
  }
  return (
    <>
      <div className="bar">
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'meta'} className={`tab ${tab === 'meta' ? 'on' : ''}`} onClick={() => setTab('meta')}>{t('win.meta')}<span className="n">{vs.length}</span></button>
          <button type="button" role="tab" aria-selected={tab === 'tg'} className={`tab ${tab === 'tg' ? 'on' : ''}`} onClick={() => setTab('tg')}>{t('win.telegram')}<span className="n">{tg.length}</span></button>
        </div>
        <span style={{ flex: 1 }} />
        <span className="mut">{t('win.proof')}</span>
      </div>
      {tab === 'meta' ? (
        <div className="tbl wide">
          <table>
            <thead><tr><th /><th>{t('win.col.advertiser')}</th><th>{t('win.col.layout')}</th><th className="r">{t('win.col.days')}</th><th>{t('win.col.state')}</th></tr></thead>
            <tbody>
              {vs.map((v) => (
                <tr key={v.pasta} className="wrow" tabIndex={0} onClick={() => setAberto(v.pasta)} onKeyDown={(e) => { if (e.key === 'Enter') setAberto(v.pasta) }}>
                  <td>{refs[v.nn] && <img src={refs[v.nn]} alt="" className="wthumb" />}</td>
                  <td>{v.anunciante}{vereds[v.pasta] && <span className={`wv ${vereds[v.pasta]?.veredicto}`}>{vereds[v.pasta]?.veredicto === 'sim' ? t('win.v.markYes') : t('win.v.markNo')}</span>}</td>
                  <td>{v.formato}</td>
                  <td className="r num">{v.dias ? <b>{v.dias}</b> : <span className="mut">{t('win.formatProof')}</span>}</td>
                  <td><span className="bd plain"><span className="dot" style={{ background: copiados.has(v.nn) ? 'var(--ok)' : 'var(--faint)' }} />{copiados.has(v.nn) ? t('win.copied') : t('win.notCopied')}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : tg.length ? (
        <div className="tbl wide">
          <table>
            <tbody>
              {tg.map((o, k) => (
                <tr key={k}><td className="mono">{pick(o, ['data', 'date', 'ts', 'em'])}</td><td>{pick(o, ['texto', 'text', 'caption', 'legenda'])}</td><td className="mono">{pick(o, ['ficheiro', 'file', 'path'])}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="vazio"><div><b>{t('win.tgEmpty')}</b>{t('win.tgEmptySub')}</div></div>
      )}
      {(() => {
        const v = vs.find((x) => x.pasta === aberto)
        return v ? <DetalheVencedor key={v.pasta} v={v} reg={vereds[v.pasta]} onGuardado={(r) => setVereds((m) => ({ ...m, [r.pasta]: r }))} onFechar={() => setAberto(null)} /> : null
      })()}
    </>
  )
}

// ================================================================= Brand & learning
/** Ficha do negocio: 15 campos por espaco; o gerador e o Copiloto leem o que estiver preenchido. */
function FichaNegocio({ espacoId }: { espacoId: number }) {
  const { t } = useT()
  const [ficha, setFicha] = useState<Ficha | null>(null)
  const [estado, setEstado] = useState<'idle' | 'a_guardar' | 'guardado' | 'erro'>('idle')
  const [msg, setMsg] = useState('')
  useEffect(() => {
    let vivo = true
    setFicha(null)
    setEstado('idle')
    window.api.ficha.ler(espacoId).then((f) => vivo && setFicha(f)).catch(() => { if (vivo) { setFicha(fichaVazia()); setEstado('erro'); setMsg(t('ficha.loadError')) } })
    return () => { vivo = false }
  }, [espacoId]) // eslint-disable-line react-hooks/exhaustive-deps
  const guardar = (): void => {
    if (!ficha) return
    setEstado('a_guardar')
    window.api.ficha.guardar(espacoId, ficha).then((f) => { setFicha(f); setEstado('guardado'); setMsg('') }).catch((e: unknown) => { setEstado('erro'); setMsg(t('ficha.error', { e: e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '') : String(e) })) })
  }
  const mexer = (c: (typeof CAMPOS_FICHA)[number], v: string): void => { setFicha((f) => (f ? { ...f, [c]: v } : f)); setEstado('idle') }
  const n = ficha ? contarPreenchidos(ficha) : 0
  return (
    <div className="box ficha">
      <h4>{t('ficha.title')}</h4>
      <p className="mut">{t('ficha.hint')}</p>
      <div className="ficha-top">
        <span className="mut">{t('ficha.progress', { n })}</span>
        <span className="sp" />
        {estado === 'guardado' && <span className="ficha-ok" role="status">{t('ficha.saved')}</span>}
        {estado === 'erro' && <span className="err" role="alert">{msg}</span>}
        <button className="btn pri sm" disabled={!ficha || estado === 'a_guardar'} onClick={guardar}>{t('ficha.save')}</button>
      </div>
      {ficha && (
        <div className="ficha-grid">
          {CAMPOS_FICHA.map((c) => {
            const vazio = ficha[c].trim() === ''
            const comum = { id: `ficha-${c}`, className: `inp${vazio ? ' ficha-vazio' : ''}`, value: ficha[c], maxLength: FICHA_MAX, placeholder: vazio ? t('ficha.empty') : undefined }
            return (
              <div key={c} className="ficha-campo">
                <label htmlFor={`ficha-${c}`}><b>{t(`ficha.${c}`)}</b></label>
                <span className="mut">{t(`ficha.${c}.h`)}</span>
                {CAMPOS_LINHA.includes(c) ? <input {...comum} onChange={(e) => mexer(c, e.target.value)} /> : <textarea {...comum} rows={3} onChange={(e) => mexer(c, e.target.value)} />}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function Brand({ espacoId, espacoNome, marcas, logo, placar }: { espacoId: number; espacoNome: string; marcas: Marca[]; logo: string | null; placar: LinhaPlacar[] }) {
  const { t } = useT()
  const bib = useBiblioteca()
  const marca = marcas[0]
  const tiles = DIMENSOES.map((d) => {
    const ls = placar.filter((p) => p.dimensao === d.codigo)
    const ok = ls.reduce((s, p) => s + p.ok, 0)
    const tot = ls.reduce((s, p) => s + p.total, 0)
    return { d, ok, tot }
  })
  return (
    <>
      <div className="pad" style={{ paddingBottom: 0 }}><FichaNegocio key={espacoId} espacoId={espacoId} /></div>
      <div className="cols">
        <div className="box">
          <h4>{t('brand.title', { espaco: espacoNome })}</h4>
          {logo && <img src={logo} alt="" className="blogo" />}
          {marca ? <><p>{marca.descricao}</p><p className="mut">{t('brand.lang', { l: marca.lingua })}</p></> : <p className="mut">{t('brand.noBrand')}</p>}
        </div>
        <div className="box">
          <h4>{t('brand.structures')}</h4>
          {(bib?.estruturas ?? []).map((e) => (
            <div key={e.id} className="rule"><b>{e.id}</b><span>{e.passos.join(' → ')}</span></div>
          ))}
        </div>
        <div className="box">
          <h4>{t('brand.learned')}</h4>
          {(bib?.aprendizagens ?? []).slice(0, 8).map((a, k) => (
            <div key={k} className="rule"><span className="w">{a.data}{a.etiqueta ? ` · ${a.etiqueta}` : ''}</span><span>{a.texto}</span></div>
          ))}
          {bib && !bib.aprendizagens.length && <p className="mut">{t('brand.learnedEmpty')}</p>}
          {bib && bib.fonteAprendizagem !== 'nenhuma' && <p className="mut small">{t(bib.fonteAprendizagem === 'validacoes' ? 'brand.fromVal' : 'brand.fromCopy')}</p>}
        </div>
      </div>
      <div className="tcat" style={{ marginTop: 0 }}>{t('brand.rate')}<span>{t('brand.rateSub', { espaco: espacoNome })}</span></div>
      <div className="score">
        {tiles.map(({ d, ok, tot }) => (
          <div key={d.codigo} className="c">
            <div className="v">{tot ? `${ok}/${tot}` : '—'}</div>
            <div className="l">{t(`dim.${d.codigo}`)}</div>
            <div className="meter"><i style={{ width: `${tot ? Math.round((ok / tot) * 100) : 0}%` }} /></div>
          </div>
        ))}
      </div>
    </>
  )
}
