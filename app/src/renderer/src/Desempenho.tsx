// Ecra Desempenho. Referencia: prototipo aprovado prototipo/dashboard-src.html (ranking "quem ganha", KPIs com mini-linha,
// achados com "o que fazer", tabela campanha > conjunto > anuncio, grafico por dia). So anuncios: leads vêm de fora da Meta e nunca aparecem aqui.
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowRight, ChevronRight, CircleCheck, Eye, TriangleAlert } from 'lucide-react'
import type { PainelMeta, PontoDia } from '../../shared/painel'
import { anunciosDoPainel, eur, gerarLeitura, nomeCurto, type Achado, type VizBarras, type VizEstados } from '../../shared/leitura-anuncios'
import { useT } from './i18n'

const nf = new Intl.NumberFormat('pt-PT')
const n = (v: number | null): string => (v == null ? '—' : nf.format(v))
const pct = (a: number, b: number): string => (b > 0 ? `${((100 * a) / b).toLocaleString('pt-PT', { maximumFractionDigits: 2 })}%` : '—')
const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))
const ICONE: Record<Achado['severidade'], ReactNode> = { 'a-travar': <TriangleAlert />, funciona: <CircleCheck />, 'a-ver': <Eye /> }
const CLASSE: Record<Achado['severidade'], string> = { 'a-travar': 'no', funciona: 'ok', 'a-ver': 'warn' }

