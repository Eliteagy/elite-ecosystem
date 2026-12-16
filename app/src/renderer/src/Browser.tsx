import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, BookmarkPlus, ChevronsLeft, ChevronsRight, Clock, ExternalLink, Lock, Plus, RotateCw, Sparkles, Square, Trash2, X } from 'lucide-react'
import { dominio, LIMITES_BROWSER, normalizarEntrada, PARTICAO_BROWSER, urlPermitida, type VisitaBrowser } from '../../shared/browser'
import { MarkdownSeguro as Markdown } from './MarkdownSeguro'
import './browser.css'

/**
 * Elite Ecosystem, IAs → Browser: um browser real (o Chromium do Electron) com a IA ao lado.
 * Referências escolhidas pelo Gui (16/12): separadores em pílula (30), carril que encolhe (24),
 * painel de IA em vidro escuro (15) e página nova em grelha (12). Maqueta: design/mock-browser.png.
 * Cada página corre num <webview> da partição persist:browser, que o main força a sandbox, sem preload.
 */

interface Webview extends HTMLElement {
  getWebContentsId(): number
  getURL(): string
  getTitle(): string
  canGoBack(): boolean
  canGoForward(): boolean
  goBack(): void
  goForward(): void
  reload(): void
  stop(): void
  loadURL(u: string): Promise<void>
}
interface Aba {
  id: string
  /** '' = separador novo (página inicial da Ecosystem). */
  url: string
  /** O src do <webview>: fica fixo depois de criado, senão cada navegação recarregava a página. */
  inicio: string
  titulo: string
  icone: string
  aCarregar: boolean
}
interface MsgIA {
  papel: 'eu' | 'ia'
  texto: string
  erro?: boolean
}

const FAVORITOS = [
  { nome: 'Biblioteca de Anúncios', url: 'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=PT', sigla: 'f', cor: '#1877f2' },
  { nome: 'Instagram', url: 'https://www.instagram.com/', sigla: 'ig', cor: 'linear-gradient(45deg,#f9a43a,#d6249f,#5b4fe9)' },
  { nome: 'YouTube', url: 'https://www.youtube.com/', sigla: '▶', cor: '#ff0033' },
  { nome: 'TikTok', url: 'https://www.tiktok.com/', sigla: 'tt', cor: '#111' },
  { nome: 'Elite Agency', url: 'https://eliteagency.digital/', sigla: 'E', cor: '#D3A874' },
]
const ATALHOS_IA = ['Resume esta página em 5 pontos.', 'Extrai os contactos (nome, telefone, email) que aparecem nesta página.', 'Que ganchos e ofertas se repetem nesta página?', 'Faz um guião de reel de 30 s inspirado nesta página, para um consultor imobiliário.']
const NOME_ATALHO = ['Resumir página', 'Extrair contactos', 'Ganchos e ofertas', 'Fazer guião assim']

const novaId = (): string => Math.random().toString(36).slice(2, 10)
const abaNova = (url = ''): Aba => ({ id: novaId(), url, inicio: url, titulo: url ? dominio(url) : 'Novo separador', icone: '', aCarregar: !!url })
const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))
const quando = (iso: string): string => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (min < 60) return `há ${Math.max(min, 1)} min`
  if (min < 1440) return `há ${Math.round(min / 60)} h`
  const d = Math.round(min / 1440)
  return d === 1 ? 'ontem' : `${d} dias`
}

