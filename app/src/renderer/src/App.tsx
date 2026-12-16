import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Bot, Building2, Headphones, ChevronsLeft, ChevronsRight, ChevronsUpDown, ChartColumn, Check, CircleUserRound, ClipboardCheck, Clock, FileText, Flame, Link2, LayoutGrid, Megaphone, PanelsTopLeft, PenLine, Plus, Search, Settings as SettingsIcon, Sparkles, Trophy, Users, Wallet, Zap, CalendarDays, GalleryHorizontal, Globe, Library, MailCheck, ScanSearch, Clapperboard, Upload, Download as DownloadIco, ListChecks, Film, Columns3, Compass, Workflow, MessageCircle, Cpu, Box, GraduationCap, Puzzle, Brain, Inbox as Inbox2, PhoneCall, KeyRound, Video } from 'lucide-react'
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
import golfista from './assets/brand/elite-golfer.png'
import { Tendencias } from './Tendencias'
import { Hooks } from './Hooks'
import { Estrategias } from './Estrategias'
import { Carrosseis } from './Carrosseis'
import { Pesquisa } from './Pesquisa'
import { Browser } from './Browser'
import { EngenhariaReversa } from './EngenhariaReversa'
import { BibliotecaReverse } from './BibliotecaReverse'
import { Estudo } from './Estudo'
import { Storyboard } from './Storyboard'
import { VerificarEmails } from './VerificarEmails'
import { Viral } from './Viral'
import { Publicar } from './Publicar'
import { AutomacoesIg } from './AutomacoesIg'
import { Cofre } from './Cofre'
import { WhatsappFluxo } from './WhatsappFluxo'
import { Descarregar } from './Descarregar'
import { AgentFloor, Crm } from './Local'
import { ComAgentFloor, FerramentaIA, InboxAgencia } from './IA'
import { IAComando } from './IAComando'
import { IAGuia } from './IAGuia'
import { IARotinas } from './IARotinas'
import { IACerebro } from './IACerebro'
import { IASkills } from './IASkills'
import { Semana } from './Semana'
import { Chamadas } from './Chamadas'
import { Reunioes } from './Reunioes'
import type { Tendencia } from '../../shared/elite'

type Tela = 'review' | 'campaigns' | 'ads' | 'performance' | 'create' | 'scripts' | 'templates' | 'winners' | 'spy' | 'brand' | 'costs' | 'links' | 'settings' | 'trends' | 'viral' | 'hooks' | 'strategies' | 'carousels' | 'research' | 'reverse' | 'reverseLib' | 'storyboard' | 'study' | 'emails' | 'crm' | 'agents' | 'clientContent' | 'publish' | 'igAuto' | 'vault' | 'download' | 'week' | 'iaComando' | 'iaTres' | 'iaGuia' | 'iaFluxo' | 'iaWhatsapp' | 'iaAutomacoes' | 'iaRotinas' | 'iaPredio' | 'iaSkills' | 'inbox' | 'iaCerebro' | 'calls' | 'meetings' | 'browser'
type EspacoComMarcas = Espaco & { marcas: Marca[] }

