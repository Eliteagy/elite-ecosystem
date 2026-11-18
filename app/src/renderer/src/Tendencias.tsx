import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, PenLine, RefreshCw, Sparkles } from 'lucide-react'
import { FONTES_IA, GEOS, type FonteTendencia, type Geo, type ResultadoFonte, type Tendencia } from '../../shared/elite'

/** Elite Ecosystem — Tendências mundiais. O fetch é feito no main (a CSP do renderer não deixa). */

const NOME_FONTE: Record<FonteTendencia, string> = { google: 'Google Trends', youtube: 'YouTube', reddit: 'Reddit', news: 'Notícias', tiktok: 'TikTok', web: 'Toda a internet' }
const COR_FONTE: Record<FonteTendencia, string> = { google: '#4285F4', youtube: '#FF0033', tiktok: '#25F4EE', reddit: '#FF4500', news: '#A1A1A6', web: '#F5F5F7' }
const NOME_GEO: Record<Geo, string> = { PT: 'Portugal', BR: 'Brasil', US: 'EUA', WORLD: 'Mundo' }
const FONTES_FEED: FonteTendencia[] = ['google', 'youtube', 'reddit', 'news']
const NICHOS = ['geral', 'imobiliário', 'negócios', 'finanças pessoais', 'marketing', 'lifestyle', 'tecnologia e IA']
const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))

export function haQuanto(iso?: string): string {
  if (!iso) return ''
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (m < 60) return `há ${m} min`
  const h = Math.round(m / 60)
  return h < 48 ? `há ${h} h` : `há ${Math.round(h / 24)} d`
}

/** Intercala as fontes para que "Tudo" mostre todas perto do topo. */
const intercalar = (listas: Tendencia[][]): Tendencia[] => {
  const out: Tendencia[] = []
  const max = Math.max(0, ...listas.map((l) => l.length))
  for (let i = 0; i < max; i++) for (const l of listas) if (l[i]) out.push(l[i]!)
  return out
}

