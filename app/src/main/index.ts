import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, powerMonitor, nativeImage, net, Notification, protocol, safeStorage, session, shell, Tray, webContents } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { CamposCriativo, CriativoEntrada, EntradaMeuTemplate, EstadoCriativo, FicheiroUpload, EventoOperario, FiltroFila, NomeMotor, PedidoGanchos, ResultadoMotor, ScriptEntrada } from '../shared/tipos'
import { SqliteRepo } from './db/sqlite'
import { estadoMotores } from './motor/estado'
import { correr } from './motor/motor'
import { carregarPapel, PROMPT_SONDA } from './motor/papeis'
import { resolverReal } from './motor/resolver'
import { spawnerReal } from './motor/spawner'
import { Operario } from './operario/operario'
import { carregarFiltro, slugMarca, type Filtro } from './filtro'
import { fotosDataUri, htmlDe, listarFotos, renderizarPng } from './criativos/exportar'
import { criarHandlerExportar } from './criativos/exportar-handler'
import { criarHandlerLote } from './criativos/exportar-lote'
import { lerBiblioteca, lerImagem, lerLogo, lerRefs, pastaVencedorExiste, raizAds } from './biblioteca'
import { ehDimensao } from '../shared/validacao'
import { verificarCriativo } from './criativos/verificar'
import { ehVideo, extrairFrames, guardarImagem } from './criativos/upload'
import { frasesDono } from '../shared/criativos/editor'
import { NucleoCopiloto } from './copiloto/nucleo'
import { executorReal, ServicoCopiloto } from './copiloto/servico'
import { ehModo, type ContextoCopiloto } from '../shared/copiloto'
import { ServicoMeta } from './meta/servico'
import { ClienteGraph, fetcherReal } from './meta/graph'
import { executarLogin } from './meta/login'
import { abrirJanelaSilenciosa } from './meta/login-janela'
import { criarAbrirLoopback } from './meta/login-loopback'
import type { ResultadoLogin } from '../shared/meta'
import { fetcherFixture } from './meta/fixtures'
import { ServicoSpy } from './spy/servico'
import { fichaParaTexto, frasesDaFicha } from '../shared/ficha'
import { criarHandlerGanchos, gerarViaFila, N_MAX, TIPO_TAREFA_GANCHOS } from './ganchos'
import { registarElite } from './elite/servico'
import { ORIGENS_IA, PARTICOES_IA, registarIA, webviewIAPermitido } from './elite/ia'
import { criarCerebro, registarCerebro } from './cerebro/servico'
import { criarPonteWhatsapp } from './cerebro/whatsapp'
import { correrReal } from './cerebro/motor'
import { criarWhatsapp, registarWhatsapp } from './whatsapp/servico'
import { fabricaClienteReal } from './whatsapp/cliente'
import { crmWhatsappPostgres } from './whatsapp/crm'
import { criarAgenda } from './whatsapp/agenda'
import { criarEscritorIA } from './whatsapp/ia'
import { criarProcuraMaps } from './whatsapp/mapa'
import { lerListas } from './whatsapp/fontes'
import { criarConhecimento } from './whatsapp/resposta'
import { criarTranscritor } from './whatsapp/transcrever'
import { importarDoAgentFloor } from './whatsapp/estado'
import { registarSkills } from './elite/skills'
import { dataUriDe, registarConteudo } from './conteudo/servico'
import { registarPesquisa } from './pesquisa/servico'
import { endurecerPaginaBrowser, PARTICAO_BROWSER, prepararSessaoBrowser, registarBrowser } from './browser/servico'
import { urlPermitida } from '../shared/browser'
import { registarReverse, RepoReverse } from './reverse/servico'
import { registarStoryboard } from './storyboard/servico'
import { registarEstudo } from './estudo/servico'
import { registarEmails } from './emails/servico'
import { registarPublicar, validarVideo } from './publicar/servico'
import { registarThumbnails } from './publicar/thumbnail'
import { registarNotion } from './notion/servico'
import { registarChamadas } from './chamadas/servico'
import { registarReunioes } from './reunioes/servico'
import { registarGravador } from './gravador/servico'
import { abrirBarraReal, atalhosReais, fontesReais, ligarCapturaEcra, pastaGravacoes, remontarFfmpeg } from './gravador/janela'
import { validarContacto } from './chamadas/servico'
import { registarAutomacoes } from './automacoes/servico'
import { criarCofre, registarCofre } from './cofre/servico'
import { discoCofre } from './cofre/disco'
import { comContaGoogle } from './cofre/google'
import { crmPostgres } from './chamadas/crm'
import { FFMPEG, registarDescarregar } from './descarregar/servico'

const dev = !app.isPackaged