export function Browser() {
  const [abas, setAbas] = useState<Aba[]>(() => [abaNova()])
  const [ativa, setAtiva] = useState<string>(() => abas[0]!.id)
  const [endereco, setEndereco] = useState('')
  const [nav, setNav] = useState({ tras: false, frente: false })
  const [carrilAberto, setCarrilAberto] = useState(false)
  const [verHist, setVerHist] = useState(false)
  const [hist, setHist] = useState<VisitaBrowser[]>([])
  const [iaAberta, setIaAberta] = useState(true)
  const [conversa, setConversa] = useState<MsgIA[]>([])
  const [stream, setStream] = useState('')
  const [aResponder, setAResponder] = useState(false)
  const [pergunta, setPergunta] = useState('')
  const [aviso, setAviso] = useState('')
  const vistas = useRef(new Map<string, Webview>())
  const pedidoAtual = useRef<string | null>(null)
  const atual = abas.find((a) => a.id === ativa) ?? abas[0]!

  const recarregarHist = useCallback(() => void window.api.browser.historico().then(setHist).catch(() => {}), [])
  useEffect(recarregarHist, [recarregarHist])

  const atualizarNav = useCallback(() => {
    const v = vistas.current.get(ativa)
    try {
      setNav({ tras: !!v?.canGoBack(), frente: !!v?.canGoForward() })
    } catch {
      setNav({ tras: false, frente: false })
    }
  }, [ativa])

  const mudarAba = useCallback((id: string, m: Partial<Aba>) => setAbas((l) => l.map((a) => (a.id === id ? { ...a, ...m } : a))), [])

  const abrirSeparador = useCallback((url = '') => {
    setAbas((l) => {
      if (l.length >= LIMITES_BROWSER.separadores) {
        setAviso(`Máximo de ${LIMITES_BROWSER.separadores} separadores. Fecha um primeiro.`)
        return l
      }
      const a = abaNova(url)
      setAtiva(a.id)
      return [...l, a]
    })
  }, [])

  const fecharSeparador = (id: string): void => {
    vistas.current.delete(id)
    setAbas((l) => {
      const resto = l.filter((a) => a.id !== id)
      const final = resto.length ? resto : [abaNova()]
      if (id === ativa) setAtiva(final[Math.max(0, l.findIndex((a) => a.id === id) - 1)]?.id ?? final[0]!.id)
      return final
    })
  }

  /** Abre no separador ativo (ou num novo, se o ativo for a página inicial e não houver vista). */
  const irPara = (texto: string): void => {
    const url = normalizarEntrada(texto)
    if (!url) return
    const v = vistas.current.get(atual.id)
    if (v && atual.inicio) void v.loadURL(url).catch(() => {})
    else mudarAba(atual.id, { url, inicio: url, titulo: dominio(url), aCarregar: true })
    setEndereco(url)
    setVerHist(false)
  }

  // Eventos do main: páginas que pedem janela nova abrem como separador; texto da IA em stream.
  useEffect(
    () =>
      window.api.browser.aoEvento((e) => {
        if (e.tipo === 'novaAba') {
          if (urlPermitida(e.url)) abrirSeparador(e.url)
          return
        }
        if (e.pedido !== pedidoAtual.current) return
        if (e.tipo === 'texto') setStream((s) => s + e.texto)
        else {
          setConversa((c) => [...c, e.erro && !e.texto ? { papel: 'ia', texto: e.erro, erro: true } : { papel: 'ia', texto: e.texto }])
          setStream('')
          setAResponder(false)
          pedidoAtual.current = null
        }
      }),
    [abrirSeparador],
  )

  // A barra de endereço acompanha o separador ativo.
  useEffect(() => {
    setEndereco(atual.url)
    atualizarNav()
  }, [ativa, atual.url, atualizarNav])

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(''), 4000)
    return () => clearTimeout(t)
  }, [aviso])

  /** Liga os eventos de um <webview> quando monta. */
  const ligarVista = (aba: Aba) => (el: HTMLElement | null) => {
    if (!el) return
    const v = el as Webview
    if (vistas.current.get(aba.id) === v) return
    vistas.current.set(aba.id, v)
    const naveg = (e: Event): void => {
      const url = (e as unknown as { url: string }).url
      if (urlPermitida(url)) mudarAba(aba.id, { url })
      atualizarNav()
    }
    v.addEventListener('did-navigate', naveg)
    v.addEventListener('did-navigate-in-page', naveg)
    v.addEventListener('page-title-updated', (e) => mudarAba(aba.id, { titulo: (e as unknown as { title: string }).title.slice(0, LIMITES_BROWSER.titulo) }))
    v.addEventListener('page-favicon-updated', (e) => {
      const f = (e as unknown as { favicons: string[] }).favicons.find((x) => /^https:\/\//i.test(x))
      if (f) mudarAba(aba.id, { icone: f })
    })
    v.addEventListener('did-start-loading', () => mudarAba(aba.id, { aCarregar: true }))
    v.addEventListener('did-stop-loading', () => {
      mudarAba(aba.id, { aCarregar: false })
      atualizarNav()
      // histórico + miniatura, lidos no main (só páginas do Browser)
      setTimeout(() => {
        try {
          void window.api.browser.visitou(v.getWebContentsId()).then(recarregarHist).catch(() => {})
        } catch {
          // a vista já fechou
        }
      }, 1200)
    })
  }

  const vistaAtiva = (): Webview | null => (atual.inicio ? (vistas.current.get(atual.id) ?? null) : null)

  const perguntar = async (texto: string): Promise<void> => {
    const t = texto.trim()
    const v = vistaAtiva()
    if (!t || aResponder) return
    if (!v) {
      setAviso('Abre uma página primeiro: a IA responde sobre a página aberta.')
      return
    }
    const antes = conversa.filter((m) => !m.erro)
    setConversa((c) => [...c, { papel: 'eu', texto: t }])
    setPergunta('')
    setAResponder(true)
    setStream('')
    try {
      const r = await window.api.browser.perguntar(v.getWebContentsId(), t, antes)
      if (!r.ok) {
        setConversa((c) => [...c, { papel: 'ia', texto: r.erro ?? 'Não consegui responder.', erro: true }])
        setAResponder(false)
      } else pedidoAtual.current = r.pedido ?? null
    } catch (e) {
      setConversa((c) => [...c, { papel: 'ia', texto: msg(e), erro: true }])
      setAResponder(false)
    }
  }

  const guardar = async (): Promise<void> => {
    const v = vistaAtiva()
    if (!v) return setAviso('Abre uma página primeiro.')
    try {
      const f = await window.api.browser.guardarNoVault(v.getWebContentsId())
      setAviso(`Guardado no vault: ${f.split(/[\\/]/).pop()}`)
    } catch (e) {
      setAviso(msg(e))
    }
  }

  const enviarEndereco = (e: FormEvent): void => {
    e.preventDefault()
    irPara(endereco)
  }

  return (
    <div className="br">
      <div className="br-abas">
        {abas.map((a) => (
          <div key={a.id} className={`br-aba ${a.id === ativa ? 'on' : ''}`} onClick={() => setAtiva(a.id)} title={a.titulo}>
            {a.aCarregar ? <span className="br-roda" /> : a.icone ? <img src={a.icone} alt="" className="br-ico" referrerPolicy="no-referrer" /> : <span className="br-ico br-ico-vazio" />}
            <span className="br-aba-t">{a.titulo || 'Novo separador'}</span>
            <button className="br-x" aria-label="Fechar separador" onClick={(e) => { e.stopPropagation(); fecharSeparador(a.id) }}><X size={12} /></button>
          </div>
        ))}
        <button className="br-mais" aria-label="Novo separador" onClick={() => abrirSeparador()}><Plus size={14} /></button>
        <span className="br-flex" />
        <span className="br-conta">{abas.length} {abas.length === 1 ? 'separador' : 'separadores'}</span>
      </div>

      <div className="br-nav">
        <button className="br-ic" disabled={!nav.tras} onClick={() => vistaAtiva()?.goBack()} aria-label="Voltar"><ArrowLeft size={15} /></button>
        <button className="br-ic" disabled={!nav.frente} onClick={() => vistaAtiva()?.goForward()} aria-label="Avançar"><ArrowRight size={15} /></button>
        <button className="br-ic" onClick={() => (atual.aCarregar ? vistaAtiva()?.stop() : vistaAtiva()?.reload())} aria-label={atual.aCarregar ? 'Parar' : 'Recarregar'}>{atual.aCarregar ? <X size={15} /> : <RotateCw size={14} />}</button>
        <form className="br-url" onSubmit={enviarEndereco}>
          {atual.url.startsWith('https://') && <Lock size={12} className="br-cad" />}
          <input value={endereco} onChange={(e) => setEndereco(e.target.value)} onFocus={(e) => e.target.select()} placeholder="Pesquisa ou escreve um endereço" spellCheck={false} />
        </form>
        <button className="btn" onClick={() => void guardar()} disabled={!atual.url}><BookmarkPlus size={14} /> Guardar no vault</button>
        <button className="btn" onClick={() => atual.url && void window.api.browser.abrirFora(atual.url).catch((e) => setAviso(msg(e)))} disabled={!atual.url}><ExternalLink size={14} /> Abrir no Brave</button>
        <button className={`btn ${iaAberta ? 'btn-ouro' : ''}`} onClick={() => setIaAberta((x) => !x)}><Sparkles size={14} /> IA</button>
      </div>

      <div className="br-corpo">
        <aside className={`br-carril ${carrilAberto ? 'aberto' : ''}`}>
          {FAVORITOS.map((f) => (
            <button key={f.url} className="br-fav" onClick={() => irPara(f.url)} title={f.nome}>
              <span className="br-fav-i" style={{ background: f.cor }}>{f.sigla}</span>
              {carrilAberto && <span>{f.nome}</span>}
            </button>
          ))}
          <span className="br-sep" />
          <button className={`br-fav ${verHist ? 'on' : ''}`} onClick={() => setVerHist((x) => !x)} title="Histórico">
            <span className="br-fav-i neutro"><Clock size={14} /></span>
            {carrilAberto && <span>Histórico</span>}
          </button>
          <span className="br-flex" />
          <button className="br-fav" onClick={() => setCarrilAberto((x) => !x)} title={carrilAberto ? 'Encolher' : 'Mostrar nomes'}>
            <span className="br-fav-i neutro">{carrilAberto ? <ChevronsLeft size={14} /> : <ChevronsRight size={14} />}</span>
          </button>
        </aside>

        <div className="br-palco">
          {abas.map((a) =>
            a.inicio ? (
              <webview
                key={a.id}
                ref={ligarVista(a) as unknown as React.Ref<HTMLElement>}
                src={a.inicio}
                partition={PARTICAO_BROWSER}
                webpreferences="contextIsolation=yes,nodeIntegration=no,sandbox=yes"
                allowpopups={'true' as unknown as boolean}
                className={`br-vista ${a.id === ativa ? 'on' : ''}`}
              />
            ) : null,
          )}
          {!atual.inicio && <PaginaInicial hist={hist} irPara={irPara} perguntarIA={() => setIaAberta(true)} />}
          {verHist && (
            <div className="br-hist">
              <div className="br-hist-cab">
                <b>Histórico</b>
                <button className="btn" onClick={() => void window.api.browser.limparHistorico().then(recarregarHist)}><Trash2 size={13} /> Limpar</button>
              </div>
              {hist.length === 0 && <p className="mut">Ainda não abriste páginas.</p>}
              {hist.map((h) => (
                <button key={h.url} className="br-hist-l" onClick={() => irPara(h.url)}>
                  <span className="br-hist-t">{h.titulo}</span>
                  <span className="mut">{dominio(h.url)} · {quando(h.em)}</span>
                </button>
              ))}
            </div>
          )}
          {aviso && <div className="br-aviso">{aviso}</div>}
        </div>

        {iaAberta && (
          <aside className="br-ia">
            <h3>Pergunta sobre esta página <span>Claude</span></h3>
            <div className="br-ctx">
              {atual.icone ? <img src={atual.icone} alt="" className="br-ico" referrerPolicy="no-referrer" /> : <span className="br-ico br-ico-vazio" />}
              {atual.url ? <>A ler: {atual.titulo || dominio(atual.url)}</> : 'Abre uma página para perguntar sobre ela.'}
            </div>
            <div className="br-msgs">
              {conversa.map((m, i) => (
                <div key={i} className={`br-msg ${m.papel} ${m.erro ? 'erro' : ''}`}>{m.papel === 'ia' && !m.erro ? <Markdown texto={m.texto} /> : m.texto}</div>
              ))}
              {aResponder && <div className="br-msg ia">{stream ? <Markdown texto={stream} /> : <span className="br-pontos"><i /><i /><i /></span>}</div>}
            </div>
            <div className="br-chips">
              {NOME_ATALHO.map((n, i) => (
                <button key={n} onClick={() => void perguntar(ATALHOS_IA[i]!)} disabled={aResponder || !atual.url}>{n}</button>
              ))}
              {conversa.length > 0 && !aResponder && <button onClick={() => setConversa([])}>Limpar conversa</button>}
            </div>
            <form className="br-perg" onSubmit={(e) => { e.preventDefault(); void perguntar(pergunta) }}>
              <textarea value={pergunta} onChange={(e) => setPergunta(e.target.value)} placeholder="Pergunta sobre esta página…" rows={2} maxLength={LIMITES_BROWSER.pergunta}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void perguntar(pergunta) } }} />
              {aResponder ? (
                <button type="button" className="br-env" aria-label="Parar" onClick={() => void window.api.browser.parar()}><Square size={13} /></button>
              ) : (
                <button type="submit" className="br-env" aria-label="Enviar" disabled={!pergunta.trim()}>↑</button>
              )}
            </form>
          </aside>
        )}
      </div>
    </div>
  )
}

