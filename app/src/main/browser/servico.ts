import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { IpcMain, Session, WebContents } from 'electron'
import {
  cortarTextoPagina, juntarVisita, LIMITES_BROWSER, PARTICAO_BROWSER, promptPagina, SISTEMA_BROWSER, urlPermitida,
  type AlvoBrowser, type EventoBrowser, type VisitaBrowser,
} from '../../shared/browser'
import { BRAVE_EXE as BRAVE, BraveElite } from './brave'
import type { NovoRegistoMotor } from '../../shared/tipos'
import type { ExecutorStream } from '../copiloto/servico'
import { alarmeCusto } from '../motor/custo'
import { correrAgente } from '../agente/claude-agente'
import { VAULT } from '../agente/ferramentas'

/** Quantas visitas guardam miniatura (as do ecrã "Visitados recentemente"). */
const COM_MINIATURA = 12

/** Histórico num ficheiro JSON: pequeno, com limite, e uma linha estragada nunca parte o Browser. */
export class HistoricoBrowser {
  constructor(private readonly ficheiro: string) {}
  ler(): VisitaBrowser[] {
    try {
      const j = JSON.parse(readFileSync(this.ficheiro, 'utf8')) as unknown
      if (!Array.isArray(j)) return []
      return j
        .filter((v): v is VisitaBrowser => !!v && typeof v === 'object' && urlPermitida((v as VisitaBrowser).url) && typeof (v as VisitaBrowser).em === 'string')
        .map((v) => ({ url: v.url, titulo: String(v.titulo ?? '').slice(0, LIMITES_BROWSER.titulo), em: v.em, ...(typeof v.miniatura === 'string' && v.miniatura.startsWith('data:image/jpeg;base64,') ? { miniatura: v.miniatura } : {}) }))
        .slice(0, LIMITES_BROWSER.historico)
    } catch {
      return []
    }
  }
  juntar(v: VisitaBrowser): VisitaBrowser[] {
    const novo = juntarVisita(this.ler(), v).map((h, i) => (i < COM_MINIATURA ? h : { url: h.url, titulo: h.titulo, em: h.em }))
    this.gravar(novo)
    return novo
  }
  limpar(): void {
    this.gravar([])
  }
  private gravar(l: VisitaBrowser[]): void {
    mkdirSync(join(this.ficheiro, '..'), { recursive: true })
    writeFileSync(this.ficheiro, JSON.stringify(l), 'utf8')
  }
}

/** Nome de ficheiro seguro para o vault. */
export const nomeNota = (data: string, titulo: string): string => `${data.slice(0, 10)} ${titulo.replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70) || 'Página'}.md`

/**
 * Sessão do Browser: sem "Electron" no User-Agent (o Google e a Meta bloqueiam browsers embutidos),
 * todas as permissões negadas (câmara, micro, notificações, localização), downloads para Downloads.
 */
export function prepararSessaoBrowser(ses: Session, pastaDownloads: string): void {
  ses.setUserAgent(ses.getUserAgent().replace(/\s?Electron\/\S+/, '').replace(/\s?adscaleai\/\S+/i, '').replace(/\s?elite[-\w]*\/\S+/i, ''))
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  ses.setPermissionCheckHandler(() => false)
  ses.on('will-download', (_e, item) => {
    item.setSavePath(join(pastaDownloads, item.getFilename().replace(/[\\/:*?"<>|]+/g, '_')))
  })
}

/** Regras de cada página do Browser: janelas novas viram separadores; só http(s). */
export function endurecerPaginaBrowser(wc: WebContents, emitir: (e: EventoBrowser) => void): void {
  wc.setWindowOpenHandler(({ url }) => {
    if (urlPermitida(url)) emitir({ tipo: 'novaAba', url })
    return { action: 'deny' }
  })
  wc.on('will-navigate', (ev, url) => {
    if (!urlPermitida(url)) ev.preventDefault()
  })
  wc.on('will-redirect', (ev, url) => {
    if (!urlPermitida(url)) ev.preventDefault()
  })
}

export interface DepsBrowser {
  ipcMain: IpcMain
  /** A página (webContents) com este id, só se for do Browser. */
  pagina: (wcId: unknown) => WebContents | null
  pasta: string
  claudeBin: () => string | null
  executor: ExecutorStream
  emitir: (e: EventoBrowser) => void
  registarMotor: (r: NovoRegistoMotor) => void
  podeGastar: () => { ok: boolean; gasto: number; limite: number }
  abrirPasta: (p: string) => Promise<string>
  abrirExterno: (url: string) => Promise<void>
  /** Brave Elite (perfil próprio); nos testes, um falso. */
  brave?: BraveElite
}

const comLimite = <T>(p: Promise<T>, ms: number, erro: string): Promise<T> =>
  Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error(erro)), ms))])