// Pre-visualizacao do video ligado: o renderer pede adscale-video://script/<id> e o main serve o ficheiro desse script (nunca um caminho arbitrario).
protocol.registerSchemesAsPrivileged([
  { scheme: 'adscale-video', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  { scheme: 'adscale-rec', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  // Vídeos da Biblioteca da engenharia reversa: elite-rev://video/<id> (só o video.mp4 dessa análise).
  { scheme: 'elite-rev', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  // Pré-visualização do vídeo a publicar: elite-pub://video/<token> (só ficheiros validados pelo serviço Publicar).
  { scheme: 'elite-pub', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  // Frames do Storyboard: elite-sb://f/<quadro>/<ficheiro.jpg> (só ficheiros da pasta desse quadro).
  { scheme: 'elite-sb', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  // Gravações das Reuniões: elite-reuniao://video/<id da reunião> (servidas do Drive por partes, token só no main).
  { scheme: 'elite-reuniao', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  // Chamadas gravadas na app: elite-grav://video/<id da chamada> (só o video.webm da pasta dessa chamada).
  { scheme: 'elite-grav', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
])
let janela: BrowserWindow | null = null

// Arranque com o Windows: abre escondida (--oculta), só com o ícone junto ao relógio, para a fila de
// agendamentos do Publicar sair à hora certa. Uma só instância: abrir o atalho traz a janela para a frente.
const OCULTA = process.argv.includes('--oculta')
let tray: Tray | null = null
let aSair = false
if (!app.requestSingleInstanceLock()) app.quit()
const argsArranque = (): string[] => (app.isPackaged ? ['--oculta'] : [app.getAppPath(), '--oculta'])
// Nome próprio na chave Run do Windows: sem ele, as apps Electron não empacotadas (esta e o Agent Floor)
// gravavam todas em "electron.app.Electron" e apagavam o arranque umas das outras.
const NOME_ARRANQUE = 'Elite Ecosystem'
const arranqueLigado = (): boolean =>
  app.getLoginItemSettings({ path: process.execPath, args: argsArranque() }).launchItems?.some((i) => i.name === NOME_ARRANQUE && i.enabled) ?? false
function definirArranque(ligado: boolean): void {
  app.setLoginItemSettings({ openAtLogin: ligado, name: NOME_ARRANQUE, path: process.execPath, args: argsArranque() })
  if (ligado) criarTray()
  else if (tray && !janela) app.quit()
}

function cerebroDir(): string {
  const cfg = process.env.CEREBRO_DIR
  if (cfg && existsSync(cfg)) return cfg
  return resolve(app.getAppPath(), '..', 'cerebro')
}

function imgsDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'criativos', 'imgs') : resolve(app.getAppPath(), '..', 'imgs')
}

const ESTADOS_CRIATIVO: EstadoCriativo[] = ['draft', 'ready', 'live', 'paused']
const seguro = (t: string): string => t.replace(/[^A-Za-z0-9_-]/g, '_')

const PARTICAO_SPY = 'persist:spy'

/** O <webview> da Biblioteca de Anuncios e conteudo NAO CONFIAVEL: sem node, sem preload, sandbox, particao propria, zero permissoes. */
function endurecerSpy(win: BrowserWindow): void {
  const ses = session.fromPartition(PARTICAO_SPY)
  ses.setUserAgent(ses.getUserAgent().replace(/\s?Electron\/\S+/, '').replace(/\s?adscaleai\/\S+/i, ''))
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload
    prefs.nodeIntegration = false
    prefs.contextIsolation = true
    prefs.sandbox = true
    prefs.webSecurity = true
    // Spy: só https na partição dele. Área IA: WhatsApp Pro e Automações, cada um só na sua origem loopback.
    if (webviewIAPermitido(params.partition, params.src)) return
    // Browser: sessão própria, só http(s) ou a página em branco do separador novo.
    if (params.partition === PARTICAO_BROWSER) {
      if (!(urlPermitida(params.src) || params.src === 'about:blank')) e.preventDefault()
      return
    }
    if (params.partition !== PARTICAO_SPY || !/^https:\/\//i.test(params.src ?? '')) e.preventDefault()
  })
  win.webContents.on('did-attach-webview', (_e, wc) => {
    // No attach o URL ainda pode estar vazio: a sessão (partição) diz qual é a ferramenta.
    const fIA = (Object.keys(PARTICOES_IA) as Array<keyof typeof PARTICOES_IA>).find((f) => wc.session === session.fromPartition(PARTICOES_IA[f]))
    const origemIA = fIA ? ORIGENS_IA[fIA] : undefined
    if (origemIA) {
      // WhatsApp Pro / n8n: ficam na origem deles; links para fora abrem no browser, nunca dentro da app.
      wc.setWindowOpenHandler(({ url }) => {
        if (url.startsWith(`${origemIA}/`)) void wc.loadURL(url)
        else if (/^https:\/\//i.test(url)) void shell.openExternal(url)
        return { action: 'deny' }
      })
      wc.on('will-navigate', (ev, url) => {
        if (!url.startsWith(`${origemIA}/`)) ev.preventDefault()
      })
      return
    }
    if (wc.session === session.fromPartition(PARTICAO_BROWSER)) {
      endurecerPaginaBrowser(wc, (ev) => win.webContents.send('browser:evento', ev))
      return
    }
    // zoom 70%: a Biblioteca ve uma janela mais larga (layout de computador, cabecalho curto) e o anuncio inteiro cabe na vista para a captura
    wc.on('dom-ready', () => wc.setZoomFactor(0.7))
    // janelas novas abrem na MESMA vista (nunca uma janela solta); so http(s)
    wc.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) void wc.loadURL(url)
      return { action: 'deny' }
    })
    wc.on('will-navigate', (ev, url) => {
      if (!/^https?:\/\//i.test(url)) ev.preventDefault()
    })
  })
}

/** Copiloto de chamadas do Agent Floor: só links agentfloor://call, com lead opcional (uuid). */
function abrirCall(url = 'agentfloor://call'): Promise<void> {
  const u = new URL(url)
  const lead = u.searchParams.get('lead')
  const seguro = `agentfloor://call${lead && /^[0-9a-f-]{36}$/i.test(lead) ? `?lead=${lead}` : ''}`
  return shell.openExternal(seguro)
}
ipcMain.handle('elite:abrirCall', () => abrirCall())
// Botão "Agent Floor" do menu: traz a janela verdadeira do Agent Floor para a frente (abre-o se estiver fechado).
ipcMain.handle('elite:abrirAgentFloor', () => shell.openExternal('agentfloor://abrir'))

function criarJanela(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: '#EFEAE3',
    title: 'Elite Ecosystem',
    // Logo da agência (golfista) na barra de tarefas e na janela.
    icon: join(__dirname, '../../build/icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      // so para o ecra Spy: o <webview> da Biblioteca de Anuncios. Cada webview e forcado a sandbox + particao propria em endurecerSpy().
      webviewTag: true,
    },
  })
  endurecerSpy(win)
  win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://') && !(dev && url.startsWith('http://localhost'))) e.preventDefault()
  })
  // "Iniciar call" da CRM (dentro do iframe) é um link agentfloor://call?lead=...: o iframe não o abre
  // sozinho, por isso entregamo-lo ao Windows, que abre o copiloto de chamadas do Agent Floor.
  win.webContents.on('will-frame-navigate', (e) => {
    if (/^agentfloor:\/\/call(?:[/?]|$)/i.test(e.url)) {
      e.preventDefault()
      void abrirCall(e.url)
    }
  })
  // CSP das páginas da própria app (file://, só em produção): a CRM e o Agent Floor dentro dos iframes têm a CSP deles.
  // frame-src: CRM e Agent Floor (só neste PC); img-src https: para as miniaturas das Tendências.
  // CRM no iframe: a página de topo é file://, por isso os cookies "SameSite=Lax" da CRM contam como de outro
  // site e o login não ficava (voltava sempre ao ecrã de entrada). Só aqui, para localhost:4311, passam a
  // SameSite=None; Secure (o Chromium trata localhost como seguro). Na Vercel a CRM continua igual.
  win.webContents.session.webRequest.onHeadersReceived((d, cb) => {
    if (!dev && d.url.startsWith('file://')) {
      cb({
        responseHeaders: {
          ...d.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: https: adscale-rec: elite-sb:; media-src 'self' adscale-video: elite-rev: elite-pub: elite-reuniao: elite-grav:; frame-src 'self' about: http://localhost:4311 http://127.0.0.1:4317",
          ],
        },
      })
      return
    }
    if (d.url.startsWith('http://localhost:4311/') && d.responseHeaders) {
      const h = { ...d.responseHeaders }
      for (const k of Object.keys(h)) {
        if (k.toLowerCase() !== 'set-cookie') continue
        h[k] = h[k]!.map((c) => `${c.replace(/;\s*SameSite=[^;]*/gi, '').replace(/;\s*Secure(?=;|$)/gi, '')}; SameSite=None; Secure`)
      }
      cb({ responseHeaders: h })
      return
    }
    cb({ responseHeaders: d.responseHeaders })
  })
  const url = process.env.ELECTRON_RENDERER_URL
  if (dev && url) void win.loadURL(url)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
  return win
}