export function Tendencias({ onFazerGuiao }: { onFazerGuiao: (t: Tendencia) => void }) {
  const [geo, setGeo] = useState<Geo>('PT')
  const [nicho, setNicho] = useState('geral')
  const [aba, setAba] = useState<FonteTendencia | 'all'>('all')
  const [feed, setFeed] = useState<ResultadoFonte[] | null>(null)
  const [ia, setIa] = useState<ResultadoFonte[]>([])
  const [aCarregar, setACarregar] = useState(false)
  const [aCarregarIa, setACarregarIa] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [quando, setQuando] = useState<Date | null>(null)

  const carregar = useCallback(() => {
    setACarregar(true)
    setErro(null)
    window.api.elite
      .tendencias({ geo, fontes: FONTES_FEED, nicho })
      .then((r) => {
        setFeed(r)
        setQuando(new Date())
      })
      .catch((x: unknown) => setErro(msg(x)))
      .finally(() => setACarregar(false))
  }, [geo, nicho])

  useEffect(() => {
    setIa([])
    carregar()
  }, [carregar])

  const pesquisarIa = (): void => {
    setACarregarIa(true)
    window.api.elite
      .tendencias({ geo, fontes: FONTES_IA, nicho: nicho === 'geral' ? 'o que está viral' : nicho })
      .then(setIa)
      .catch((x: unknown) => setErro(msg(x)))
      .finally(() => setACarregarIa(false))
  }

  const resultados = useMemo(() => [...(feed ?? []), ...ia], [feed, ia])
  const itens = aba === 'all' ? intercalar(resultados.map((r) => r.itens)) : (resultados.find((r) => r.fonte === aba)?.itens ?? [])
  const emBaixo = resultados.filter((r) => !r.ok)
  const abas: Array<FonteTendencia | 'all'> = ['all', ...FONTES_FEED, ...(ia.length ? FONTES_IA : [])]

  return (
    <div className="pad wide tend">
      <header className="tend-h">
        <div>
          <h1>Tendências mundiais</h1>
          <p className="mut">O que está a subir agora no Google, YouTube, Reddit, notícias e TikTok. Escolhe uma e transforma-a num guião que vende.</p>
        </div>
        <button type="button" className="btn" onClick={carregar} disabled={aCarregar}>
          <RefreshCw size={14} className={aCarregar ? 'gira' : ''} /> Atualizar
        </button>
      </header>

      <div className="tend-filtros">
        <div className="seg" role="radiogroup" aria-label="País">
          {GEOS.map((g) => (
            <button key={g} type="button" role="radio" aria-checked={geo === g} className={geo === g ? 'on' : ''} onClick={() => setGeo(g)}>
              {NOME_GEO[g]}
            </button>
          ))}
        </div>
        <select className="inp" value={nicho} onChange={(e) => setNicho(e.target.value)} aria-label="Nicho">
          {NICHOS.map((n) => (
            <option key={n} value={n}>Nicho: {n}</option>
          ))}
        </select>
        <span className="sp" />
        <button type="button" className="btn" onClick={pesquisarIa} disabled={aCarregarIa}>
          {aCarregarIa ? <span className="spin" /> : <Sparkles size={14} />} TikTok + toda a internet (IA)
        </button>
      </div>

      <div className="tend-abas" role="tablist">
        {abas.map((a) => {
          const n = a === 'all' ? resultados.reduce((s, r) => s + r.itens.length, 0) : (resultados.find((r) => r.fonte === a)?.itens.length ?? 0)
          return (
            <button key={a} type="button" role="tab" aria-selected={aba === a} className={aba === a ? 'on' : ''} onClick={() => setAba(a)}>
              {a === 'all' ? 'Tudo' : NOME_FONTE[a]} <span className="mut">{n}</span>
            </button>
          )
        })}
      </div>

      {erro && <p className="err" role="alert">{erro}</p>}
      {emBaixo.length > 0 && <p className="mut small">Fontes em baixo: {emBaixo.map((d) => `${NOME_FONTE[d.fonte]} (${d.erro})`).join(' · ')}</p>}

      {!feed && aCarregar ? (
        <p className="mut"><span className="spin" /> A carregar tendências…</p>
      ) : itens.length === 0 ? (
        <div className="empty"><h3>Nada nesta fonte agora</h3><p>Muda de país, de nicho ou de fonte.</p></div>
      ) : (
        <div className="tend-grid">
          {itens.slice(0, 60).map((t, i) => (
            <article key={t.id} className="card tend-card">
              {t.imagem && <img src={t.imagem} alt="" loading="lazy" referrerPolicy="no-referrer" />}
              <div className="tend-corpo">
                <div className="tend-fonte">
                  <span className="dot" style={{ background: COR_FONTE[t.fonte] }} />
                  {NOME_FONTE[t.fonte]}
                  {aba !== 'all' && <span className="mut num" style={{ marginLeft: 'auto' }}>#{i + 1}</span>}
                </div>
                <h3>{t.titulo}</h3>
                {t.meta && <p className="mut">{t.meta}</p>}
                <div className="tend-acoes">
                  <button type="button" className="btn pri sm" onClick={() => onFazerGuiao(t)}>
                    <PenLine size={13} /> Fazer guião
                  </button>
                  {t.url && (
                    <a className="btn sm" href={t.url} target="_blank" rel="noopener noreferrer" aria-label="Abrir fonte">
                      <ArrowUpRight size={13} />
                    </a>
                  )}
                  <span className="mut small" style={{ marginLeft: 'auto' }}>{haQuanto(t.publicadoEm)}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {quando && <p className="mut small" style={{ marginTop: 18 }}>Atualizado às {quando.toLocaleTimeString('pt-PT')} · cache de 30 min</p>}
    </div>
  )
}