/** Texto visível da página (só leitura, com tempo e tamanho limitados). */
async function lerPagina(wc: WebContents): Promise<{ url: string; titulo: string; texto: string }> {
  const bruto = await comLimite(wc.executeJavaScript('document.body ? document.body.innerText : ""', false) as Promise<unknown>, 8_000, 'A página não respondeu a tempo.')
  const texto = typeof bruto === 'string' ? bruto.slice(0, LIMITES_BROWSER.textoPagina * 2) : ''
  return { url: wc.getURL(), titulo: wc.getTitle().slice(0, LIMITES_BROWSER.titulo), texto }
}

const conversaValida = (v: unknown): Array<{ papel: 'eu' | 'ia'; texto: string }> =>
  Array.isArray(v)
    ? v
        .filter((m): m is { papel: 'eu' | 'ia'; texto: string } => !!m && typeof m === 'object' && ((m as { papel: unknown }).papel === 'eu' || (m as { papel: unknown }).papel === 'ia') && typeof (m as { texto: unknown }).texto === 'string')
        .slice(-12)
    : []

export function registarBrowser(d: DepsBrowser): void {
  const hist = new HistoricoBrowser(join(d.pasta, 'historico.json'))
  let ac: AbortController | null = null
  const brave = d.brave ?? new BraveElite(join(d.pasta, 'brave-elite'))
  const precisa = (wcId: unknown): WebContents => {
    const wc = d.pagina(wcId)
    if (!wc) throw new Error('Separador do Browser não encontrado. Recarrega a página.')
    return wc
  }
  /** Lê a página do alvo: um separador embutido (número) ou um separador do Brave Elite ({ brave: id }). */
  const lerAlvo = (alvo: unknown): Promise<{ url: string; titulo: string; texto: string }> =>
    alvo && typeof alvo === 'object' && 'brave' in alvo ? brave.lerSeparador((alvo as { brave: unknown }).brave) : lerPagina(precisa(alvo as AlvoBrowser))

  d.ipcMain.handle('browser:braveEstado', async () => ({ instalado: brave.instalado(), aberto: await brave.aberto(), emLogin: brave.emLogin() }))
  d.ipcMain.handle('browser:braveLogin', (_e, url: unknown) => brave.abrirParaLogin(url ?? undefined))
  d.ipcMain.handle('browser:braveLoginPronto', () => brave.terminarLogin())
  d.ipcMain.handle('browser:braveAbrir', (_e, url: unknown) => brave.abrir(url ?? undefined))
  d.ipcMain.handle('browser:braveSeparadores', () => brave.separadores())
  d.ipcMain.handle('browser:braveAtivar', (_e, id: unknown) => brave.ativar(id))

  d.ipcMain.handle('browser:historico', () => hist.ler())
  d.ipcMain.handle('browser:limparHistorico', () => hist.limpar())
  d.ipcMain.handle('browser:visitou', async (_e, wcId: unknown) => {
    const wc = precisa(wcId)
    const url = wc.getURL()
    if (!urlPermitida(url)) return
    let miniatura: string | undefined
    try {
      const img = await comLimite(wc.capturePage(), 4_000, 'captura')
      if (!img.isEmpty()) miniatura = `data:image/jpeg;base64,${img.resize({ width: 360 }).toJPEG(70).toString('base64')}`
    } catch {
      // sem miniatura: o cartão mostra só o nome
    }
    hist.juntar({ url, titulo: wc.getTitle().slice(0, LIMITES_BROWSER.titulo) || url, em: new Date().toISOString(), ...(miniatura ? { miniatura } : {}) })
  })
  d.ipcMain.handle('browser:abrirFora', async (_e, url: unknown) => {
    if (!urlPermitida(url)) throw new Error('Só se abrem endereços http ou https.')
    // Brave é o browser do Gui; sem Brave, o browser por defeito.
    if (existsSync(BRAVE)) execFile(BRAVE, [url], { windowsHide: true }).unref()
    else await d.abrirExterno(url)
  })
  d.ipcMain.handle('browser:guardarNoVault', async (_e, alvo: unknown) => {
    const p = await lerAlvo(alvo)
    if (!p.texto.trim()) throw new Error('Esta página não tem texto para guardar.')
    const agora = new Date().toISOString()
    const dir = join(VAULT, 'Browser')
    mkdirSync(dir, { recursive: true })
    const f = join(dir, nomeNota(agora, p.titulo))
    writeFileSync(f, `# ${p.titulo || p.url}\n\n*Guardado do Browser da Elite Ecosystem · ${agora.slice(0, 16).replace('T', ' ')}*\n\nFonte: ${p.url}\n\n${cortarTextoPagina(p.texto)}\n`, 'utf8')
    void d.abrirPasta(dir)
    return f
  })
  d.ipcMain.handle('browser:parar', () => {
    ac?.abort()
    return !!ac
  })
  d.ipcMain.handle('browser:perguntar', async (_e, alvo: unknown, perg: unknown, conv: unknown) => {
    const pergunta = typeof perg === 'string' ? perg.trim().slice(0, LIMITES_BROWSER.pergunta) : ''
    if (pergunta.length < 2) return { ok: false, erro: 'Escreve uma pergunta.' }
    if (ac) return { ok: false, erro: 'Ainda estou a responder à pergunta anterior.' }
    const bin = d.claudeBin()
    if (!bin) return { ok: false, erro: 'O Claude Code não foi encontrado neste PC.' }
    const lim = d.podeGastar()
    if (!lim.ok) return { ok: false, erro: `Limite diário de custos atingido (${lim.gasto.toFixed(2)} de ${lim.limite.toFixed(2)} USD). Muda-o em Custos.` }
    let pagina: { url: string; titulo: string; texto: string }
    try {
      pagina = await lerAlvo(alvo)
    } catch (e) {
      return { ok: false, erro: e instanceof Error ? e.message : String(e) }
    }
    if (!urlPermitida(pagina.url)) return { ok: false, erro: 'Abre uma página primeiro.' }
    const pedido = randomUUID()
    const controlo = (ac = new AbortController())
    void (async () => {
      try {
        const r = await correrAgente(
          {
            bin,
            pasta: d.pasta,
            sistema: SISTEMA_BROWSER,
            prompt: promptPagina(pagina, pergunta, conversaValida(conv)),
            servidores: {},
            permitidas: ['WebSearch'],
            nativas: ['WebSearch'],
            maxTurnos: 6,
            timeoutMs: 180_000,
            signal: controlo.signal,
            aoTexto: (x) => d.emitir({ tipo: 'texto', pedido, texto: x }),
          },
          d.executor,
        )
        d.registarMotor({
          motor: 'claude', papel: 'browser', ms: r.ms, tokensIn: r.tokens.entrada, tokensCacheCreate: r.tokens.cacheCriacao, tokensCacheRead: r.tokens.cacheLeitura,
          tokensOut: r.tokens.saida, tokensTotal: r.tokens.total, custoUsd: r.custoUsd, ok: !r.erro, erro: r.erro ?? null, alarmeCusto: alarmeCusto(r.custoUsd), espacoId: null,
        })
        d.emitir({ tipo: 'fim', pedido, texto: r.texto || r.erro || 'Sem resposta.', ...(r.erro ? { erro: r.erro } : {}) })
      } catch (e) {
        d.emitir({ tipo: 'fim', pedido, texto: '', erro: e instanceof Error ? e.message : String(e) })
      } finally {
        ac = null
      }
    })()
    return { ok: true, pedido }
  })
}

export { PARTICAO_BROWSER }