function PaginaInicial({ hist, irPara, perguntarIA }: { hist: VisitaBrowser[]; irPara: (t: string) => void; perguntarIA: () => void }) {
  const [q, setQ] = useState('')
  const recentes = hist.slice(0, 8)
  return (
    <div className="br-nova">
      <form className="br-busca" onSubmit={(e) => { e.preventDefault(); irPara(q) }}>
        <span>⌕</span>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisa no Google ou escreve um endereço" spellCheck={false} />
      </form>
      <div className="br-chips centro">
        <button onClick={perguntarIA}><Sparkles size={12} /> Abrir o painel da IA</button>
        {hist[0] && <button onClick={() => irPara(hist[0]!.url)}>Voltar a {dominio(hist[0].url)}</button>}
      </div>
      <h4>Visitados recentemente</h4>
      {recentes.length === 0 && <p className="mut">Os sites que abrires aparecem aqui.</p>}
      <div className="br-sites">
        {recentes.map((h) => (
          <button key={h.url} className="br-site" onClick={() => irPara(h.url)} title={h.url}>
            <div className="br-th">{h.miniatura ? <img src={h.miniatura} alt="" /> : <span>{dominio(h.url).slice(0, 1).toUpperCase()}</span>}</div>
            <div className="br-nm"><span>{h.titulo || dominio(h.url)}</span><small>{quando(h.em)}</small></div>
          </button>
        ))}
      </div>
    </div>
  )
}
