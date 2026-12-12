import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, dialog, session, type IpcMain } from 'electron'

/**
 * Elite Ecosystem, área "IA" (10/12/2026): as ferramentas do Agent Floor dentro da app.
 * O Agent Floor (127.0.0.1:4317) continua a ser o servidor: hooks do Claude Code, respostas
 * automáticas do WhatsApp, ronda das 10h, WA-AKG e n8n. Aqui só se arranca e se mostra.
 */

export const AGENT_FLOOR = 'http://127.0.0.1:4317'
/** O WhatsApp Pro e as Automações só podem mostrar estas páginas (loopback, porta fixa). */
export const ORIGENS_IA = { whatsapp: 'http://127.0.0.1:4330', automacoes: 'http://127.0.0.1:5678', inbox: 'http://127.0.0.1:9000' } as const
export type FerramentaIA = keyof typeof ORIGENS_IA
export const PARTICOES_IA: Record<FerramentaIA, string> = { whatsapp: 'persist:waakg', automacoes: 'persist:n8n', inbox: 'persist:libredesk' }

const ROTA: Record<Exclude<FerramentaIA, 'inbox'>, string> = { whatsapp: 'waakg', automacoes: 'n8n' }

/** Inbox da Agência (Libredesk: email, WhatsApp e chat): Docker Compose nesta pasta, só em 127.0.0.1:9000. */
export const PASTA_INBOX = process.env['ELITE_INBOX_PASTA'] ?? join(process.env['USERPROFILE'] ?? '', 'Documents', 'apps e wb sites ai', 'Elite Agency', 'Apps', 'libredesk')

async function inboxResponde(): Promise<boolean> {
  try {
    const r = await fetch(`${ORIGENS_IA.inbox}/`, { signal: AbortSignal.timeout(3_000) })
    return r.ok
  } catch {
    return false
  }
}

