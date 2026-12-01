import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Bot, Building2, Headphones, ChevronsUpDown, ChartColumn, Check, CircleUserRound, ClipboardCheck, Clock, FileText, Flame, Link2, LayoutGrid, Megaphone, PanelsTopLeft, PenLine, Plus, Search, Settings as SettingsIcon, Sparkles, Trophy, Users, Wallet, Zap, CalendarDays, GalleryHorizontal, Globe, Library, ScanSearch } from 'lucide-react'
import type { Criativo, EstadoValidacao, Espaco, LinhaPlacar, Marca, MeuTemplate } from '../../shared/tipos'
import { Settings } from './Settings'
import { Copiloto } from './Copiloto'
import { Custos } from './Custos'
import { Ligacoes } from './Ligacoes'
import { Desempenho } from './Desempenho'
import { Spy } from './Spy'
import { Scripts } from './Scripts'
import { Create } from './Create'
import { Review } from './Review'
import { Ads, type MsgLote } from './Ads'
import { Brand, Templates, Winners } from './Biblioteca'
import { I18nProvider, useT } from './i18n'
import { useBiblioteca, type EstK } from './ui'
import { winnerNn } from '../../shared/biblioteca'
import logoLR from './assets/espacos/espaco-exemplo.png'
import logoSegundo from './assets/espacos/espaco-segundo.svg'
import golfista from './assets/brand/elite-golfer.png'
import { Tendencias } from './Tendencias'
import { Hooks } from './Hooks'
import { Estrategias } from './Estrategias'
import { Carrosseis } from './Carrosseis'
import { Pesquisa } from './Pesquisa'
import { EngenhariaReversa } from './EngenhariaReversa'
import { BibliotecaReverse } from './BibliotecaReverse'
import { Viral } from './Viral'
import { AgentFloor, Crm } from './Local'
import type { Tendencia } from '../../shared/elite'

type Tela = 'review' | 'ads' | 'performance' | 'create' | 'scripts' | 'templates' | 'winners' | 'spy' | 'brand' | 'costs' | 'links' | 'settings' | 'trends' | 'viral' | 'hooks' | 'strategies' | 'carousels' | 'research' | 'reverse' | 'reverseLib' | 'crm' | 'agents'
type EspacoComMarcas = Espaco & { marcas: Marca[] }

const LOGOS: Record<string, string> = {}
const CAMPS_VAZIOS: Record<string, string[]> = { 'Espaço Terceiro': ['Student founders'], 'Espaço Segundo': ['Consultores imobiliários'] }
const COR_CAMP = ['#4CC38A', '#8AB4F8', '#E8B93A', '#B4B7BC', '#B4B7BC', '#B4B7BC']
const ICO: Record<string, ReactNode> = {
  review: <ClipboardCheck />, ads: <LayoutGrid />, performance: <ChartColumn />, create: <Plus />, scripts: <FileText />,
  templates: <PanelsTopLeft />, winners: <Trophy />, spy: <Search />, brand: <Clock />, costs: <Wallet />, links: <Link2 />, settings: <SettingsIcon />,
  trends: <Flame />, viral: <PenLine />, hooks: <Zap />, strategies: <CalendarDays />, carousels: <GalleryHorizontal />, research: <Globe />, reverse: <ScanSearch />, reverseLib: <Library />, crm: <Users />, agents: <Bot />,
}
const NAME_KEY: Record<Tela, string> = {
  review: 'nav.review', ads: 'nav.ads', performance: 'nav.performance', create: 'nav.create', scripts: 'nav.scripts', templates: 'nav.templates', winners: 'nav.winners', spy: 'nav.spy', brand: 'nav.brand', costs: 'nav.costs', links: 'nav.links', settings: 'nav.settings',
  trends: 'nav.trends', viral: 'nav.viral', hooks: 'nav.hooks', strategies: 'nav.strategies', carousels: 'nav.carousels', research: 'nav.research', reverse: 'nav.reverse', reverseLib: 'nav.reverseLib', crm: 'nav.crm', agents: 'nav.agents',
}
// Navegação em dois níveis (opção D, 24/11): o menu principal mostra as 4 áreas com nome; o menu ao lado só as telas da área escolhida.
type Area = 'conteudo' | 'reverse' | 'agencia' | 'anuncios' | 'conta'
const AREAS: { id: Area; label: string; ico: ReactNode; telas: Tela[] }[] = [
  { id: 'conteudo', label: 'sec.content', ico: <Flame />, telas: ['trends', 'viral', 'hooks', 'strategies', 'carousels', 'research'] },
  { id: 'reverse', label: 'sec.reverse', ico: <ScanSearch />, telas: ['reverse', 'reverseLib'] },
  { id: 'agencia', label: 'sec.agency', ico: <Building2 />, telas: ['crm', 'agents'] },
  { id: 'anuncios', label: 'sec.ads', ico: <Megaphone />, telas: ['review', 'ads', 'performance', 'create', 'scripts', 'templates', 'winners', 'spy', 'brand', 'costs'] },
  { id: 'conta', label: 'sec.account', ico: <CircleUserRound />, telas: ['links', 'settings'] },
]
const areaDe = (x: Tela): Area => AREAS.find((a) => a.telas.includes(x))?.id ?? 'anuncios'
const lerLS = (k: string): string | null => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}

