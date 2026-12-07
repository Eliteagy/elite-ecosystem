import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Megaphone, PenLine, RefreshCw, Sparkles } from 'lucide-react'
import { FONTES_IA, GEOS, OBJETIVOS, type FonteTendencia, type Geo, type ResultadoAnuncios, type ResultadoFonte, type Tendencia } from '../../shared/elite'
import { lerClientes } from './Viral'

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

export function Tendencias({ espacoId, onFazerGuiao, onIrValidar, onLigacoes }: { espacoId: number | null; onFazerGuiao: (t: Tendencia) => void; onIrValidar: () => void; onLigacoes: () => void }) {
  const [anuncio, setAnuncio] = useState<Tendencia | null>(null)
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
  // Fontes em baixo não ganham aba vazia: aparecem só no aviso por cima dos cartões.
  const abas: Array<FonteTendencia | 'all'> = ['all', ...FONTES_FEED.filter((f) => !emBaixo.some((d) => d.fonte === f)), ...(ia.length ? FONTES_IA : [])]
  const porque = (fonte: FonteTendencia, e: string): string =>
    /chave/i.test(e) ? 'falta a chave' : fonte === 'reddit' && /403/.test(e) ? 'o Reddit bloqueia pedidos sem conta' : /HTTP 429/.test(e) ? 'limite de pedidos, tenta daqui a pouco' : e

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
      {emBaixo.length > 0 && (
        <p className="mut small tend-baixo">
          Sem dados de {emBaixo.map((d) => `${NOME_FONTE[d.fonte]} (${porque(d.fonte, d.erro ?? '')})`).join(' · ')}.
          {emBaixo.some((d) => /chave/i.test(d.erro ?? '')) && <> <button type="button" className="lnk" onClick={onLigacoes}>Ligar em Ligações</button></>}
        </p>
      )}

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
                  {espacoId !== null && (
                    <button type="button" className="btn sm" onClick={() => setAnuncio(t)}>
                      <Megaphone size={13} /> Fazer anúncio
                    </button>
                  )}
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
      {anuncio && espacoId !== null && <PainelAnuncio espacoId={espacoId} tendencia={anuncio} onFechar={() => setAnuncio(null)} onIrValidar={onIrValidar} />}
      {quando && <p className="mut small" style={{ marginTop: 18 }}>Atualizado às {quando.toLocaleTimeString('pt-PT')} · cache de 30 min</p>}
    </div>
  )
}

const NOME_TEMPLATE: Record<string, string> = { 'pergunta-seca': 'Pergunta seca', muro: 'Muro', 'vencedor-cor': 'Vencedor em cor' }

/** Anúncio Meta a partir da tendência: 3 templates, gravados como rascunho na fila Validar. */
function PainelAnuncio({ espacoId, tendencia, onFechar, onIrValidar }: { espacoId: number; tendencia: Tendencia; onFechar: () => void; onIrValidar: () => void }) {
  const clientes = lerClientes()
  const [clienteId, setClienteId] = useState(clientes[0]?.id ?? '')
  const [objetivo, setObjetivo] = useState<(typeof OBJETIVOS)[number]>('angariar-leads')
  const [aGerar, setAGerar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [feito, setFeito] = useState<ResultadoAnuncios | null>(null)
  const cliente = clientes.find((c) => c.id === clienteId) ?? clientes[0]

  const gerar = async (): Promise<void> => {
    if (!cliente) return
    setAGerar(true)
    setErro(null)
    try {
      const contexto = [NOME_FONTE[tendencia.fonte], tendencia.meta].filter(Boolean).join(' · ')
      setFeito(await window.api.elite.gerarAnuncios({ espacoId, tema: tendencia.titulo, ...(contexto ? { contextoTendencia: contexto } : {}), cliente: cliente.nome, nicho: cliente.nicho || 'geral', publico: cliente.publico, oferta: cliente.oferta, objetivo }))
    } catch (x) {
      setErro(msg(x))
    } finally {
      setAGerar(false)
    }
  }

  return (
    <div className="anuncio-fundo" role="dialog" aria-modal="true" aria-label="Fazer anúncio" onClick={(e) => e.target === e.currentTarget && !aGerar && onFechar()}>
      <section className="card stack anuncio-painel">
        <div className="card-h" style={{ marginBottom: 0 }}>
          <h3>Anúncio a partir da tendência</h3>
          <button type="button" className="btn sm" onClick={onFechar} disabled={aGerar}>Fechar</button>
        </div>
        <p style={{ margin: 0 }}><b>{tendencia.titulo}</b>{tendencia.meta && <span className="mut"> · {tendencia.meta}</span>}</p>
        {!feito && (
          <>
            <label className="fld">
              <span className="lbl">Cliente</span>
              <select className="inp" value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
                {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
              {cliente && <span className="mut small">{cliente.oferta}</span>}
            </label>
            <div className="fld">
              <span className="lbl">Objetivo</span>
              <div className="seg" role="radiogroup">
                {OBJETIVOS.map((o) => <button key={o} type="button" role="radio" aria-checked={objetivo === o} className={objetivo === o ? 'on' : ''} onClick={() => setObjetivo(o)}>{o === 'vender' ? 'Vender' : 'Angariar leads'}</button>)}
              </div>
            </div>
            <p className="mut small" style={{ margin: 0 }}>Escreve 3 anúncios (Pergunta seca, Muro e Vencedor em cor) com a espinha do AdscaleAI e o filtro PT-PT. Entram como rascunho na fila Validar.</p>
            <div className="acts">
              <button type="button" className="btn pri" onClick={() => void gerar()} disabled={aGerar || !cliente}>
                {aGerar ? <span className="spin" /> : <Megaphone size={14} />} {aGerar ? 'A escrever 3 anúncios…' : 'Gerar 3 anúncios'}
              </button>
            </div>
          </>
        )}
        {feito && (
          <>
            <p style={{ margin: 0 }}>{feito.criados.length} anúncios criados (escritos por {feito.modelo}):</p>
            <ul className="anuncio-lista">
              {feito.criados.map((c) => <li key={c.id}><b className="mono">{c.codigo}</b> · {NOME_TEMPLATE[c.modelo] ?? c.modelo}</li>)}
            </ul>
            {feito.comBloqueios > 0 && <p className="mut small" style={{ margin: 0 }}>{feito.comBloqueios} ainda com frases que o filtro PT-PT bloqueia: corrige-as no Criar antes de aprovar.</p>}
            <div className="acts">
              <button type="button" className="btn pri" onClick={onIrValidar}>Ver em Validar</button>
              <button type="button" className="btn" onClick={onFechar}>Continuar nas Tendências</button>
            </div>
          </>
        )}
        {erro && <p className="err" role="alert">{erro}</p>}
      </section>
    </div>
  )
}