/** Lê só a password do utilizador System do .env da Inbox. Fica no main; nunca vai para o ecrã. */
export function passwordInbox(dir = PASTA_INBOX): string | null {
  try {
    const m = /^LIBREDESK_SYSTEM_USER_PASSWORD=(.*)$/m.exec(readFileSync(join(dir, '.env'), 'utf8'))
    const v = m?.[1]?.trim().replace(/^["']|["']$/g, '')
    return v ? v : null
  } catch {
    return null
  }
}

/** Entra na Inbox sozinho: faz o login na API e põe os cookies da sessão na partição da webview. */
async function entrarInbox(): Promise<void> {
  const password = passwordInbox()
  if (!password) return
  const ses = session.fromPartition(PARTICOES_IA.inbox)
  const r = await fetch(`${ORIGENS_IA.inbox}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'System', password }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  if (!r?.ok) return
  for (const c of r.headers.getSetCookie()) {
    const [par = '', ...attrs] = c.split(';')
    const i = par.indexOf('=')
    if (i < 1) continue
    const nome = par.slice(0, i).trim()
    if (nome !== 'libredesk_session' && nome !== 'csrf_token') continue
    const maxAge = attrs.map((a) => /^\s*max-age=(\d+)/i.exec(a)).find(Boolean)
    await ses.cookies.set({
      url: ORIGENS_IA.inbox,
      name: nome,
      value: par.slice(i + 1).trim(),
      path: '/',
      httpOnly: nome === 'libredesk_session',
      sameSite: 'lax',
      ...(maxAge ? { expirationDate: Date.now() / 1000 + Number(maxAge[1]) } : { expirationDate: Date.now() / 1000 + 30 * 86_400 }),
    })
  }
}

async function ligarInbox(): Promise<string> {
  const url = await arrancarInbox()
  await entrarInbox()
  return url
}

async function arrancarInbox(): Promise<string> {
  if (await inboxResponde()) return `${ORIGENS_IA.inbox}/`
  if (!existsSync(join(PASTA_INBOX, 'docker-compose.yml'))) throw new Error(`Inbox não instalada em ${PASTA_INBOX}`)
  await new Promise<void>((ok, falha) => {
    const p = spawn('docker', ['compose', 'up', '-d'], { cwd: PASTA_INBOX, windowsHide: true, stdio: 'ignore' })
    p.on('error', () => falha(new Error('Docker não encontrado. Abre o Docker Desktop.')))
    p.on('exit', (c) => (c === 0 ? ok() : falha(new Error('O Docker não arrancou a Inbox. O Docker Desktop está aberto?'))))
  })
  for (let i = 0; i < 40; i++) {
    if (await inboxResponde()) return `${ORIGENS_IA.inbox}/`
    await new Promise((r) => setTimeout(r, 1_500))
  }
  throw new Error('A Inbox não respondeu em 60 s.')
}

async function json(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(init?.method === 'POST' ? 180_000 : 5_000) })
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>
  if (!r.ok) throw new Error(typeof j['error'] === 'string' ? j['error'] : `HTTP ${r.status}`)
  return j
}

/** Arranca o WA-AKG ou o n8n (pelo servidor do Agent Floor) e devolve o endereço a mostrar. */
export async function ligarFerramenta(f: FerramentaIA): Promise<string> {
  if (f === 'inbox') return ligarInbox()
  const base = `${AGENT_FLOOR}/${ROTA[f]}`
  let st = await json(`${base}/status`).catch(() => {
    throw new Error('O Agent Floor está desligado. Liga-o primeiro.')
  })
  if (!st['running']) {
    st = await json(`${base}/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    if (!st['running']) throw new Error(typeof st['error'] === 'string' && st['error'] ? st['error'] : 'Não arrancou. O Docker está ligado?')
  }
  return `${ORIGENS_IA[f]}/`
}

/** Liga o servidor do Agent Floor na bandeja (sem janela), como faz o arranque com o Windows. */
export function ligarAgentFloor(pasta: string): void {
  const electron = join(pasta, 'node_modules', 'electron', 'dist', 'electron.exe')
  const main = join(pasta, 'desktop', 'main.cjs')
  if (!existsSync(electron) || !existsSync(main)) throw new Error(`Agent Floor não encontrado em ${pasta}`)
  const env = { ...process.env }
  delete env['ELECTRON_RUN_AS_NODE']
  spawn(electron, [main, '--tray'], { cwd: pasta, detached: true, stdio: 'ignore', env, windowsHide: true }).unref()
}

// ── Comando, 4 IAs, Guia e Agentes ativos (fase 2, ecrãs React) ─────────────────────────────
// O servidor só aceita estas rotas da página dele ou de clientes sem Origin: o renderer (file://)
// não fala com ele diretamente; passa sempre por aqui, com os dados validados.

const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')
const lista = (v: unknown, max: number, maxLen: number): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= maxLen).slice(0, max) : [])