function Logo({ espaco }: { espaco: Espaco }) {
  const src = LOGOS[espaco.nome]
  if (src) return <span className="lg"><img src={src} alt="" /></span>
  return <span className="lg mono-lg">{espaco.nome.slice(0, 1)}</span>
}

function Shell() {
  const { t, lang, setLang } = useT()
  const [tela, setTela] = useState<Tela>('review')
  const [espacos, setEspacos] = useState<EspacoComMarcas[]>([])
  const [espacoId, setEspacoId] = useState<number | null>(null)
  const [menu, setMenu] = useState(false)
  const [camp, setCamp] = useState('')
  const [criativos, setCriativos] = useState<Criativo[] | null>(null)
  const [estados, setEstados] = useState<Record<number, EstadoValidacao>>({})
  const [nScripts, setNScripts] = useState(0)
  const [placar, setPlacar] = useState<LinhaPlacar[]>([])
  const [selId, setSelId] = useState<number | null>(null)
  const [abrirId, setAbrirId] = useState<number | null>(null)
  // Elite Ecosystem: tendência levada para o gerador e guião gerado a abrir no editor.
  const [tendencia, setTendencia] = useState<Tendencia | null>(null)
  const [abrirScriptId, setAbrirScriptId] = useState<number | null>(null)
  const [preset, setPreset] = useState<MeuTemplate | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [lote, setLote] = useState<MsgLote | null>(null)
  const [aExportar, setAExportar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const bib = useBiblioteca()
  const [cop, setCop] = useState(false)
  const [nSpy, setNSpy] = useState(0)
  const lerNSpy = useCallback(() => { if (espacoId != null) window.api.spy.contarNovos(espacoId).then(setNSpy).catch(() => undefined) }, [espacoId])
  useEffect(() => { lerNSpy() }, [lerNSpy])
  const [atualReview, setAtualReview] = useState<Criativo | null>(null)
  useEffect(() => {
    const h = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCop((v) => !v)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  useEffect(() => {
    window.api.espacos().then((e) => {
      setEspacos(e)
      const guardado = Number(lerLS('asai-espaco'))
      setEspacoId(e.find((x) => x.id === guardado)?.id ?? e[0]?.id ?? null)
    }).catch((x: unknown) => setErro(x instanceof Error ? x.message : String(x)))
  }, [])

  const espaco = espacos.find((e) => e.id === espacoId) ?? null
  const recarregar = useCallback(async (): Promise<void> => {
    if (espacoId === null) return
    const [c, e, s] = await Promise.all([window.api.criativos.list(espacoId), window.api.validacao.estados(espacoId), window.api.scripts.list(espacoId)])
    setCriativos(c)
    setEstados(e)
    setNScripts(s.length)
  }, [espacoId])
  useEffect(() => {
    setCriativos(null)
    setPicked(new Set())
    setLote(null)
    setCamp('')
    recarregar().catch((x: unknown) => setErro(x instanceof Error ? x.message : String(x)))
  }, [recarregar])
  useEffect(() => {
    if (tela === 'ads' || tela === 'templates' || tela === 'winners') recarregar().catch(() => undefined)
    if (tela === 'brand' && espacoId !== null) window.api.validacao.placar(espacoId).then(setPlacar).catch(() => undefined)
  }, [tela, espacoId, recarregar])

  const escolher = (id: number): void => {
    setEspacoId(id)
    setMenu(false)
    setSelId(null)
    setAbrirId(null)
    try {
      localStorage.setItem('asai-espaco', String(id))
    } catch {
      // sem armazenamento: o espaco vale so nesta sessao
    }
  }
  const area = areaDe(tela)
  // Última tela de cada área: carregar no ícone da área volta para onde estava.
  const [ultima, setUltima] = useState<Record<Area, Tela>>({ conteudo: 'trends', reverse: 'reverse', agencia: 'crm', anuncios: 'review', conta: 'links' })
  useEffect(() => setUltima((u) => (u[areaDe(tela)] === tela ? u : { ...u, [areaDe(tela)]: tela })), [tela])
  // Um hook ou uma ideia da área Conteúdo vira tema em Guiões virais (o mesmo caminho das Tendências).
  const usarEmGuiao = (texto: string): void => {
    setTendencia({ id: `cnt-${Date.now()}`, fonte: 'web', titulo: texto.slice(0, 400), meta: 'Conteúdo', geo: 'PT' })
    ir('viral')
  }
  const ir = (x: Tela, c = ''): void => {
    if (x !== 'scripts') setAbrirScriptId(null)
    setTela(x)
    setCamp(c)
    setAbrirId(null)
    setSelId(null)
  }
  const criar = (id: number | null = null): void => {
    setAbrirId(id)
    setPreset(null)
    setTela('create')
  }
  const abrirMeu = (m: MeuTemplate): void => {
    setAbrirId(null)
    setPreset(m)
    setTela('create')
  }
  const abrirAd = (c: Criativo, k: EstK): void => {
    if (k === 'review') {
      setSelId(c.id)
      setTela('review')
    } else criar(c.id)
  }

  const lista = criativos ?? []
  const nPorValidar = lista.filter((c) => (estados[c.id] ?? 'por_validar') === 'por_validar' && c.estado !== 'live').length
  const camps = useMemo(() => {
    const n = new Map<string, number>()
    for (const c of lista) n.set(c.nicho, (n.get(c.nicho) ?? 0) + 1)
    if (!n.size && espaco) for (const v of CAMPS_VAZIOS[espaco.nome] ?? []) n.set(v, 0)
    return [...n].sort((a, b) => b[1] - a[1])
  }, [lista, espaco])
  const nTemplates = new Set(lista.map((c) => c.modelo)).size
  const nNicho = (n: string): string => (t(`nicho.${n}`) === `nicho.${n}` ? n : t(`nicho.${n}`))

  const exportar = async (): Promise<void> => {
    const sel = lista.filter((c) => picked.has(c.id))
    const ok = sel.filter((c) => estados[c.id] === 'aprovado')
    const fora = sel.filter((c) => estados[c.id] !== 'aprovado').map((c) => ({ codigo: c.codigo, motivo: t('ads.notApproved', { estado: t(`st.${estados[c.id] === 'a_refazer' ? 'redo' : estados[c.id] === 'morto' ? 'dead' : 'review'}`) }) }))
    setAExportar(true)
    try {
      const r = ok.length ? await window.api.criativos.exportarLote(ok.map((c) => c.id)) : { pasta: null, itens: [] }
      const feitos = r.itens.filter((i) => i.ok).length
      const falhas = r.itens.filter((i) => !i.ok).map((i) => ({ codigo: i.codigo, motivo: i.erro ?? '' }))
      const todosFora = [...fora, ...falhas]
      setLote({ texto: feitos ? t('ads.exported', { n: feitos }) : t('ads.blocked', { n: todosFora.length }), fora: todosFora, erro: !feitos })
      if (feitos) setPicked(new Set())
    } catch (x) {
      setLote({ texto: t('common.err', { e: x instanceof Error ? x.message : String(x) }), fora: [], erro: true })
    } finally {
      setAExportar(false)
    }
  }

  const nome = espaco?.nome ?? ''
  const ctaPri = (
    <button type="button" className="btn pri" onClick={() => criar()}>{t('top.newAd')}<span className="kbd inv">C</span></button>
  )
  const acoes =
    tela === 'ads' && picked.size ? (
      <>
        <button type="button" className="btn" onClick={() => setPicked(new Set())}>{t('top.selected', { n: picked.size })} ✕</button>
        <button type="button" className="btn pri" disabled={aExportar} onClick={() => void exportar()}>{aExportar ? t('top.exporting') : t('top.export', { n: picked.size })}</button>
      </>
    ) : tela === 'ads' || tela === 'templates' ? ctaPri : tela === 'review' ? (
      <span className="mut">{t('top.keys')} <span className="kbd">A</span> {t('top.keyA')} <span className="kbd">1–6</span> {t('top.key16')} <span className="kbd">→</span> {t('top.keyNext')}</span>
    ) : null


  // Contadores dos separadores (o que antes aparecia no menu lateral).
  const contagem: Partial<Record<Tela, number>> = { review: nPorValidar, ads: lista.length, scripts: nScripts, templates: nTemplates, winners: bib?.vencedores.length ?? 0, spy: nSpy }
  const areaAtual = AREAS.find((a) => a.id === area)!
  const tab = (x: Tela): ReactNode => {
    const n = contagem[x]
    return (
      <button key={x} type="button" className={`cr-tab ${tela === x && !camp ? 'on' : ''}`} data-go={x} aria-current={tela === x && !camp ? 'page' : undefined} onClick={() => ir(x)}>
        {ICO[x]}
        <span>{t(NAME_KEY[x])}</span>
        {n ? <span className={`ct ${x === 'review' || x === 'spy' ? 'l' : ''}`}>{n}</span> : null}
      </button>
    )
  }
  const abrirExterno = (f: () => Promise<unknown>): void => {
    f().catch((x: unknown) => setErro(x instanceof Error ? x.message : String(x)))
  }

  return (
    <div className={`app cristal ${cop ? 'chat-on' : ''}`}>
      {/* Barra de topo: marca, área, espaço e as ferramentas que abrem fora (como no Cinemex). */}
      <header className="cr-top">
        <span className="cr-logo"><img src={golfista} alt="" />Elite Ecosystem</span>
        <span className="cr-area">{t(areaAtual.label)}</span>
        <div className="cr-ws">
          <button type="button" className="cr-pill" id="wsBtn" aria-expanded={menu} aria-controls="wsMenu" aria-label={t('side.switchSpace')} onClick={() => setMenu((m) => !m)}>
            {espaco && <Logo espaco={espaco} />}
            <span>{nome}</span>
            <ChevronsUpDown size={14} />
          </button>
          {menu && (
            <div className="wsmenu cr-pop" id="wsMenu">
              {espacos.map((e) => (
                <button key={e.id} type="button" className="ws" data-sp={e.id} onClick={() => escolher(e.id)}>
                  <Logo espaco={e} />
                  <span className="nm">{e.nome}<br /><span className="sub">{e.marcas[0]?.lingua ?? ''}</span></span>
                  {e.id === espacoId && <Check className="chev" />}
                </button>
              ))}
              <button type="button" className="ws" disabled style={{ color: 'var(--muted)' }}><span className="lg dash">+</span><span className="nm">{t('side.newSpace')}</span></button>
            </div>
          )}
        </div>
        <span className="sp" />
        <span className="acts">{acoes}</span>
        <button type="button" className="cr-pill" title={t('rail.floorHint')} onClick={() => abrirExterno(() => window.api.elite.abrirAgentFloor())}><Bot size={15} />{t('rail.floor')}</button>
        <button type="button" className="cr-pill" title={t('rail.callHint')} onClick={() => abrirExterno(() => window.api.elite.abrirCall())}><Headphones size={15} />{t('rail.call')}</button>
        <button type="button" className={`cr-pill acc ${cop ? 'on' : ''}`} data-cp-toggle aria-pressed={cop} title={`${t('cp.open')} (Ctrl K)`} onClick={() => setCop((v) => !v)}><Sparkles size={15} />{t('cp.short')}</button>
      </header>

      {/* O painel de vidro: separadores da área em cima, o ecrã por baixo. */}
      <main className="main cr-box">
        <nav className="cr-head" aria-label={t(areaAtual.label)}>
          {areaAtual.telas.map(tab)}
        </nav>
        {tela === 'ads' && camps.length > 0 && (
          <div className="cr-camps" aria-label={t('nav.campaigns')}>
            <button type="button" className={`cr-chip ${!camp ? 'on' : ''}`} onClick={() => ir('ads')}>Todas</button>
            {camps.map(([n, k], j) => (
              <button key={n} type="button" className={`cr-chip ${camp === n ? 'on' : ''}`} data-go="ads" data-camp={n} onClick={() => ir('ads', n)}>
                <span className="dot" style={{ background: COR_CAMP[j % COR_CAMP.length] }} />
                {nNicho(n)}
                <span className="ct">{k}</span>
              </button>
            ))}
          </div>
        )}
        <div className={`view ${tela === 'review' || tela === 'create' || tela === 'crm' || tela === 'agents' ? 'flush' : ''}`}>
          {erro && <p className="err pad" role="alert">{erro}</p>}
          {espaco && tela === 'review' && <Review espacoId={espaco.id} espacoNome={nome} selId={selId} onMudou={recarregar} onCriar={() => criar()} onAtual={setAtualReview} />}
          {espaco && tela === 'ads' && <Ads espacoId={espaco.id} espacoNome={nome} criativos={criativos} estados={estados} camp={camp} picked={picked} setPicked={setPicked} msg={lote} onAbrir={abrirAd} onCriar={() => criar()} />}
          {espaco && tela === 'performance' && <Desempenho key={espaco.id} espacoId={espaco.id} onLigacoes={() => ir('links')} />}
          {espaco && tela === 'create' && <Create key={`${abrirId ?? 'n'}-${preset?.id ?? 'p'}-${espaco.id}`} espacoId={espaco.id} espacoNome={nome} nicho={camp || undefined} abrirId={abrirId} preset={preset} onMudou={recarregar} onReview={(id) => { setSelId(id); setTela('review') }} />}
          {espaco && tela === 'scripts' && <div className="pad"><Scripts espacoId={espaco.id} abrirId={abrirScriptId} onGerarIA={() => ir('viral')} /></div>}
          {tela === 'trends' && <Tendencias espacoId={espaco?.id ?? null} onFazerGuiao={(x) => { setTendencia(x); ir('viral') }} onIrValidar={() => { void recarregar(); ir('review') }} />}
          {espaco && tela === 'viral' && <Viral espacoId={espaco.id} tendencia={tendencia} onLimparTendencia={() => setTendencia(null)} onFeito={(id) => { setAbrirScriptId(id); void recarregar(); ir('scripts') }} onLigacoes={() => ir('links')} />}
          {tela === 'hooks' && <Hooks onUsarEmGuiao={usarEmGuiao} onLigacoes={() => ir('links')} />}
          {tela === 'strategies' && <Estrategias onUsarEmGuiao={usarEmGuiao} onLigacoes={() => ir('links')} />}
          {tela === 'carousels' && <Carrosseis onLigacoes={() => ir('links')} />}
          {tela === 'research' && <Pesquisa onMandarHooks={(x) => { setTendencia({ id: `pq-${Date.now()}`, fonte: 'web', titulo: x.slice(0, 400), meta: 'Pesquisa', geo: 'PT' }); ir('viral') }} />}
          {tela === 'reverse' && <EngenhariaReversa onBiblioteca={() => ir('reverseLib')} />}
          {tela === 'reverseLib' && <BibliotecaReverse onIrAnalisar={() => ir('reverse')} />}
          {tela === 'crm' && <Crm />}
          {tela === 'agents' && <AgentFloor />}
          {espaco && tela === 'templates' && <Templates espacoId={espaco.id} onAbrirMeu={abrirMeu} espacoNome={nome} criativos={criativos} estados={estados} onCriar={() => criar()} onAbrir={(c) => criar(c.id)} />}
          {espaco && tela === 'winners' && <Winners criativos={criativos} />}
          {espaco && tela === 'brand' && <Brand espacoId={espaco.id} espacoNome={nome} marcas={espaco.marcas} logo={LOGOS[nome] ?? null} placar={placar} />}
          {tela === 'costs' && <Custos />}
          {espaco && tela === 'spy' && <Spy key={espaco.id} espacoId={espaco.id} espacos={espacos.map((e) => ({ id: e.id, nome: e.nome }))} onMudou={lerNSpy} />}
          {espaco && tela === 'links' && <Ligacoes espacoId={espaco.id} />}
          {tela === 'settings' && <div className="pad"><Settings /></div>}
        </div>
      </main>

      {/* Páginas: cápsula de vidro em baixo, ao centro (como Média · Cut · Editar no Cinemex). */}
      <footer className="cr-foot">
        <div className="cr-foot-l">
          <button type="button" className={`cr-pill ${area === 'conta' ? 'on' : ''}`} aria-label={t('sec.account')} title={t('sec.account')} onClick={() => ir(ultima.conta)}><SettingsIcon size={15} /></button>
          <div className="cr-seg" role="group" aria-label={t('side.langLabel')}>
            <button type="button" className={lang === 'pt' ? 'on' : ''} aria-pressed={lang === 'pt'} onClick={() => setLang('pt')}>PT</button>
            <button type="button" className={lang === 'en' ? 'on' : ''} aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
          </div>
        </div>
        <nav className="cr-pages" aria-label={t('side.nav')}>
          {AREAS.filter((a) => a.id !== 'conta').map((a) => (
            <button key={a.id} type="button" className={area === a.id ? 'on' : ''} aria-current={area === a.id ? 'page' : undefined} onClick={() => ir(ultima[a.id])}>
              {a.ico}
              <span>{t(a.label)}</span>
              {a.id === 'anuncios' && nPorValidar > 0 && <i className="cr-dot" aria-label={`${nPorValidar} por validar`} />}
            </button>
          ))}
        </nav>
        <div className="cr-foot-r">
          {nPorValidar > 0 && <button type="button" className="cr-pill" onClick={() => ir('review')}><span className="cr-live" />{nPorValidar} por validar</button>}
        </div>
      </footer>
      {espaco && (
        <Copiloto
          aberto={cop}
          onFechar={() => setCop(false)}
          espacoId={espaco.id}
          espacoNome={nome}
          tela={tela}
          nomeTela={t(NAME_KEY[tela])}
          criativoAtual={tela === 'review' ? atualReview : tela === 'create' && abrirId !== null ? (lista.find((c) => c.id === abrirId) ?? null) : null}
          onAbrirCriativo={(id) => { setSelId(id); setAbrirId(null); setTela('review') }}
          onNavegar={(x, id) => { if (x in NAME_KEY) { if (x === 'create') criar(id); else if (x === 'review') { setSelId(id); setTela('review') } else ir(x as Tela) } }}
          onMudou={() => void recarregar()}
        />
      )}
    </div>
  )
}

export function App() {
  return (
    <I18nProvider>
      <Shell />
    </I18nProvider>
  )
}
// winnerNn re-exportado para quem precisar de ligar um criativo ao seu vencedor a partir do shell.
export { winnerNn }