function Spark({ valores, forte }: { valores: number[]; forte?: boolean }) {
  if (valores.length < 2) return <svg viewBox="0 0 100 28" aria-hidden="true" />
  const max = Math.max(...valores, 1)
  const W = 100
  const H = 28
  const pts = valores.map((v, i): [number, number] => [(i * W) / (valores.length - 1), H - 3 - (v / max) * (H - 6)])
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const ult = pts[pts.length - 1] as [number, number]
  const cor = forte ? 'var(--fg)' : 'var(--fg-soft)'
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${d} L${W},${H} L0,${H} Z`} fill={cor} opacity=".12" />
      <path d={d} fill="none" stroke={cor} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      <circle cx={ult[0]} cy={ult[1]} r="2" fill={cor} />
    </svg>
  )
}

function Viz({ viz }: { viz: Achado['viz'] }) {
  const { t } = useT()
  if (viz.tipo === 'estados') {
    const v: VizEstados = viz
    return (
      <div className="dz-dots">
        {v.itens.map((x, i) => (
          <span key={i} className={`dz-dt ${x.estado === 'ACTIVE' ? 'on' : x.estado === 'PAUSED' ? 'pausa' : ''}`}>
            <i />
            {x.rotulo} · {estadoTxt(t, x.estado)}
          </span>
        ))}
      </div>
    )
  }
  const v: VizBarras = viz
  const max = Math.max(...v.itens.map((x) => x.valor), 1)
  return (
    <>
      <div className="dz-bars">
        {v.itens.map((x, i) => (
          <div key={i} className={`dz-br ${x.mau ? 'mau' : ''} ${x.bom ? 'bom' : ''}`}>
            <span className="bl" title={x.rotulo}>{x.rotulo}</span>
            <span className="bt"><i style={{ width: `${((100 * x.valor) / max).toFixed(1)}%` }} /></span>
            <span className="bv num">{v.unidade === 'eur' ? eur(x.valor) : n(x.valor)}</span>
          </div>
        ))}
      </div>
      {v.nota && <span className="dz-nota">{v.nota}</span>}
    </>
  )
}
const estadoTxt = (t: (k: string) => string, e: string): string => (t(`dz.st.${e}`) === `dz.st.${e}` ? e : t(`dz.st.${e}`))

/** Escala "redonda": maior passo da lista que cabe em 4 divisoes do maximo. */
const passo = (max: number): number => [1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((q) => q * 4 >= max) ?? Math.ceil(max / 4)

function Grafico({ serie }: { serie: PontoDia[] }) {
  const { t } = useT()
  const W = 900
  const H = 200
  const m = { l: 52, r: 40, t: 12, b: 30 }
  const iw = W - m.l - m.r
  const ih = H - m.t - m.b
  const maxG = Math.max(...serie.map((s) => s.gasto), 0.01)
  const maxC = Math.max(1, ...serie.map((s) => s.cliquesLink))
  const topG = passo(maxG) * 4
  const topC = Math.ceil(maxC / 4) * 4 || 4
  const bw = iw / serie.length
  const y = (v: number): number => m.t + ih - (v / topG) * ih
  const yc = (v: number): number => m.t + ih - (v / topC) * ih
  const x = (i: number): number => m.l + i * bw + bw / 2
  return (
    <>
      <svg className="dz-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('dz.chartLabel')}>
        {[0, 1, 2, 3, 4].map((k) => (
          <g key={k}>
            <line x1={m.l} x2={W - m.r} y1={y((topG * k) / 4)} y2={y((topG * k) / 4)} stroke="var(--line)" />
            <text x={m.l - 8} y={y((topG * k) / 4) + 4} textAnchor="end" fill="var(--faint)" fontSize="11">{((topG * k) / 4).toLocaleString('pt-PT')} €</text>
            <text x={W - m.r + 8} y={y((topG * k) / 4) + 4} fill="var(--faint)" fontSize="11">{(topC * k) / 4}</text>
          </g>
        ))}
        {serie.map((s, i) => {
          const w = Math.min(46, bw * 0.6)
          return (
            <g key={s.dia}>
              <rect x={x(i) - w / 2} y={y(s.gasto)} width={w} height={m.t + ih - y(s.gasto)} rx="3" fill="var(--surface-3)" stroke="var(--line-2)">
                <title>{t('dz.dayTip', { d: new Date(s.dia).toLocaleDateString('pt-PT'), g: eur(s.gasto), c: s.cliquesLink })}</title>
              </rect>
              <text x={x(i)} y={H - 10} textAnchor="middle" fill="var(--muted)" fontSize="11">{s.dia.slice(8, 10)}/{s.dia.slice(5, 7)}</text>
            </g>
          )
        })}
        <polyline points={serie.map((s, i) => `${x(i)},${yc(s.cliquesLink)}`).join(' ')} fill="none" stroke="var(--fg)" strokeWidth="1.5" />
        {serie.map((s, i) => <circle key={s.dia} cx={x(i)} cy={yc(s.cliquesLink)} r="3.5" fill="var(--bg)" stroke="var(--fg)" strokeWidth="1.5" />)}
      </svg>
      <div className="dz-legend">
        <span><i style={{ background: 'var(--surface-3)', border: '1px solid var(--line-2)' }} />{t('dz.legendSpend')}</span>
        <span><i style={{ background: 'var(--fg)', height: 2, verticalAlign: 3 }} />{t('dz.legendClicks')}</span>
      </div>
    </>
  )
}

interface Props {
  espacoId: number
  onLigacoes?: () => void
}

export function Desempenho({ espacoId, onLigacoes }: Props) {
  const { t } = useT()
  const [p, setP] = useState<PainelMeta | null>(null)
  const [semConta, setSemConta] = useState(false)
  const [periodo, setPeriodo] = useState<'tudo' | '90'>('tudo')
  const [abertos, setAbertos] = useState<Set<string>>(new Set())
  const [aLer, setALer] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const carregar = useCallback(async (): Promise<void> => {
    const [painel, ligs] = await Promise.all([window.api.meta.painel(espacoId), window.api.meta.ligacoes().catch(() => [])])
    setP(painel)
    setSemConta(ligs.find((l) => l.espacoId === espacoId)?.estado === 'sem_conta')
  }, [espacoId])
  useEffect(() => {
    setP(null)
    setErro(null)
    setAbertos(new Set())
    carregar().catch((x: unknown) => setErro(msg(x)))
  }, [carregar])

  const lerAgora = async (): Promise<void> => {
    setALer(true)
    setErro(null)
    try {
      const r = await window.api.meta.lerAgora(espacoId)
      if (!r.ok && r.erro) setErro(r.erro)
      await carregar()
    } catch (x) {
      setErro(msg(x))
    } finally {
      setALer(false)
    }
  }

  const leitura = useMemo(() => (p?.lido ? gerarLeitura(p) : null), [p])
  const ads = useMemo(() => (p?.lido ? anunciosDoPainel(p) : []), [p])

  const lerBtn = (
    <button type="button" className="btn pri" disabled={aLer || semConta} onClick={() => void lerAgora()}>{aLer ? t('dz.reading') : t('dz.readNow')}</button>
  )

  if (p === null) return <div className="dz">{erro && <p className="err" role="alert">{erro}</p>}</div>

  if (!p.lido) {
    return (
      <div className="dz">
        {erro && <p className="err" role="alert">{erro}</p>}
        <div className="empty">
          <h3>{semConta ? t('dz.noMeta.t') : t('dz.noRead.t')}</h3>
          <p>{semConta ? t('dz.noMeta.p') : t('dz.noRead.p')}</p>
          {semConta ? onLigacoes && <button type="button" className="btn" onClick={onLigacoes}>{t('dz.noMeta.go')}</button> : lerBtn}
        </div>
      </div>
    )
  }

  const s = p.serie.conta
  const tot = periodo === 'tudo'
    ? p.totais
    : (() => {
        const g = s.reduce((a, d) => a + d.gasto, 0)
        const i = s.reduce((a, d) => a + d.impressoes, 0)
        const c = s.reduce((a, d) => a + d.cliquesLink, 0)
        return { gasto: Math.round(g * 100) / 100, impressoes: i, cliquesLink: c, cpm: i > 0 ? (g / i) * 1000 : null }
      })()
  const cpc = tot.cliquesLink > 0 ? tot.gasto / tot.cliquesLink : null
  const lidoEm = p.conta.lidoEm ? new Date(p.conta.lidoEm) : null

  const kpis: Array<{ l: string; v: string; sp: number[]; forte?: boolean }> = [
    { l: t('dz.k.spend'), v: eur(tot.gasto), sp: s.map((d) => d.gasto) },
    { l: t('dz.k.impr'), v: n(tot.impressoes), sp: s.map((d) => d.impressoes) },
    { l: t('dz.k.cpm'), v: tot.cpm != null ? eur(tot.cpm) : '—', sp: s.map((d) => (d.impressoes > 0 ? (d.gasto / d.impressoes) * 1000 : 0)) },
    { l: t('dz.k.clicks'), v: n(tot.cliquesLink), sp: s.map((d) => d.cliquesLink), forte: true },
    { l: t('dz.k.cpc'), v: cpc != null ? eur(cpc) : '—', sp: s.map((d) => (d.cliquesLink > 0 ? d.gasto / d.cliquesLink : 0)), forte: true },
  ]

  const ranking = ads.filter((a) => a.impressoes > 0).sort((a, b) => (a.cpc ?? 1e9) - (b.cpc ?? 1e9))
  const maxCpc = Math.max(...ranking.map((a) => a.cpc ?? 0), 0.01)
  const melhorCpc = ranking[0]?.cpc ?? null
  const maxGasto = Math.max(...p.campanhas.map((c) => c.totais.gasto), 1)
  const cpmCls = (v: number | null): string => (v == null ? '' : v <= 4 ? 'barato' : v >= 12 ? 'caro' : '')
  const alternar = (k: string): void => setAbertos((a) => { const b = new Set(a); if (b.has(k)) b.delete(k); else b.add(k); return b })
  const teclado = (e: KeyboardEvent<HTMLTableRowElement>, k: string): void => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(k) } }
  const destino = (d: string | null): string => (d && t(`dz.dest.${d}`) !== `dz.dest.${d}` ? t(`dz.dest.${d}`) : '')

  const linha = (cls: 'c' | 's' | 'a', key: string, nome: string, tag: string, est: string, x: { gasto: number; impressoes: number; cliquesLink: number; cpm: number | null }, extra?: { open: boolean }): ReactNode => (
    <tr
      key={key}
      className={cls}
      {...(extra ? { tabIndex: 0, role: 'button', 'aria-expanded': extra.open, onClick: () => alternar(key), onKeyDown: (e: KeyboardEvent<HTMLTableRowElement>) => teclado(e, key) } : {})}
    >
      <td>
        <span className="dz-tw">
          {extra && <span className="dz-car" aria-hidden="true"><ChevronRight /></span>}
          <span className={`dz-sd ${est}`} title={estadoTxt(t, est)} />
          <span>{nome}{tag && <span className="dz-tag">{tag}</span>}</span>
        </span>
      </td>
      <td className="r"><span className="dz-cb"><span>{eur(x.gasto)}</span><span className="bt"><i style={{ width: `${((100 * x.gasto) / maxGasto).toFixed(1)}%` }} /></span></span></td>
      <td className="r"><span className="dz-cb"><span>{x.cpm != null ? eur(x.cpm) : '—'}</span><span className={`bt ${cpmCls(x.cpm)}`}><i style={{ width: `${x.cpm ? Math.min(100, (100 * x.cpm) / 25).toFixed(1) : 0}%` }} /></span></span></td>
      <td className="r">{n(x.cliquesLink)}</td>
      <td className="r">{pct(x.cliquesLink, x.impressoes)}</td>
      <td className="r">{x.cliquesLink > 0 ? eur(x.gasto / x.cliquesLink) : <span className="dz-dash">—</span>}</td>
    </tr>
  )

  return (
    <div className="dz">
      <div className="dz-top">
        <span className="dz-lido num">{lidoEm && t('dz.read', { d: `${lidoEm.toLocaleDateString('pt-PT')}, ${lidoEm.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}` })}</span>
        <span style={{ flex: 1 }} />
        <div className="seg" role="group" aria-label={t('dz.period')}>
          <button type="button" className={periodo === 'tudo' ? 'on' : ''} aria-pressed={periodo === 'tudo'} onClick={() => setPeriodo('tudo')}>{t('dz.all')}</button>
          <button type="button" className={periodo === '90' ? 'on' : ''} aria-pressed={periodo === '90'} onClick={() => setPeriodo('90')}>{t('dz.d90')}</button>
        </div>
        {lerBtn}
      </div>
      {erro && <p className="err" role="alert">{erro}</p>}

      <section className="dz-box" aria-labelledby="dz-head">
        <div className="dz-hd">
          <p className="dz-tt" id="dz-head">{leitura?.titulo}</p>
          <span className="dz-sub num">{t('dz.sub', { g: eur(tot.gasto), i: n(tot.impressoes), c: n(tot.cliquesLink) })}</span>
        </div>
        <h2 style={{ margin: '14px 0 0' }}>{t('dz.rank')}</h2>
        {ranking.length === 0 ? (
          <div className="empty" style={{ marginTop: 10 }}>{t('dz.noImpr')}</div>
        ) : (
          <div className="dz-rank">
            {ranking.map((a, i) => {
              const cls = a.cpc == null || melhorCpc == null ? '' : a.cpc <= melhorCpc * 2 ? 'bom' : a.cpc >= melhorCpc * 5 ? 'mau' : ''
              return (
                <div key={a.id} className={`dz-rk ${cls}`}>
                  <span className="pos num">{i + 1}</span>
                  <span className={`dz-sd ${a.estado}`} title={estadoTxt(t, a.estado)} />
                  <span className="rn" title={a.nome}>{nomeCurto(a.nome)}<span className="dz-tag">{t(a.tipo === 'video' ? 'dz.video' : 'dz.image')}</span><span className="dz-tag">{estadoTxt(t, a.estado)}</span></span>
                  <span className="rb"><i style={{ width: `${a.cpc == null ? 0 : ((100 * a.cpc) / maxCpc).toFixed(1)}%` }} /></span>
                  <span className="rv num">{a.cpc == null ? '—' : eur(a.cpc)}<small>{t('dz.perClick')}</small></span>
                  <span className="rs num">{t('dz.clickRate', { p: a.ctr.toLocaleString('pt-PT', { maximumFractionDigits: 2 }) })}</span>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section className="dz-kpis num" aria-label={t('dz.k.spend')}>
        {kpis.map((k) => (
          <div key={k.l} className="dz-kpi"><span className="l">{k.l}</span><span className="v">{k.v}</span><Spark valores={k.sp} forte={k.forte} /></div>
        ))}
      </section>

      {leitura && leitura.achados.length > 0 && (
        <section className="dz-finds">
          {leitura.achados.map((a) => (
            <article key={a.id} className={`dz-find ${CLASSE[a.severidade]}`}>
              <div className="dz-fh"><span className="dz-ico">{ICONE[a.severidade]}</span><b>{a.titulo}</b></div>
              <div className="dz-big num">{a.numeroGrande}<small>{a.numeroSub}</small></div>
              <Viz viz={a.viz} />
              <div className="dz-faz"><ArrowRight /><span>{a.fazer}</span></div>
            </article>
          ))}
        </section>
      )}

      <section className="dz-box" aria-labelledby="dz-camps">
        <h2 id="dz-camps">{t('dz.camps')}</h2>
        <div className="dz-tblw">
          <table className="num">
            <thead>
              <tr>
                <th>{t('dz.col.name')}</th><th className="r">{t('dz.k.spend')}</th><th className="r">{t('dz.k.cpm')}</th><th className="r">{t('dz.k.clicks')}</th><th className="r">{t('dz.col.ctr')}</th><th className="r">{t('dz.k.cpc')}</th>
              </tr>
            </thead>
            <tbody>
              {p.campanhas.length === 0 && <tr><td colSpan={6} className="dz-dash">{t('dz.noCamps')}</td></tr>}
              {p.campanhas.flatMap((c) => {
                const open = abertos.has(c.id)
                const dests = [...new Set(c.conjuntos.map((j) => destino(j.tipoDestino)).filter(Boolean))].join(' + ')
                const rows: ReactNode[] = [linha('c', c.id, c.nome, dests, c.estadoEfetivo ?? c.estado ?? '', c.totais, { open })]
                if (open) {
                  for (const j of c.conjuntos) {
                    rows.push(linha('s', `s${j.id}`, j.nome, destino(j.tipoDestino), j.estadoEfetivo ?? j.estado ?? '', j.totais))
                    for (const a of j.anuncios) rows.push(linha('a', `a${a.id}`, a.nome, t(a.criativo.tipo === 'VIDEO' ? 'dz.video' : 'dz.image'), a.estadoEfetivo ?? a.estado ?? '', a.totais))
                  }
                }
                return rows
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="dz-box" aria-labelledby="dz-dia">
        <h2 id="dz-dia">{t('dz.perDay')}</h2>
        {s.length === 0 ? <div className="empty" style={{ marginTop: 10 }}>{t('dz.noDays')}</div> : <Grafico serie={s} />}
      </section>
    </div>
  )
}