async function af(caminho: string, corpo?: unknown, timeoutMs = 10_000): Promise<unknown> {
  const r = await fetch(`${AGENT_FLOOR}${caminho}`, {
    ...(corpo === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch(() => {
    throw new Error('Sem ligação ao Agent Floor.')
  })
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>
  if (!r.ok) throw new Error(typeof j['error'] === 'string' ? j['error'] : `Erro ${r.status}`)
  return j
}

/** Quem está a trabalhar agora no Agent Floor (sem os residentes, que são só skills paradas). */
async function agentesAtivos(): Promise<Array<{ id: string; nome: string; papel: string; estado: string; atividade: string }>> {
  const s = (await af('/state')) as { agents?: Record<string, { id: string; name?: string; role?: string; status?: string; activity?: string; resident?: boolean; lastSeen?: number }> }
  const agora = Date.now()
  return Object.values(s.agents ?? {})
    .filter((a) => !a.resident && (a.status === 'working' || a.status === 'waiting' || agora - (a.lastSeen ?? 0) < 10 * 60_000))
    .sort((a, b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0))
    .slice(0, 12)
    .map((a) => ({ id: a.id, nome: txt(a.name, 80) || a.id, papel: txt(a.role, 60), estado: txt(a.status, 20), atividade: txt(a.activity, 200) }))
}

export function registarIA(ipcMain: IpcMain, pastaAgentFloor: string): void {
  ipcMain.handle('ia:comando', () => af('/command'))
  ipcMain.handle('ia:comandoEnviar', (_e, p: unknown) => {
    const o = (p ?? {}) as Record<string, unknown>
    const text = txt(o['text'], 8000).trim()
    if (!text) throw new Error('Escreve a ordem.')
    return af('/command', { text, workers: lista(o['workers'], 40, 80), paths: lista(o['paths'], 20, 600), mode: o['mode'] === 'comparar' ? 'comparar' : 'diretor', full: o['full'] === true })
  })
  ipcMain.handle('ia:comandoCancelar', () => af('/command/cancel', {}))
  ipcMain.handle('ia:comandoAquecer', () => af('/command/warm', {}).catch(() => null))
  ipcMain.handle('ia:transcrever', (_e, audio: unknown) => {
    if (typeof audio !== 'string' || audio.length < 100 || audio.length > 17 * 1024 * 1024) throw new Error('Gravação inválida.')
    return af('/command/transcribe', { audio, language: 'pt' }, 120_000)
  })
  ipcMain.handle('ia:escolherAnexos', async (e, tipo: unknown) => {
    const janela = BrowserWindow.fromWebContents(e.sender)
    const opcoes = { title: tipo === 'pasta' ? 'Escolher pastas' : 'Escolher ficheiros', properties: tipo === 'pasta' ? (['openDirectory', 'multiSelections'] as const) : (['openFile', 'multiSelections'] as const) }
    const r = janela ? await dialog.showOpenDialog(janela, { ...opcoes, properties: [...opcoes.properties] }) : await dialog.showOpenDialog({ ...opcoes, properties: [...opcoes.properties] })
    return r.canceled ? [] : r.filePaths.slice(0, 20)
  })
  ipcMain.handle('ia:guia', () => af('/guide'))
  ipcMain.handle('ia:guiaAbrir', (_e, id: unknown, alvo: unknown) => {
    if (typeof alvo !== 'string' || !['url', 'local', 'repo', 'folder', 'app', 'chat'].includes(alvo)) throw new Error('invalid target')
    return af('/guide/open', { id: txt(id, 120), target: alvo })
  })
  ipcMain.handle('ia:agentes', () => agentesAtivos())
  // Rotinas 24h: ordens que o Diretor IA corre sozinho (o servidor valida nome, ordem, IAs e horário).
  ipcMain.handle('ia:rotinas', () => af('/routines'))
  ipcMain.handle('ia:rotinaGuardar', (_e, r: unknown) => {
    const o = (r ?? {}) as Record<string, unknown>
    const s = (o['schedule'] ?? {}) as Record<string, unknown>
    return af('/routines', {
      ...(typeof o['id'] === 'string' ? { id: txt(o['id'], 40) } : {}),
      name: txt(o['name'], 80),
      text: txt(o['text'], 4000),
      mode: o['mode'] === 'comparar' ? 'comparar' : 'diretor',
      workers: lista(o['workers'], 40, 80),
      enabled: o['enabled'] !== false,
      schedule: s['type'] === 'intervalo' ? { type: 'intervalo', hours: Number(s['hours']) } : { type: 'diario', time: txt(s['time'], 5), days: Array.isArray(s['days']) ? s['days'].map(Number).filter((d) => Number.isInteger(d)).slice(0, 7) : [] },
    })
  })
  ipcMain.handle('ia:rotinaApagar', (_e, id: unknown) => af('/routines/delete', { id: txt(id, 40) }))
  ipcMain.handle('ia:rotinaCorrer', (_e, id: unknown) => af('/routines/run', { id: txt(id, 40) }))
  ipcMain.handle('ia:ligar', (_e, f: unknown) => {
    if (f !== 'whatsapp' && f !== 'automacoes' && f !== 'inbox') throw new Error('invalid tool')
    return ligarFerramenta(f)
  })
  ipcMain.handle('ia:ligarAgentFloor', () => ligarAgentFloor(pastaAgentFloor))
}

/** Um <webview> da área IA só pode ficar na sua origem loopback, com a sua partição. */
export function webviewIAPermitido(particao: string | undefined, src: string | undefined): boolean {
  return (Object.keys(ORIGENS_IA) as FerramentaIA[]).some((f) => particao === PARTICOES_IA[f] && !!src && (src === ORIGENS_IA[f] || src.startsWith(`${ORIGENS_IA[f]}/`)))
}