const LOGOS: Record<string, string> = { 'Elite Agency': golfista }
const CAMPS_VAZIOS: Record<string, string[]> = { 'Espaço Terceiro': ['Student founders'], 'Espaço Segundo': ['Consultores imobiliários'] }
const ICO: Record<string, ReactNode> = {
  review: <ClipboardCheck />, campaigns: <Megaphone />, ads: <LayoutGrid />, performance: <ChartColumn />, create: <Plus />, scripts: <FileText />,
  templates: <PanelsTopLeft />, winners: <Trophy />, spy: <Search />, brand: <Clock />, costs: <Wallet />, links: <Link2 />, settings: <SettingsIcon />,
  trends: <Flame />, viral: <PenLine />, hooks: <Zap />, strategies: <CalendarDays />, carousels: <GalleryHorizontal />, research: <Globe />, reverse: <ScanSearch />, reverseLib: <Library />, storyboard: <Film />, study: <GraduationCap />, emails: <MailCheck />, crm: <Users />, agents: <Bot />, clientContent: <Clapperboard />, publish: <Upload />, igAuto: <Workflow />, vault: <KeyRound />, download: <DownloadIco />, week: <ListChecks />,
  iaComando: <Bot />, iaTres: <Columns3 />, iaGuia: <Compass />, iaFluxo: <MessageCircle />, iaWhatsapp: <MessageCircle />, iaAutomacoes: <Zap />, iaRotinas: <Clock />, iaPredio: <Box />, inbox: <Inbox2 />, calls: <PhoneCall />, meetings: <Video />, iaSkills: <Puzzle />, iaCerebro: <Brain />, browser: <Globe />,
}
const NAME_KEY: Record<Tela, string> = {
  review: 'nav.review', campaigns: 'nav.campaigns', ads: 'nav.ads', performance: 'nav.performance', create: 'nav.create', scripts: 'nav.scripts', templates: 'nav.templates', winners: 'nav.winners', spy: 'nav.spy', brand: 'nav.brand', costs: 'nav.costs', links: 'nav.links', settings: 'nav.settings',
  trends: 'nav.trends', viral: 'nav.viral', hooks: 'nav.hooks', strategies: 'nav.strategies', carousels: 'nav.carousels', research: 'nav.research', reverse: 'nav.reverse', reverseLib: 'nav.reverseLib', storyboard: 'nav.storyboard', study: 'nav.study', emails: 'nav.emails', crm: 'nav.crm', agents: 'nav.agents', clientContent: 'nav.clientContent', publish: 'nav.publish', igAuto: 'nav.igAuto', vault: 'nav.vault', download: 'nav.download', week: 'nav.week',
  inbox: 'nav.inbox', calls: 'nav.calls', meetings: 'nav.meetings', iaComando: 'nav.iaComando', iaTres: 'nav.iaTres', iaGuia: 'nav.iaGuia', iaFluxo: 'nav.iaFluxo', iaWhatsapp: 'nav.iaWhatsapp', iaAutomacoes: 'nav.iaAutomacoes', iaRotinas: 'nav.iaRotinas', iaPredio: 'nav.iaPredio', iaSkills: 'nav.iaSkills', iaCerebro: 'nav.iaCerebro', browser: 'nav.browser',
}
// Navegação em dois níveis (opção D, 24/11): o menu principal mostra as 4 áreas com nome; o menu ao lado só as telas da área escolhida.
type Area = 'conteudo' | 'reverse' | 'agencia' | 'anuncios' | 'ias' | 'automacoes' | 'conta'
/** Bloco do menu: a agência (o trabalho) e a inteligência artificial (quem o faz). Conta fica fora dos dois. */
type Bloco = 'agencia' | 'ia' | 'conta'
const AREAS: { id: Area; label: string; ico: ReactNode; telas: Tela[]; bloco: Bloco }[] = [
  { id: 'conteudo', label: 'sec.content', ico: <Flame />, telas: ['trends', 'viral', 'hooks', 'strategies', 'carousels', 'publish', 'igAuto', 'download', 'research', 'clientContent'], bloco: 'agencia' },
  { id: 'reverse', label: 'sec.reverse', ico: <ScanSearch />, telas: ['reverse', 'storyboard', 'reverseLib', 'study'], bloco: 'agencia' },
  { id: 'agencia', label: 'sec.agency', ico: <Building2 />, telas: ['week', 'inbox', 'crm', 'calls', 'meetings', 'agents'], bloco: 'agencia' },
  { id: 'anuncios', label: 'sec.ads', ico: <Megaphone />, telas: ['campaigns', 'ads', 'review', 'performance', 'create', 'scripts', 'templates', 'winners', 'spy', 'brand', 'costs'], bloco: 'agencia' },
  // 10/12/2026: as ferramentas de IA do Agent Floor (o servidor dele continua em fundo, na bandeja).
  { id: 'ias', label: 'sec.ias', ico: <Cpu />, telas: ['iaCerebro', 'browser', 'iaComando', 'iaTres', 'iaGuia', 'iaFluxo', 'iaSkills', 'iaPredio'], bloco: 'ia' },
  { id: 'automacoes', label: 'sec.automacoes', ico: <Zap />, telas: ['iaAutomacoes', 'iaRotinas'], bloco: 'ia' },
  { id: 'conta', label: 'sec.account', ico: <CircleUserRound />, telas: ['links', 'vault', 'settings'], bloco: 'conta' },
]
const areaDe = (x: Tela): Area => AREAS.find((a) => a.telas.includes(x))?.id ?? 'anuncios'
const COR_CAMP = ['#4CC38A', '#8AB4F8', '#E8B93A', '#C58AF9', '#F28B82', '#78D9EC']
const lerLS = (k: string): string | null => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}