void app.whenReady().then(() => {
  const cofre = criarCofre({ disco: discoCofre(join(app.getPath('userData'), 'cofre')), clipboard: { escrever: (t) => clipboard.writeText(t), ler: () => clipboard.readText(), limpar: () => clipboard.clear() } })
  // login Google já na conta marcada no cofre para essa pessoa (0 = Eu)
  const abrirGoogle = (u: string, cli = 0): Promise<void> => shell.openExternal(comContaGoogle(u, cofre.emailGoogle(cli)))
  const dados = app.getPath('userData')
  mkdirSync(dados, { recursive: true })
  const repo = new SqliteRepo(join(dados, 'adscaleai.db'))
  repo.migrar()
  repo.semear()

  const cerebro = cerebroDir()
  const deps = { spawner: spawnerReal, resolver: resolverReal, cerebro, registar: (r: Parameters<typeof repo.registarMotor>[0]) => void repo.registarMotor(r) }

  const emitir = (e: EventoOperario): void => {
    janela?.webContents.send('operario:evento', e)
  }
  const operario = new Operario(
    repo,
    {
      testar_motor: async (payload): Promise<ResultadoMotor> => {
        const motor = (payload as { motor: NomeMotor }).motor
        const papel = carregarPapel(cerebro, 'sonda')
        return correr({ motor, papel: 'sonda', prompt: PROMPT_SONDA, esquema: papel.esquema, systemPrompt: papel.systemPrompt }, deps)
      },
    },
    emitir,
  )

  protocol.handle('adscale-video', (req) => {
    const id = Number(new URL(req.url).pathname.replace(/^\//, ''))
    const caminho = Number.isInteger(id) ? repo.obterScript(id)?.videoPath : null
    if (!caminho || !existsSync(caminho)) return new Response('not found', { status: 404 })
    return net.fetch(pathToFileURL(caminho).toString(), { headers: req.headers })
  })
  ipcMain.handle('scripts:list', (_e, espacoId: unknown) => (typeof espacoId === 'number' ? repo.listarScripts(espacoId) : []))
  ipcMain.handle('scripts:get', (_e, id: unknown) => (typeof id === 'number' ? repo.obterScript(id) : null))
  ipcMain.handle('scripts:save', (_e, s: ScriptEntrada) => {
    if (!s || typeof s.espacoId !== 'number' || typeof s.titulo !== 'string' || !s.titulo.trim()) throw new Error('invalid script')
    // a normalizacao fina de ganchos/corpos/ctas/variantes vive no repo (guardarScript)
    const limpo: ScriptEntrada = { ...s, ...(typeof s.id === 'number' ? { id: s.id } : { id: undefined }), titulo: s.titulo.trim(), formato: String(s.formato ?? 'video-split') }
    return repo.guardarScript(limpo)
  })
  ipcMain.handle('scripts:linkVideo', async (_e, id: unknown) => {
    if (typeof id !== 'number') return null
    const r = await dialog.showOpenDialog(janela ?? undefined!, {
      title: 'Link video',
      properties: ['openFile'],
      filters: [{ name: 'Video', extensions: ['mp4', 'mov'] }],
    })
    const f = r.filePaths[0]
    return r.canceled || !f ? null : repo.ligarVideo(id, f)
  })
  ipcMain.handle('scripts:linkVariantVideo', async (_e, id: unknown, codigo: unknown) => {
    if (typeof id !== 'number' || typeof codigo !== 'string') return null
    const r = await dialog.showOpenDialog(janela ?? undefined!, {
      title: `Link video for ${codigo}`,
      properties: ['openFile'],
      filters: [{ name: 'Video', extensions: ['mp4', 'mov'] }],
    })
    const f = r.filePaths[0]
    return r.canceled || !f ? null : repo.ligarVideoVariante(id, codigo, f)
  })
  ipcMain.handle('scripts:unlinkVariantVideo', (_e, id: unknown, codigo: unknown) =>
    typeof id === 'number' && typeof codigo === 'string' ? repo.ligarVideoVariante(id, codigo, null) : null,
  )
  ipcMain.handle('scripts:unlinkVideo', (_e, id: unknown) => (typeof id === 'number' ? repo.ligarVideo(id, null) : null))
  ipcMain.handle('espacos', () => repo.listarEspacos().map((e) => ({ ...e, marcas: repo.listarMarcas(e.id) })))
  ipcMain.handle('espacos:criar', (_e, nome: unknown) => {
    const e = repo.criarEspaco(typeof nome === 'string' ? nome : '')
    return { ...e, marcas: repo.listarMarcas(e.id) }
  })
  ipcMain.handle('provas', (_e, marcaId: unknown) => (typeof marcaId === 'number' ? repo.listarProvas(marcaId) : []))
  ipcMain.handle('motores:estado', () => estadoMotores(resolverReal, spawnerReal, cerebro))
  ipcMain.handle('motores:registo', () => repo.ultimosRegistos(20))
  ipcMain.handle('motores:testar', async (_e, motor: unknown): Promise<ResultadoMotor> => {
    if (motor !== 'claude' && motor !== 'codex') throw new Error('unknown engine')
    const t = await operario.submeter('testar_motor', { motor })
    if (!t.resultado) throw new Error(t.erro ?? 'task produced no result')
    return JSON.parse(t.resultado) as ResultadoMotor
  })

  // ---- criativos ----
  let filtroCache: Filtro | null = null
  const filtro = (): Filtro => (filtroCache ??= carregarFiltro(cerebro))
  const marcaDe = (espacoId: number): string | undefined => {
    const nome = repo.listarEspacos().find((e) => e.id === espacoId)?.nome
    const slug = nome ? slugMarca(nome) : undefined
    return slug && filtro().temMarca(slug) ? slug : undefined
  }
  const valido = (c: CriativoEntrada): boolean =>
    !!c && typeof c.espacoId === 'number' && typeof c.codigo === 'string' && !!c.codigo.trim() && typeof c.nicho === 'string' && typeof c.modelo === 'string' &&
    (c.formato === 'feed' || c.formato === 'story') && ESTADOS_CRIATIVO.includes(c.estado) && typeof c.campos === 'object' && c.campos !== null
  ipcMain.handle('criativos:list', (_e, espacoId: unknown) => (typeof espacoId === 'number' ? repo.listarCriativos(espacoId) : []))
  ipcMain.handle('criativos:get', (_e, id: unknown) => (typeof id === 'number' ? repo.obterCriativo(id) : null))
  ipcMain.handle('criativos:save', (_e, c: CriativoEntrada) => {
    if (!valido(c)) throw new Error('invalid creative')
    const r = repo.guardarCriativo({ ...c, id: typeof c.id === 'number' ? c.id : undefined, codigo: c.codigo.trim(), notas: String(c.notas ?? '') })
    repo.guardarVersao(r.id)
    return r
  })
  ipcMain.handle('criativos:versoes', (_e, id: unknown) => (typeof id === 'number' ? repo.listarVersoes(id) : []))
  ipcMain.handle('criativos:meusTemplates', (_e, espacoId: unknown) => (typeof espacoId === 'number' ? repo.listarMeusTemplates(espacoId) : []))
  ipcMain.handle('criativos:guardarMeuTemplate', (_e, t: EntradaMeuTemplate) => {
    if (!t || typeof t.espacoId !== 'number' || typeof t.nome !== 'string' || !t.nome.trim() || typeof t.modelo !== 'string' || (t.formato !== 'feed' && t.formato !== 'story') || typeof t.campos !== 'object' || t.campos === null) throw new Error('invalid template')
    return repo.guardarMeuTemplate({ ...t, nome: t.nome.trim().slice(0, 80) })
  })
  ipcMain.handle('criativos:frases', (_e, espacoId: unknown) => {
    let dono: string[] = []
    try {
      dono = frasesDono(readFileSync(join(cerebro, 'conhecimento', 'copy-dono.md'), 'utf8'))
    } catch {
      dono = []
    }
    const ficha = typeof espacoId === 'number' && Number.isInteger(espacoId) && espacoId > 0 ? frasesDaFicha(repo.lerFicha(espacoId)) : []
    return [...new Set([...dono, ...ficha])]
  })
  ipcMain.handle('criativos:upload', async (_e, espacoNome: unknown, ficheiros: unknown) => {
    if (typeof espacoNome !== 'string' || !Array.isArray(ficheiros)) throw new Error('invalid upload')
    const guardadas: string[] = []
    let precisaFrame = false
    for (const f of (ficheiros as FicheiroUpload[]).slice(0, 12)) {
      if (!f || typeof f.nome !== 'string' || !(f.dados instanceof Uint8Array) || f.dados.byteLength > 400 * 1024 * 1024) continue
      if (ehVideo(f.nome)) {
        const r = await extrairFrames(imgsDir(), espacoNome, f.nome, f.dados)
        guardadas.push(...r.guardadas)
        if (r.precisaFrame) precisaFrame = true
      } else guardadas.push(guardarImagem(imgsDir(), espacoNome, f.nome, f.dados))
    }
    return { guardadas, ...(precisaFrame ? { precisaFrame } : {}) }
  })
  ipcMain.handle('criativos:duplicate', (_e, id: unknown) => (typeof id === 'number' ? repo.duplicarCriativo(id) : null))
  ipcMain.handle('criativos:estado', (_e, id: unknown, estado: unknown) => {
    if (typeof id !== 'number' || !ESTADOS_CRIATIVO.includes(estado as EstadoCriativo)) return null
    // So se chega a ready pela validacao (VALIDACAO.md §6); live/paused/draft sao livres.
    if (estado === 'ready' && repo.estadoValidacao(id) !== 'aprovado') throw new Error('only an approved (validated) creative can be marked ready')
    return repo.definirEstadoCriativo(id, estado as EstadoCriativo)
  })
  ipcMain.handle('criativos:filtrar', (_e, espacoId: unknown, modelo: unknown, campos: unknown) => {
    if (typeof espacoId !== 'number' || typeof modelo !== 'string' || typeof campos !== 'object' || campos === null) throw new Error('invalid request')
    return verificarCriativo(filtro(), modelo, campos as CamposCriativo, marcaDe(espacoId))
  })
  ipcMain.handle('criativos:fotos', (_e, nomes: unknown, largura: unknown) =>
    Array.isArray(nomes) && typeof largura === 'number' ? fotosDataUri(imgsDir(), nomes.filter((n): n is string => typeof n === 'string').slice(0, 40), Math.min(Math.max(largura, 100), 1200)) : {},
  )
  ipcMain.handle('criativos:listarFotos', () => listarFotos(imgsDir()))
  ipcMain.handle(
    'criativos:exportar',
    criarHandlerExportar({
      repo,
      filtrar: (c) => verificarCriativo(filtro(), c.modelo, c.campos, marcaDe(c.espacoId)),
      render: (c) => renderizarPng(htmlDe(c, imgsDir()), c.formato),
      dados,
      seguro,
    }),
  )
  ipcMain.handle('criativos:exportarLote', async (_e, ids: unknown) => {
    const r = await criarHandlerLote({
      repo,
      filtrar: (c) => verificarCriativo(filtro(), c.modelo, c.campos, marcaDe(c.espacoId)),
      render: (c) => renderizarPng(htmlDe(c, imgsDir()), c.formato),
      dados,
      seguro,
    })(ids)
    if (r.pasta) void shell.openPath(r.pasta)
    return r
  })
  const raiz = raizAds(app.getAppPath())
  ipcMain.handle('biblioteca:dados', () => lerBiblioteca(raiz, cerebro))
  ipcMain.handle('biblioteca:refs', (_e, l: unknown) => lerRefs(raiz, typeof l === 'number' ? l : 160))
  ipcMain.handle('biblioteca:imagem', (_e, nn: unknown, l: unknown) => (typeof nn === 'string' ? lerImagem(raiz, nn, typeof l === 'number' ? l : 1200) : null))
  ipcMain.handle('biblioteca:veredictos', () => repo.lerVeredictos())
  ipcMain.handle('biblioteca:veredicto', (_e, pasta: unknown, veredicto: unknown, nota: unknown) => {
    if (typeof pasta !== 'string' || !pastaVencedorExiste(raiz, pasta)) throw new Error('pasta invalida')
    return repo.guardarVeredicto(pasta, veredicto, nota)
  })
  ipcMain.handle('biblioteca:logo', (_e, nome: unknown) => (typeof nome === 'string' ? lerLogo(raiz, nome) : null))
  ipcMain.handle('criativos:pasta', async (_e, id: unknown) => {
    const c = typeof id === 'number' ? repo.obterCriativo(id) : null
    const pasta = join(dados, 'criativos', c ? seguro(c.nicho) : '')
    mkdirSync(pasta, { recursive: true })
    return (await shell.openPath(pasta)) === ''
  })

  // ---- validacao do dono ----
  ipcMain.handle('validacao:validar', (_e, criativoId: unknown, dimensao: unknown, veredicto: unknown, motivo: unknown, texto: unknown) => {
    if (typeof criativoId !== 'number' || !ehDimensao(dimensao) || (veredicto !== 'ok' && veredicto !== 'nao')) throw new Error('invalid request')
    const r = repo.registarVeredicto({ criativoId, dimensao, veredicto, motivo: typeof motivo === 'string' ? motivo : null, texto: typeof texto === 'string' ? texto : null, origem: 'app' })
    return { ...r, criativo: repo.obterCriativo(criativoId) }
  })
  ipcMain.handle('validacao:historico', (_e, criativoId: unknown) => (typeof criativoId === 'number' ? repo.historicoValidacao(criativoId) : []))
  ipcMain.handle('validacao:fila', (_e, f: unknown) => {
    const x = f as Partial<FiltroFila> | null
    if (!x || typeof x.espacoId !== 'number') return []
    const s = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined)
    return repo.filaValidacao({ espacoId: x.espacoId, nicho: s(x.nicho), modelo: s(x.modelo), autor: s(x.autor) as FiltroFila['autor'] })
  })
  ipcMain.handle('validacao:placar', (_e, espacoId: unknown) => (typeof espacoId === 'number' ? repo.placarValidacao(espacoId) : []))
  ipcMain.handle('validacao:estados', (_e, espacoId: unknown) => (typeof espacoId === 'number' ? repo.estadosValidacao(espacoId) : {}))

  // ---- Copiloto + custos (C3) ----
  const scriptMcp = app.isPackaged ? join(process.resourcesPath, 'copiloto', 'mcp-servidor.cjs') : resolve(app.getAppPath(), 'src', 'main', 'copiloto', 'mcp-servidor.cjs')
  const lerOpc = (...p: string[]): string => {
    try {
      return readFileSync(join(...p), 'utf8')
    } catch {
      return ''
    }
  }
  // ---- Spy (Fase E): recomendacoes por espaco; a pasta pode ser desviada por ADSCALE_REC_DIR (capturas de teste) ----
  const pastaRec = process.env.ADSCALE_REC_DIR && !app.isPackaged ? process.env.ADSCALE_REC_DIR : join(raiz, 'referencias', 'recomendacoes')
  const spy = new ServicoSpy({ repo, pasta: pastaRec, pastaTelegram: join(raiz, 'referencias', 'telegram') })
  spy.semear()
  protocol.handle('adscale-rec', (req) => {
    const id = decodeURIComponent(new URL(req.url).hostname)
    const caminho = spy.caminhoImagem(id)
    return caminho ? net.fetch(pathToFileURL(caminho).toString()) : new Response('not found', { status: 404 })
  })
  const capturas = new Map<string, Buffer>()
  let ctxCopiloto: ContextoCopiloto | null = null
  const nucleo = new NucleoCopiloto({
    repo,
    modo: () => servico.modo(),
    contexto: () => ctxCopiloto,
    lerRegras: () => `# copy-dono.md
${lerOpc(cerebro, 'conhecimento', 'copy-dono.md') || '(not found)'}

# VALIDACAO.md
${lerOpc(raiz, 'VALIDACAO.md') || '(not found)'}`,
    listarFotos: () => listarFotos(imgsDir()),
    exportarLote: (ids) => criarHandlerLote({ repo, filtrar: (c) => verificarCriativo(filtro(), c.modelo, c.campos, marcaDe(c.espacoId)), render: (c) => renderizarPng(htmlDe(c, imgsDir()), c.formato), dados, seguro })(ids),
    spy: { listar: (e) => spy.listar(e), mudarEstado: (e, id, st) => spy.mudarEstado(e, id, st) },
    gravarRecomendacao: (r) => {
      const pasta = join(raiz, 'referencias', 'recomendacoes')
      mkdirSync(pasta, { recursive: true })
      const f = join(pasta, `rec-${Date.now()}.json`)
      writeFileSync(f, JSON.stringify(r, null, 2))
      return f
    },
    avisos: (c) => {
      const f = verificarCriativo(filtro(), c.modelo, c.campos, marcaDe(c.espacoId))
      return Object.values(f.campos).flatMap((x) => [...x.bloqueios, ...x.avisos].map((i) => `${x.rotulo}: ${i.porque}`))
    },
    emitir: (e) => janela?.webContents.send('copiloto:evento', e),
  })
  const servico = new ServicoCopiloto({
    repo,
    nucleo,
    resolver: resolverReal,
    executor: executorReal,
    pasta: join(dados, 'copiloto'),
    scriptMcp,
    node: process.execPath,
    emitir: (e) => janela?.webContents.send('copiloto:evento', e),
    definirContexto: (c) => {
      ctxCopiloto = c
    },
    fichaTexto: (espacoId) => fichaParaTexto(repo.lerFicha(espacoId)),
  })
  ipcMain.handle('copiloto:modo', () => servico.modo())
  ipcMain.handle('copiloto:definirModo', (_e, m: unknown) => {
    if (!ehModo(m)) throw new Error('invalid mode')
    return servico.definirModo(m)
  })
  ipcMain.handle('copiloto:mensagens', (_e, espacoId: unknown) => (typeof espacoId === 'number' ? repo.listarMensagensCopiloto(espacoId) : []))
  ipcMain.handle('copiloto:enviar', (_e, texto: unknown, cx: unknown, aprovarLimite: unknown) => {
    const c = cx as Partial<ContextoCopiloto> | null
    if (typeof texto !== 'string' || !texto.trim() || !c || typeof c.espacoId !== 'number') throw new Error('invalid request')
    const ctx: ContextoCopiloto = { espacoId: c.espacoId, espaco: String(c.espaco ?? ''), tela: String(c.tela ?? ''), criativoId: typeof c.criativoId === 'number' ? c.criativoId : null, criativoCodigo: typeof c.criativoCodigo === 'string' ? c.criativoCodigo : null, modelo: typeof c.modelo === 'string' ? c.modelo : null }
    return servico.enviar(texto.trim().slice(0, 4000), ctx, aprovarLimite === true)
  })
  ipcMain.handle('copiloto:confirmar', (_e, id: unknown, aprovar: unknown) => (typeof id === 'string' ? servico.confirmar(id, aprovar === true) : { ok: false, erro: 'invalid request' }))
  ipcMain.handle('copiloto:parar', () => servico.parar())
  ipcMain.handle('custos:resumo', () => repo.resumoCustos())
  ipcMain.handle('custos:definirLimite', (_e, usd: unknown) => {
    repo.gravarConfig('limite_diario_usd', typeof usd === 'number' && usd > 0 ? String(usd) : '0')
    return repo.resumoCustos()
  })
  // ---- Spy: IPC (so entrada validada; o que vem da pagina nunca e executado) ----
  const idRec = (v: unknown): string => {
    if (typeof v !== 'string') throw new Error('invalid request')
    return v
  }
  const unPx = (v: unknown, max: number): number => {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('invalid rect')
    return Math.min(Math.max(Math.round(v), 0), max)
  }
  ipcMain.handle('spy:estilos', () => spy.estilos())
  ipcMain.handle('spy:guardarEstilos', (_e, l: unknown) => spy.guardarEstilos(l))
  ipcMain.handle('spy:listar', (_e, e: unknown) => spy.listar(idEspaco(e)))
  ipcMain.handle('spy:contarNovos', (_e, e: unknown) => spy.contarNovos(idEspaco(e)))
  ipcMain.handle('spy:importarTelegram', (_e, e: unknown) => spy.importarTelegram(idEspaco(e)))
  ipcMain.handle('spy:capturar', async (_e, wcId: unknown, rect: unknown) => {
    const wc = typeof wcId === 'number' ? webContents.fromId(wcId) : undefined
    // so a vista do Spy (a particao persist:spy) pode ser capturada
    if (!wc || wc.session !== session.fromPartition(PARTICAO_SPY)) throw new Error('invalid view')
    const r = (rect ?? {}) as Record<string, unknown>
    const z = wc.getZoomFactor() || 1 // o rect vem em px CSS da pagina; capturePage quer px da vista (com zoom)
    const img = await wc.capturePage({ x: Math.round(unPx(r.x, 8000) * z), y: Math.round(unPx(r.y, 8000) * z), width: Math.max(Math.round(unPx(r.width, 4000) * z), 1), height: Math.max(Math.round(unPx(r.height, 4000) * z), 1) })
    if (img.isEmpty()) throw new Error('empty capture')
    const capturaId = `cap-${Date.now().toString(36)}`
    capturas.set(capturaId, img.toPNG())
    while (capturas.size > 8) capturas.delete(capturas.keys().next().value as string)
    return { capturaId, preview: img.resize({ width: Math.min(img.getSize().width, 420) }).toDataURL() }
  })
  ipcMain.handle('spy:guardar', (_e, entrada: unknown, anexo: unknown) => {
    const a = (anexo ?? {}) as { capturaId?: unknown; dataUrl?: unknown; caminho?: unknown }
    let png: Buffer | null = null
    if (typeof a.capturaId === 'string') png = capturas.get(a.capturaId) ?? null
    else if (typeof a.dataUrl === 'string') {
      const m = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(a.dataUrl)
      if (!m || (m[1] as string).length > 16_000_000) throw new Error('invalid image')
      png = Buffer.from(m[1] as string, 'base64')
    }
    const r = spy.guardar(entrada as Parameters<typeof spy.guardar>[0], png, typeof a.caminho === 'string' ? a.caminho : null)
    if (typeof a.capturaId === 'string') capturas.delete(a.capturaId)
    return r
  })
  ipcMain.handle('spy:estado', (_e, esp: unknown, id: unknown, est: unknown) => spy.mudarEstado(idEspaco(esp), idRec(id), est))
  ipcMain.handle('spy:seguidos', (_e, e: unknown) => spy.seguidos(idEspaco(e)))
  ipcMain.handle('spy:seguir', (_e, e: unknown, nome: unknown) => spy.seguir(idEspaco(e), nome))
  ipcMain.handle('spy:arquivarSeguido', (_e, e: unknown, id: unknown) => spy.arquivarSeguido(idEspaco(e), idEspaco(id)))
  ipcMain.handle('spy:visitar', (_e, e: unknown, id: unknown, n: unknown) => spy.visitar(idEspaco(e), idEspaco(id), typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null))
  // ---- Ligacoes a Meta (Fase F): so leitura; a chave nunca sai deste processo ----
  const modoFixture = !app.isPackaged && process.env.ADSCALE_META_FIXTURE === '1'
  const meta = new ServicoMeta({
    repo,
    cofre: {
      disponivel: () => safeStorage.isAsyncEncryptionAvailable(),
      cifrar: (t) => safeStorage.encryptStringAsync(t),
      decifrar: async (b) => { const r = await safeStorage.decryptStringAsync(b); return { texto: r.result, recifrar: r.shouldReEncrypt } },
    },
    fetcher: modoFixture ? fetcherFixture() : fetcherReal,
  })
  const idEspaco = (v: unknown): number => {
    if (typeof v !== 'number' || !Number.isInteger(v)) throw new Error('invalid request')
    return v
  }
  ipcMain.handle('ficha:ler', (_e, espacoId: unknown) => repo.lerFicha(idEspaco(espacoId)))
  ipcMain.handle('ficha:guardar', (_e, espacoId: unknown, ficha: unknown) => repo.guardarFicha(idEspaco(espacoId), ficha))
  ipcMain.handle('meta:modo', () => (modoFixture ? 'fixture' : 'real'))
  ipcMain.handle('meta:ligacoes', () => meta.ligacoes())
  ipcMain.handle('meta:guardarIds', (_e, espacoId: unknown, ids: unknown) => meta.guardarIds(idEspaco(espacoId), (ids ?? {}) as Record<string, unknown>))
  ipcMain.handle('meta:guardarToken', (_e, espacoId: unknown, token: unknown) => meta.guardarToken(idEspaco(espacoId), token))
  ipcMain.handle('meta:removerToken', (_e, espacoId: unknown) => meta.removerToken(idEspaco(espacoId)))
  ipcMain.handle('meta:testar', (_e, espacoId: unknown) => meta.testar(idEspaco(espacoId)))
  ipcMain.handle('meta:lerAgora', (_e, espacoId: unknown) => meta.lerAgora(idEspaco(espacoId)))
  ipcMain.handle('meta:metricas', (_e, espacoId: unknown) => meta.metricas(idEspaco(espacoId)))
  ipcMain.handle('meta:painel', (_e, espacoId: unknown) => meta.painel(idEspaco(espacoId)))
  // "Ligar com Facebook" (PKCE, sem segredo): a chave vai da troca directa para o cofre; o renderer so recebe estados.
  const loginFb = (silencioso: boolean): Promise<ResultadoLogin> => {
    if (modoFixture) return Promise.resolve({ ok: false, erro: 'demo mode: Facebook login is disabled', espacos: [] })
    return executarLogin({ servico: meta, graph: new ClienteGraph(fetcherReal, (e) => repo.registarMeta(e)), fetcher: fetcherReal, ...(silencioso ? { abrirJanela: abrirJanelaSilenciosa } : { abrirLoopback: criarAbrirLoopback({ abrir: (u) => shell.openExternal(u), lang: app.getLocale().toLowerCase().startsWith('pt') ? 'pt' : 'en' }) }) })
  }
  ipcMain.handle('meta:entrarComFacebook', () => loginFb(false))
  ipcMain.handle('meta:renovar', () => loginFb(true))
  app.on('before-quit', () => void servico.fechar())

  // ---- Elite Ecosystem: Tendências, Guiões virais (Gemini), CRM e Agent Floor ----
  const elite = registarElite({
    ipcMain,
    repo,
    cofre: {
      disponivel: () => safeStorage.isAsyncEncryptionAvailable(),
      cifrar: (t) => safeStorage.encryptStringAsync(t),
      decifrar: async (b) => (await safeStorage.decryptStringAsync(b)).result,
    },
    filtro,
    cerebro,
    marcaDe,
    pastaCrm: process.env.ELITE_CRM_DIR ?? resolve(app.getAppPath(), '..', '..', 'Elite Agency', 'CRM', 'dashboard'),
  })
  // Área IA: as ferramentas do Agent Floor (Comando, 4 IAs, Guia, Fluxo IA, WhatsApp Pro, Automações).
  registarSkills(ipcMain)
  registarIA(ipcMain, process.env.AGENT_FLOOR_DIR ?? resolve(app.getAppPath(), '..', '..', 'Elite Agency', 'Apollo OB Memoria', 'agent-floor'))
  const claudeBin = (): string | null => resolverReal.claude()
  // Cérebro (IAs > Cérebro): Claude + skills + MCP, pela app e pela conversa "Mensagem para mim" do WhatsApp.
  const pastaProjetos = resolve(app.getAppPath(), '..', '..')

  // ---- WhatsApp do Gui (era do Agent Floor): respostas, ronda diária e a conversa do Cérebro ----
  const pastaWa = join(dados, 'whatsapp')
  const ficheiroWa = join(pastaWa, 'state.json')
  importarDoAgentFloor(join(app.getPath('home'), '.agent-floor', 'whatsapp', 'state.json'), ficheiroWa, (m) => console.log(m))
  const pastaCrmDashboard = join(app.getPath('documents'), 'apps e wb sites ai', 'Elite Agency', 'CRM')
  const trabalhoWa = join(pastaWa, 'trabalho')
  mkdirSync(trabalhoWa, { recursive: true })
  const transcritor = criarTranscritor({
    script: app.isPackaged ? join(process.resourcesPath, 'whatsapp', 'transcrever.py') : resolve(app.getAppPath(), 'src', 'main', 'whatsapp', 'transcrever.py'),
    log: (m) => console.log(m),
  })
  const whatsapp = criarWhatsapp({
    ficheiro: ficheiroWa,
    log: (m) => console.log(m),
    emitir: (e) => {
      if (janela && !janela.isDestroyed()) janela.webContents.send('whatsapp:evento', e)
    },
    notificar: (titulo, corpo) => {
      if (Notification.isSupported()) new Notification({ title: titulo, body: corpo.slice(0, 200) }).show()
    },
    ia: criarEscritorIA({ claudeBin, correr: correrReal, cwd: trabalhoWa, chaveGemini: () => elite.chaveGemini() }),
    crm: crmWhatsappPostgres({ ficheiroEnv: process.env.ELITE_CRM_ENV ?? join(pastaCrmDashboard, 'dashboard', '.env.local') }),
    fabricaCliente: fabricaClienteReal({ pastaSessao: join(pastaWa, 'session') }),
    listas: () => lerListas(join(pastaCrmDashboard, 'prospeccao-whatsapp')),
    maps: criarProcuraMaps({ pastaPerfil: join(pastaWa, 'maps-profile') }),
    transcrever: (b64, ext) => transcritor.transcrever(b64, ext),
    agenda: criarAgenda({
      ficheiro: join(pastaWa, 'google.json'),
      cofre: {
        disponivel: () => safeStorage.isAsyncEncryptionAvailable(),
        cifrar: (t) => safeStorage.encryptStringAsync(t),
        decifrar: async (b) => (await safeStorage.decryptStringAsync(b)).result,
      },
      abrirBrowser: (u) => abrirGoogle(u),
      log: (m) => console.log(m),
    }),
    conhecimento: criarConhecimento(join(pastaCrmDashboard, 'dashboard', '.claude', 'conhecimento-vendas')),
  })
  registarWhatsapp(ipcMain, whatsapp)
  app.on('before-quit', () => {
    transcritor.fechar()
    void whatsapp.fechar()
  })

  const cerebroIA = criarCerebro({
    pasta: join(dados, 'cerebro'),
    claudeBin,
    pastaApp: app.getAppPath(),
    pastasLeitura: [pastaProjetos, join(app.getPath('home'), 'Obsidian', 'Agencia')],
    emitir: () => janela?.webContents.send('cerebro:evento', { tipo: 'estado' }),
    // Elite (Apollo) desinstalada a 16/12/2026: o mapa vive agora em app/scripts/cerebro (gerar com gerar_cerebro.py).
    ficheiroMapa: join(pastaProjetos, 'adscaleai', 'app', 'scripts', 'cerebro', 'cerebro.json'),
    ponte: criarPonteWhatsapp(whatsapp),
  })
  registarCerebro(ipcMain, cerebroIA)
  app.on('before-quit', () => cerebroIA.parar())
  // A CRM só arranca quando a janela abre (no arranque escondido com o Windows não faz falta).
  app.on('before-quit', () => elite.desligarCrm())
  void elite.importarChaveAmbiente('gemini', process.env.GEMINI_API_KEY)
  void elite.importarChaveAmbiente('youtube', process.env.YOUTUBE_API_KEY)

  // ---- Elite Ecosystem: Pesquisa (Claude + Obscura) e Engenharia reversa (REA, rea-video, Obscura, Craft Anything) ----
  const podeGastar = (): { ok: boolean; gasto: number; limite: number } => {
    const limite = Number(repo.lerConfig('limite_diario_usd') ?? 0)
    const gasto = repo.gastoHoje()
    return { ok: !(limite > 0 && gasto >= limite), gasto, limite }
  }
  registarPesquisa({
    ipcMain,
    db: repo.conexao,
    claudeBin,
    executor: executorReal,
    pasta: join(dados, 'pesquisa'),
    emitir: (e) => janela?.webContents.send('pesquisa:evento', e),
    registarMotor: (r) => void repo.registarMotor(r),
    podeGastar,
    abrirPasta: (p) => shell.openPath(p),
  })
  prepararSessaoBrowser(session.fromPartition(PARTICAO_BROWSER), app.getPath('downloads'))
  registarBrowser({
    ipcMain,
    pagina: (wcId) => {
      const wc = typeof wcId === 'number' && Number.isInteger(wcId) ? webContents.fromId(wcId) : undefined
      // só as páginas do Browser (a partição dele) se leem ou capturam
      return wc && !wc.isDestroyed() && wc.session === session.fromPartition(PARTICAO_BROWSER) ? wc : null
    },
    pasta: join(dados, 'browser'),
    claudeBin,
    executor: executorReal,
    emitir: (e) => janela?.webContents.send('browser:evento', e),
    registarMotor: (r) => void repo.registarMotor(r),
    podeGastar,
    abrirPasta: (p) => shell.openPath(p),
    abrirExterno: (u) => shell.openExternal(u),
  })
  const reverse = registarReverse({
    ipcMain,
    db: repo.conexao,
    claudeBin,
    executor: executorReal,
    pasta: join(dados, 'reverse'),
    emitir: (e) => janela?.webContents.send('reverse:evento', e),
    registarMotor: (r) => void repo.registarMotor(r),
    podeGastar,
    abrirPasta: (p) => shell.openPath(p),
    escolherFicheiro: async () => {
      const r = await dialog.showOpenDialog(janela ?? undefined!, { title: 'Ficheiro para engenharia reversa', properties: ['openFile'] })
      return r.canceled ? null : (r.filePaths[0] ?? null)
    },
    pastaRecriados: join(app.getPath('documents'), 'Elite Ecosystem', 'Recriados'),
    escolherExportacao: async () => {
      const r = await dialog.showOpenDialog(janela ?? undefined!, { title: 'Exportação do Instagram ou do TikTok (.zip ou .json)', properties: ['openFile'], filters: [{ name: 'Exportação', extensions: ['zip', 'json'] }] })
      return r.canceled ? null : (r.filePaths[0] ?? null)
    },
    notificar: (titulo, corpo) => {
      if (Notification.isSupported()) new Notification({ title: titulo, body: corpo }).show()
    },
    miniatura: (f) => {
      try {
        const img = nativeImage.createFromPath(f)
        if (img.isEmpty()) return ''
        return `data:image/jpeg;base64,${img.resize({ width: 480, quality: 'good' }).toJPEG(80).toString('base64')}`
      } catch {
        return ''
      }
    },
  })

  // ---- Engenharia reversa → Storyboard (quadro livre a partir de um link, análise ou planos soltos) ----
  const repoRev = new RepoReverse(repo.conexao)
  const storyboard = registarStoryboard({
    ipcMain,
    pasta: join(dados, 'storyboards'),
    ffmpeg: FFMPEG,
    chaveGemini: () => elite.chaveGemini(),
    analises: () => repoRev.todas(),
    emitir: (e) => janela?.webContents.send('storyboard:evento', e),
    escolherFicheiros: async () => {
      const r = await dialog.showOpenDialog(janela ?? undefined!, { title: 'Planos para o storyboard', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Vídeos e imagens', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'jpg', 'jpeg', 'png', 'webp'] }] })
      return r.canceled ? [] : r.filePaths
    },
    escolherDestino: async (nome, ext) => {
      const r = await dialog.showSaveDialog(janela ?? undefined!, { title: 'Exportar storyboard', defaultPath: join(app.getPath('documents'), `${nome}.${ext}`), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] })
      return r.canceled || !r.filePath ? null : r.filePath
    },
    abrirPasta: (p) => shell.openPath(p),
    janela: (o) => new BrowserWindow(o),
  })
  protocol.handle('elite-sb', (req) => {
    const u = new URL(req.url)
    const [id, nome] = u.pathname.replace(/^\//, '').split('/').map((x) => decodeURIComponent(x))
    const f = u.hostname === 'f' && id && nome ? storyboard.ficheiroFrame(id, nome) : null
    if (!f) return new Response('not found', { status: 404 })
    return net.fetch(pathToFileURL(f).toString())
  })

  // ---- Engenharia reversa → Estudo (Gemini vê cada vídeo, Claude junta os padrões) ----
  registarEstudo({
    ipcMain,
    db: repo.conexao,
    pasta: join(dados, 'estudo'),
    ffmpeg: FFMPEG,
    chaveGemini: () => elite.chaveGemini(),
    analises: () => repoRev.todas(),
    claude: async ({ prompt, esquema, systemPrompt }) => {
      const r = await correr({ motor: 'claude', papel: 'estudo', prompt, esquema, systemPrompt, timeoutMs: 15 * 60_000 }, deps)
      return { ok: r.ok, saida: r.saida, erro: r.erro?.mensagem ?? null }
    },
    emitir: (e) => janela?.webContents.send('estudo:evento', e),
    lerConfig: (c) => repo.lerConfig(c),
    gravarConfig: (c, v) => repo.gravarConfig(c, v),
  }).arrancar()

  protocol.handle('elite-rev', (req) => {
    const u = new URL(req.url)
    const id = Number(u.pathname.replace(/^\//, ''))
    const f = u.hostname === 'video' && Number.isInteger(id) ? reverse.videoDe(id) : null
    if (!f) return new Response('not found', { status: 404 })
    return net.fetch(pathToFileURL(f).toString(), { headers: req.headers })
  })

  // ---- Elite Ecosystem: Agência → Verificar emails (Reacher no Docker, só localhost) ----
  registarEmails({
    ipcMain,
    db: repo.conexao,
    lerConfig: (c) => repo.lerConfig(c),
    gravarConfig: (c, v) => repo.gravarConfig(c, v),
    emitir: (e) => janela?.webContents.send('emails:evento', e),
    guardarCsv: async (nome, conteudo) => {
      const r = await dialog.showSaveDialog(janela ?? undefined!, { title: 'Exportar emails verificados', defaultPath: join(app.getPath('documents'), nome), filters: [{ name: 'CSV', extensions: ['csv'] }] })
      if (r.canceled || !r.filePath) return null
      writeFileSync(r.filePath, conteudo, 'utf8')
      return r.filePath
    },
  })

  // ---- Elite Ecosystem: Conteúdo (hooks de anúncios, estratégias, carrosséis) ----
  const pastaElite = join(app.getPath('documents'), 'Elite Ecosystem')
  registarConteudo({
    ipcMain,
    db: repo.conexao,
    chaveGemini: () => elite.chaveGemini(),
    filtro,
    pastaImagens: join(dados, 'conteudo-imagens'),
    pastaExport: pastaElite,
    renderPng: async (html) => (await renderizarPng(html, 'feed')).png,
    abrirPasta: (p) => shell.openPath(p),
    // Pré-visualização leve: as fotos vão ao renderer reduzidas a 540 px.
    dataUri: (f) => {
      try {
        const img = nativeImage.createFromPath(f)
        if (img.isEmpty()) return dataUriDe(f)
        const w = img.getSize().width
        return `data:image/jpeg;base64,${(w > 1080 ? img.resize({ width: 1080, quality: 'good' }) : img).toJPEG(84).toString('base64')}`
      } catch {
        return ''
      }
    },
  })

  // ---- Elite Ecosystem: Conteúdo → Publicar (YouTube, TikTok, Instagram, Facebook, LinkedIn; APIs oficiais) ----
  const thumbs = registarThumbnails({
    ipcMain,
    pasta: join(app.getPath('userData'), 'thumbs'),
    ffmpeg: FFMPEG,
    chaveGemini: () => elite.chaveGemini(),
    janela: (o) => new BrowserWindow(o),
    validarVideo,
  })
  const publicar = registarPublicar({
    ipcMain,
    thumbs,
    ficheiroAgendador: join(app.getPath('userData'), 'agendador.json'),
    db: repo.conexao,
    lerConfig: (c) => repo.lerConfig(c),
    gravarConfig: (c, v) => repo.gravarConfig(c, v),
    cofre: {
      disponivel: () => safeStorage.isAsyncEncryptionAvailable(),
      cifrar: (t) => safeStorage.encryptStringAsync(t),
      decifrar: async (b) => (await safeStorage.decryptStringAsync(b)).result,
    },
    fetcher: (u, i) => fetch(u, i),
    chaveGemini: () => elite.chaveGemini(),
    abrirBrowser: (u, cli) => abrirGoogle(u, cli ?? 0),
    escolherFicheiro: async () => {
      const r = await dialog.showOpenDialog(janela ?? undefined!, { title: 'Vídeo para publicar', properties: ['openFile'], filters: [{ name: 'Vídeo', extensions: ['mp4', 'mov', 'm4v', 'webm'] }] })
      return r.canceled ? null : (r.filePaths[0] ?? null)
    },
    emitir: (e) => {
      if (janela && !janela.isDestroyed()) janela.webContents.send('publicar:evento', e)
    },
    arranque: { ler: arranqueLigado, definir: definirArranque },
  })
  app.on('before-quit', () => publicar.parar())

  // ---- Elite Ecosystem: Agência → Chamadas (Notas do Gemini do Drive + análise + contacto do CRM) ----
  registarCofre(ipcMain, cofre, {
    escolher: async () => {
      const r = await dialog.showOpenDialog(janela ?? undefined!, { title: 'Passwords exportadas (Google ou Brave)', properties: ['openFile'], filters: [{ name: 'CSV', extensions: ['csv'] }] })
      return r.canceled ? null : (r.filePaths[0] ?? null)
    },
    ler: (f) => readFile(f, 'utf8'),
    tamanho: async (f) => (await stat(f)).size,
    apagar: (f) => shell.trashItem(f),
  })
  // o cofre fecha quando o Windows bloqueia ou adormece
  powerMonitor.on('lock-screen', () => cofre.fechar())
  powerMonitor.on('suspend', () => cofre.fechar())
  app.on('before-quit', () => cofre.fechar())
  registarAutomacoes({ ipcMain, lerConfig: (c) => repo.lerConfig(c), gravarConfig: (c, v) => repo.gravarConfig(c, v),
    lerSegredo: async (c) => {
      const b64 = repo.lerConfig(c)
      if (!b64 || !safeStorage.isAsyncEncryptionAvailable()) return null
      try {
        return (await safeStorage.decryptStringAsync(Buffer.from(b64, 'base64'))).result
      } catch {
        return null
      }
    },
    fetcher: (u, i) => fetch(u, i),
  })
  const chamadas = registarChamadas({
    ipcMain,
    db: repo.conexao,
    lerConfig: (c) => repo.lerConfig(c),
    gravarConfig: (c, v) => repo.gravarConfig(c, v),
    cofre: {
      disponivel: () => safeStorage.isAsyncEncryptionAvailable(),
      cifrar: (t) => safeStorage.encryptStringAsync(t),
      decifrar: async (b) => (await safeStorage.decryptStringAsync(b)).result,
    },
    fetcher: (u, i) => fetch(u, i),
    abrirBrowser: (u) => abrirGoogle(u),
    chaveGemini: () => elite.chaveGemini(),
    crm: crmPostgres(process.env.ELITE_CRM_ENV ?? join(app.getPath('documents'), 'apps e wb sites ai', 'Elite Agency', 'CRM', 'dashboard', '.env.local')),
    emitir: (e) => {
      if (janela && !janela.isDestroyed()) janela.webContents.send('chamadas:evento', e)
    },
  })
  app.on('before-quit', () => chamadas.parar())

  // ---- Agência → Chamadas → Gravar chamada (ecrã + som do PC + microfone, Whisper no PC) ----
  const gravador = registarGravador({
    ipcMain,
    db: repo.conexao,
    pasta: pastaGravacoes(dados),
    fontes: fontesReais,
    abrirBarra: (aoFechar) =>
      abrirBarraReal({ preload: join(__dirname, '../preload/index.js'), urlDev: dev ? process.env.ELECTRON_RENDERER_URL : undefined, html: join(__dirname, '../renderer/index.html') }, aoFechar),
    atalhos: atalhosReais,
    segmentos: (f, p) => transcritor.segmentos(f, p),
    remontar: remontarFfmpeg(FFMPEG),
    analisar: (id) => chamadas.analisar(id),
    validarContacto,
    abrirPasta: (p) => void shell.openPath(p),
    emitir: (e) => {
      if (janela && !janela.isDestroyed()) janela.webContents.send('chamadas:evento', e)
    },
    log: (m) => console.log(m),
  })
  ligarCapturaEcra(session.defaultSession, (id) => gravador.fontePara(id))
  setTimeout(() => gravador.retomar(), 15_000).unref?.()
  app.on('before-quit', () => gravador.parar())
  protocol.handle('elite-grav', (req) => {
    const u = new URL(req.url)
    if (u.hostname !== 'video') return new Response('not found', { status: 404 })
    return gravador.video(u.pathname.replace(/^\//, ''), req.headers.get('range'))
  })

  // ---- Elite Ecosystem: Agência → Reuniões (gravação + transcrição + resumo de cada Meet, do Drive) ----
  const reunioes = registarReunioes({
    ipcMain,
    db: repo.conexao,
    lerConfig: (c) => repo.lerConfig(c),
    gravarConfig: (c, v) => repo.gravarConfig(c, v),
    fetcher: (u, i) => fetch(u, i),
    token: () => chamadas.token(),
    google: () => chamadas.google(),
    abrirBrowser: (u) => abrirGoogle(u),
    chaveGemini: () => elite.chaveGemini(),
    emitir: (e) => {
      if (janela && !janela.isDestroyed()) janela.webContents.send('reunioes:evento', e)
    },
  })
  app.on('before-quit', () => reunioes.parar())
  protocol.handle('elite-reuniao', (req) => {
    const u = new URL(req.url)
    if (u.hostname !== 'video') return new Response('not found', { status: 404 })
    return reunioes.video(Number(u.pathname.replace(/^\//, '')), req.headers.get('range'))
  })

  // ---- Elite Ecosystem: Agência → Semana (página "Preparação da semana" do Notion, nos dois sentidos) ----
  const notion = registarNotion({
    ipcMain,
    lerConfig: (c) => repo.lerConfig(c),
    gravarConfig: (c, v) => repo.gravarConfig(c, v),
    cofre: {
      disponivel: () => safeStorage.isAsyncEncryptionAvailable(),
      cifrar: (t) => safeStorage.encryptStringAsync(t),
      decifrar: async (b) => (await safeStorage.decryptStringAsync(b)).result,
    },
    fetcher: (u, i) => fetch(u, i),
    abrirBrowser: (u) => shell.openExternal(u),
    emitir: (e) => {
      if (janela && !janela.isDestroyed()) janela.webContents.send('notion:evento', e)
    },
    janelaVisivel: () => !!janela && !janela.isDestroyed() && janela.isVisible(),
  })
  app.on('before-quit', () => notion.parar())

  // ---- Elite Ecosystem: Conteúdo → Descarregar vídeos (yt-dlp + ffmpeg locais) ----
  const descarregar = registarDescarregar({
    ipcMain,
    lerConfig: (c) => repo.lerConfig(c),
    gravarConfig: (c, v) => repo.gravarConfig(c, v),
    emitir: (e) => janela?.webContents.send('descarregar:evento', e),
    mostrarFicheiro: (f) => shell.showItemInFolder(f),
    abrirPasta: (p) => shell.openPath(p),
  })
  app.on('before-quit', () => descarregar.parar())
  protocol.handle('elite-pub', (req) => {
    const u = new URL(req.url)
    const f = u.hostname === 'video' ? publicar.videoDe(u.pathname.replace(/^\//, '')) : null
    if (!f) return new Response('not found', { status: 404 })
    return net.fetch(pathToFileURL(f).toString(), { headers: req.headers })
  })

  operario.arrancar()
  abrirJanelaApp = () => {
    if (janela && !janela.isDestroyed()) {
      if (janela.isMinimized()) janela.restore()
      janela.show()
      janela.focus()
      return
    }
    janela = criarJanela()
    janela.on('closed', () => (janela = null))
    if (!crmLigado) {
      crmLigado = true
      void elite.ligarCrm().catch(() => {}) // a página CRM mostra "Ligar CRM" se isto falhar
    }
  }
  // 1.ª vez depois desta versão: liga o arranque com o Windows (o Gui disse que sim a 07/12/2026).
  if (!repo.lerConfig('arranque_auto_v2')) {
    repo.gravarConfig('arranque_auto_v2', '1')
    if (app.isPackaged || process.env['ELECTRON_RENDERER_URL'] === undefined) definirArranque(true)
  }
  if (arranqueLigado()) criarTray()
  if (!OCULTA) abrirJanelaApp()
  app.on('second-instance', () => abrirJanelaApp())
  app.on('activate', () => abrirJanelaApp())
})

/** Abre (ou traz para a frente) a janela principal. Definida quando a app está pronta. */
let abrirJanelaApp: () => void = () => {}
let crmLigado = false

function criarTray(): void {
  if (tray) return
  const img = nativeImage.createFromPath(join(__dirname, '../../build/icon.png')).resize({ width: 16, height: 16 })
  tray = new Tray(img)
  tray.setToolTip('Elite Ecosystem: agendamentos a correr')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Abrir Elite Ecosystem', click: () => abrirJanelaApp() },
      { type: 'separator' },
      {
        label: 'Sair (os agendamentos param)',
        click: () => {
          aSair = true
          app.quit()
        },
      },
    ]),
  )
  tray.on('click', () => abrirJanelaApp())
}

app.on('before-quit', () => (aSair = true))
app.on('window-all-closed', () => {
  // com o arranque ligado, fechar a janela deixa a app no tabuleiro a tratar da fila
  if (tray && !aSair) return
  if (process.platform !== 'darwin') app.quit()
})