// Os espaços reais primeiro (Elite Agency, Goldrajch); os de exemplo no fim.
const PRIMEIROS = ['Elite Agency', 'Goldrajch']
const ordemEsp = (n: string): number => (PRIMEIROS.includes(n) ? PRIMEIROS.indexOf(n) : n.startsWith('Espaço ') ? 99 : 50)
function ordenarEspacos<T extends { id: number; nome: string }>(l: T[]): T[] {
  return [...l].sort((a, b) => ordemEsp(a.nome) - ordemEsp(b.nome) || a.id - b.id)
}

function Logo({ espaco }: { espaco: Espaco }) {
  const src = LOGOS[espaco.nome]
  if (src) return <span className="lg"><img src={src} alt="" /></span>
  return <span className="lg mono-lg">{espaco.nome.slice(0, 1)}</span>
}

function Shell() {
  const { t, lang, setLang } = useT()
  // Abre no último ecrã usado (antes abria sempre em Anúncios → Rever).
  const [tela, setTela] = useState<Tela>(() => {
    const g = lerLS('asai-tela') as Tela | null
    return g && g in NAME_KEY ? g : 'trends'
  })
  useEffect(() => {
    try {
      localStorage.setItem('asai-tela', tela)
    } catch {
      /* sem localStorage */
    }
  }, [tela])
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
  // Engenharia reversa → "Abrir storyboard" de uma análise de vídeo.
  const [sbAnalise, setSbAnalise] = useState<number | null>(null)
  const sbConsumido = useCallback(() => setSbAnalise(null), [])
  const [abrirScriptId, setAbrirScriptId] = useState<number | null>(null)
  const [preset, setPreset] = useState<MeuTemplate | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [lote, setLote] = useState<MsgLote | null>(null)
  const [aExportar, setAExportar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const bib = useBiblioteca()
  const [cop, setCop] = useState(false)
  // Menu encolhido (só ícones): lembra-se entre sessões.
  const [mini, setMini] = useState(() => lerLS('elite-menu-mini') === '1')
  const alternarMenu = (): void => {
    setMini((m) => {
      try {
        localStorage.setItem('elite-menu-mini', m ? '0' : '1')
      } catch {
        // sem armazenamento: vale só nesta sessão
      }
      return !m
    })
  }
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
    window.api.espacos().then((lista) => {
      // O espaço real da agência aparece sempre primeiro; os outros são exemplos.
      const e = ordenarEspacos(lista)
      setEspacos(e)
      // Uma vez: passa a abrir no espaço real da Elite Agency (antes abria no Espaço Exemplo).
      const elite = e.find((x) => x.nome === 'Elite Agency')
      if (elite && !lerLS('asai-espaco-elite')) {
        try {
          localStorage.setItem('asai-espaco-elite', '1')
          localStorage.setItem('asai-espaco', String(elite.id))
        } catch {
          /* sem localStorage */
        }
      }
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
    if (tela === 'ads' || tela === 'campaigns' || tela === 'templates' || tela === 'winners') recarregar().catch(() => undefined)
    if (tela === 'brand' && espacoId !== null) window.api.validacao.placar(espacoId).then(setPlacar).catch(() => undefined)
  }, [tela, espacoId, recarregar])

  const [novoEsp, setNovoEsp] = useState<string | null>(null)
  const criarEspaco = async (): Promise<void> => {
    if (!novoEsp?.trim()) return setNovoEsp(null)
    try {
      const n = await window.api.criarEspaco(novoEsp)
      setEspacos((l) => ordenarEspacos([...l, n]))
      setNovoEsp(null)
      escolher(n.id)
    } catch (x) {
      setErro(x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))
    }
  }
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
  const [browserAberto, setBrowserAberto] = useState(false)
  useEffect(() => {
    if (tela === 'browser') setBrowserAberto(true)
  }, [tela])
  const [ultima, setUltima] = useState<Record<Area, Tela>>({ conteudo: 'trends', reverse: 'reverse', agencia: 'crm', anuncios: 'campaigns', ias: 'iaComando', automacoes: 'iaAutomacoes', conta: 'links' })
  useEffect(() => setUltima((u) => (u[areaDe(tela)] === tela ? u : { ...u, [areaDe(tela)]: tela })), [tela])
  // Um hook ou uma ideia da área Conteúdo vira tema em Guiões virais (o mesmo caminho das Tendências).
  const usarEmGuiao = (texto: string): void => {
    setTendencia({ id: `cnt-${Date.now()}`, fonte: 'web', titulo: texto.slice(0, 400), meta: 'Conteúdo', geo: 'PT' })
    ir('viral')
  }
  const [crmCaminho, setCrmCaminho] = useState('/')
  const ir = (x: Tela, c = ''): void => {
    if (x !== 'scripts') setAbrirScriptId(null)
    // a ficha aberta a partir das Chamadas não fica presa: sair da CRM volta à página inicial dela
    if (x !== 'crm') setCrmCaminho('/')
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
    ) : tela === 'templates' || tela === 'ads' ? ctaPri : tela === 'review' ? (
      <span className="mut">{t('top.keys')} <span className="kbd">A</span> {t('top.keyA')} <span className="kbd">1–6</span> {t('top.key16')} <span className="kbd">→</span> {t('top.keyNext')}</span>
    ) : null


  const navBtn = (x: Tela, ct?: ReactNode, lime = false): ReactNode => (
    <button type="button" className={`nv ${tela === x && !(x === 'ads' && camp) ? 'on' : ''}`} data-go={x} title={t(NAME_KEY[x])} aria-current={tela === x && !(x === 'ads' && camp) ? 'page' : undefined} onClick={() => ir(x)}>
      {ICO[x]}
      {t(NAME_KEY[x])}
      {ct !== undefined && ct !== 0 && ct !== '' && <span className={`ct ${lime ? 'l' : ''}`}>{ct}</span>}
    </button>
  )

  const areaAtual = AREAS.find((a) => a.id === area)!

  return (
    <div className={`app mac ${cop ? 'chat-on' : ''} ${mini ? 'mini' : ''}`}>
      {/* Menu único (estilo macOS, 07/12): espaço, as áreas com nome; a área aberta mostra as suas páginas. */}
      <nav className="mside" aria-label={t('side.nav')}>
        <div className="mside-brand">
          <img src={golfista} alt="" />
          {!mini && <span>Elite Ecosystem</span>}
        </div>
        {!mini && (
          <div className="mside-ws">
        <button type="button" className="ws" id="wsBtn" aria-expanded={menu} aria-controls="wsMenu" aria-label={t('side.switchSpace')} onClick={() => setMenu((m) => !m)}>
          {espaco && <Logo espaco={espaco} />}
          <span className="nm">{nome}</span>
          <ChevronsUpDown className="chev" />
        </button>
        {menu && (
          <div className="wsmenu" id="wsMenu">
            {espacos.map((e) => (
              <button key={e.id} type="button" className="ws" data-sp={e.id} onClick={() => escolher(e.id)}>
                <Logo espaco={e} />
                <span className="nm">{e.nome}<br /><span className="sub">{e.marcas[0]?.lingua ?? ''}</span></span>
                {e.id === espacoId && <Check className="chev" />}
              </button>
            ))}
            {novoEsp === null ? (
              <button type="button" className="ws" onClick={() => setNovoEsp('')}><span className="lg dash">+</span><span className="nm">{t('side.newSpace')}</span></button>
            ) : (
              <form className="ws ws-novo" onSubmit={(ev) => { ev.preventDefault(); void criarEspaco() }}>
                <span className="lg dash">+</span>
                <input className="inp" autoFocus maxLength={40} placeholder="Nome do espaço" value={novoEsp} onChange={(ev) => setNovoEsp(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Escape') setNovoEsp(null) }} aria-label="Nome do novo espaço" />
              </form>
            )}
          </div>
        )}

          </div>
        )}
        <div className="mside-scroll">
          {AREAS.map((a, i) => (
            <Fragment key={a.id}>
            {AREAS[i - 1]?.bloco !== a.bloco && (
              <div className={`mbloco ${i ? 'sep' : ''}`} role="presentation">
                {!mini && a.bloco !== 'conta' && <span>{t(a.bloco === 'ia' ? 'bloco.ia' : 'bloco.agencia')}</span>}
              </div>
            )}
            <div className={`marea ${area === a.id ? 'aberta' : ''}`}>
              <button type="button" className={`marea-btn ${area === a.id ? 'on' : ''}`} aria-expanded={area === a.id} title={t(a.label)} onClick={() => ir(ultima[a.id])}>
                {a.ico}
                {!mini && <span>{t(a.label)}</span>}
                {a.id === 'anuncios' && nPorValidar > 0 && <i className="rail-dot" />}
              </button>
              {area === a.id && !mini && (
                <div className="marea-itens">
                  {a.id === 'anuncios' ? (
                    <>
                      {navBtn('campaigns', camps.length)}
                      {navBtn('ads', lista.length)}
                      <div className="subnav" aria-label={t('nav.campaigns')}>
                        {camps.map(([n, k], j) => (
                          <button key={n} type="button" className={`nv ${tela === 'ads' && camp === n ? 'on' : ''}`} data-go="ads" data-camp={n} onClick={() => ir('ads', n)}>
                            <span className="dot" style={{ background: COR_CAMP[j % COR_CAMP.length] }} />
                            {nNicho(n)}
                            <span className="ct">{k}</span>
                          </button>
                        ))}
                      </div>
                      {navBtn('review', nPorValidar, true)}
                      {navBtn('performance')}
                      {navBtn('create')}
                      {navBtn('scripts', nScripts)}
                      <div className="sec sub">{t('sec.library')}</div>
                      {navBtn('templates', nTemplates)}
                      {navBtn('winners', bib?.vencedores.length ?? 0)}
                      {navBtn('spy', nSpy, true)}
                      {navBtn('brand')}
                      {navBtn('costs')}
                    </>
                  ) : (
                    a.telas.map((x) => <span key={x}>{navBtn(x)}</span>)
                  )}
                  {a.id === 'conta' && (
                    <div className="lang">{t('side.lang')}
                      <div className="seg" role="group" aria-label={t('side.langLabel')}>
                        <button type="button" className={lang === 'pt' ? 'on' : ''} aria-pressed={lang === 'pt'} onClick={() => setLang('pt')}>PT</button>
                        <button type="button" className={lang === 'en' ? 'on' : ''} aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            </Fragment>
          ))}
        </div>
        <div className="mside-foot">
          <button type="button" className="marea-btn" title={t('rail.callHint')} onClick={() => { window.api.elite.abrirCall().catch((x: unknown) => setErro(x instanceof Error ? x.message : String(x))) }}>
            <Headphones />{!mini && <span>{t('rail.call')}</span>}
          </button>
          <button type="button" className={`marea-btn ${cop ? 'on' : ''}`} data-cp-toggle aria-pressed={cop} title={`${t('cp.open')} (Ctrl K)`} onClick={() => setCop((v) => !v)}>
            <Sparkles />{!mini && <span>{t('cp.short')} <span className="kbd">Ctrl K</span></span>}
          </button>
          <button type="button" className="marea-btn" onClick={alternarMenu} aria-expanded={!mini} title={mini ? 'Abrir menu' : 'Encolher menu'} aria-label={mini ? 'Abrir menu' : 'Encolher menu'}>
            {mini ? <ChevronsRight /> : <ChevronsLeft />}{!mini && <span>Encolher</span>}
          </button>
        </div>
      </nav>

      {/* Barra de topo: área / ecrã e as ações do ecrã. */}
      <header className="cr-top">
        <span className="cr-area">{t(areaAtual.label)} <span className="cr-sep">/</span> <b>{t(NAME_KEY[tela])}</b>{tela === 'ads' && camp && <> <span className="cr-sep">/</span> <b>{nNicho(camp)}</b></>}</span>
        <span className="sp" />
        <span className="acts">{acoes}</span>
      </header>

      {/* O painel de vidro com o ecrã. */}
      <main className="main cr-box">
        <div className={`view ${tela === 'review' || tela === 'create' || tela === 'crm' || tela === 'agents' || tela === 'storyboard' || tela === 'igAuto' || tela === 'browser' || (tela.startsWith('ia') && tela !== 'iaGuia' && tela !== 'iaRotinas' && tela !== 'iaSkills') ? 'flush' : ''}`}>
          {erro && <p className="err pad" role="alert">{erro}</p>}
          {espaco && tela === 'review' && <Review espacoId={espaco.id} espacoNome={nome} selId={selId} onMudou={recarregar} onCriar={() => criar()} onAtual={setAtualReview} />}
          {espaco && tela === 'ads' && <Ads espacoId={espaco.id} espacoNome={nome} criativos={criativos} estados={estados} camp={camp} picked={picked} setPicked={setPicked} msg={lote} onAbrir={abrirAd} onCriar={() => criar()} onCamp={(n) => ir('ads', n)} onTodos={() => ir('ads')} onVoltar={() => ir('campaigns')} />}
          {espaco && tela === 'campaigns' && <Ads espacoId={espaco.id} espacoNome={nome} criativos={criativos} estados={estados} camp="" campanhas picked={picked} setPicked={setPicked} msg={lote} onAbrir={abrirAd} onCriar={() => criar()} onCamp={(n) => ir('ads', n)} onTodos={() => ir('ads')} onVoltar={() => ir('campaigns')} />}
          {espaco && tela === 'performance' && <Desempenho key={espaco.id} espacoId={espaco.id} onLigacoes={() => ir('links')} />}
          {espaco && tela === 'create' && <Create key={`${abrirId ?? 'n'}-${preset?.id ?? 'p'}-${espaco.id}`} espacoId={espaco.id} espacoNome={nome} nicho={camp || undefined} abrirId={abrirId} preset={preset} onMudou={recarregar} onReview={(id) => { setSelId(id); setTela('review') }} />}
          {espaco && tela === 'scripts' && <div className="pad"><Scripts espacoId={espaco.id} abrirId={abrirScriptId} onGerarIA={() => ir('viral')} /></div>}
          {tela === 'trends' && <Tendencias espacoId={espaco?.id ?? null} onFazerGuiao={(x) => { setTendencia(x); ir('viral') }} onIrValidar={() => { void recarregar(); ir('review') }} onLigacoes={() => ir('links')} />}
          {espaco && tela === 'viral' && <Viral espacoId={espaco.id} tendencia={tendencia} onLimparTendencia={() => setTendencia(null)} onFeito={(id) => { setAbrirScriptId(id); void recarregar(); ir('scripts') }} onLigacoes={() => ir('links')} />}
          {tela === 'hooks' && <Hooks onUsarEmGuiao={usarEmGuiao} onLigacoes={() => ir('links')} />}
          {tela === 'strategies' && <Estrategias onUsarEmGuiao={usarEmGuiao} onLigacoes={() => ir('links')} />}
          {tela === 'carousels' && <Carrosseis onLigacoes={() => ir('links')} />}
          {tela === 'publish' && <Publicar onLigacoes={() => ir('links')} />}
          {tela === 'igAuto' && <AutomacoesIg />}
          {tela === 'vault' && <Cofre />}
          {tela === 'download' && <Descarregar />}
          {/* O Browser fica montado depois da 1.ª visita: os separadores e os logins não se perdem ao mudar de ecrã. */}
          {browserAberto && <div className="br-host" hidden={tela !== 'browser'}><Browser /></div>}
          {tela === 'research' && <Pesquisa onMandarHooks={(x) => { setTendencia({ id: `pq-${Date.now()}`, fonte: 'web', titulo: x.slice(0, 400), meta: 'Pesquisa', geo: 'PT' }); ir('viral') }} />}
          {tela === 'reverse' && <EngenhariaReversa onBiblioteca={() => ir('reverseLib')} onStoryboard={(id) => { setSbAnalise(id); ir('storyboard') }} />}
          {tela === 'storyboard' && <Storyboard analiseInicial={sbAnalise} onConsumido={sbConsumido} onRelatorio={() => ir('reverse')} onGuiao={(tema, contexto) => { setTendencia({ id: `sb-${Date.now()}`, fonte: 'web', titulo: tema, meta: contexto, geo: 'PT' }); ir('viral') }} />}
          {tela === 'reverseLib' && <BibliotecaReverse onIrAnalisar={() => ir('reverse')} />}
          {tela === 'study' && <Estudo />}
          {tela === 'week' && <Semana onLigacoes={() => ir('links')} />}
          {tela === 'crm' && <Crm key={crmCaminho} caminho={crmCaminho} />}
          {tela === 'calls' && <Chamadas onAbrirCrm={(c) => { setCrmCaminho(c); ir('crm') }} />}
          {tela === 'meetings' && <Reunioes onIrChamadas={() => ir('calls')} />}
          {tela === 'clientContent' && <Crm caminho="/conteudos" descricao="Conteúdos dos clientes (vêm da CRM)." />}
          {tela === 'emails' && <VerificarEmails />}
          {tela === 'agents' && <AgentFloor />}
          {tela === 'iaComando' && <ComAgentFloor><IAComando modoInicial="diretor" /></ComAgentFloor>}
          {tela === 'iaTres' && <ComAgentFloor><IAComando modoInicial="comparar" /></ComAgentFloor>}
          {tela === 'iaGuia' && <ComAgentFloor><IAGuia /></ComAgentFloor>}
          {tela === 'iaFluxo' && <WhatsappFluxo />}
          {tela === 'inbox' && <InboxAgencia />}
          {/* 16/12: WhatsApp Pro saiu do menu a pedido do Gui; o código fica para se poder repor. */}
          {tela === 'iaWhatsapp' && <FerramentaIA ferramenta="whatsapp" />}
          {tela === 'iaAutomacoes' && <FerramentaIA ferramenta="automacoes" />}
          {tela === 'iaCerebro' && <IACerebro />}
          {tela === 'iaRotinas' && <ComAgentFloor><IARotinas /></ComAgentFloor>}
          {tela === 'iaSkills' && <IASkills />}
          {tela === 'iaPredio' && <AgentFloor />}
          {espaco && tela === 'templates' && <Templates espacoId={espaco.id} onAbrirMeu={abrirMeu} espacoNome={nome} criativos={criativos} estados={estados} onCriar={() => criar()} onAbrir={(c) => criar(c.id)} />}
          {espaco && tela === 'winners' && <Winners criativos={criativos} />}
          {espaco && tela === 'brand' && <Brand espacoId={espaco.id} espacoNome={nome} marcas={espaco.marcas} logo={LOGOS[nome] ?? null} placar={placar} />}
          {tela === 'costs' && <Custos />}
          {espaco && tela === 'spy' && <Spy key={espaco.id} espacoId={espaco.id} espacos={espacos.map((e) => ({ id: e.id, nome: e.nome }))} onMudou={lerNSpy} />}
          {espaco && tela === 'links' && <Ligacoes espacoId={espaco.id} />}
          {tela === 'settings' && <div className="pad"><Settings /></div>}
        </div>
      </main>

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
