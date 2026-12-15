// Google Calendar do bot: antes de dizer sim a uma hora vê a agenda real do Gui; quando o lead confirma, cria o
// evento com link do Meet. Cliente OAuth "App para computador" (PKCE + loopback em 127.0.0.1). O client secret e
// o refresh token ficam cifrados com o safeStorage (cofre da app) e nunca saem deste PC; sem cifra, não se guardam.
import { createHash, randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { EstadoAgenda } from '../../shared/whatsapp'
import { emHorario, horasLivres, livreEm, REGRAS_AGENDA, TZ } from './lisboa'
import type { AgendaWa } from './tipos'

export const ESCOPOS = ['https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.freebusy']
const URL_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth'
const URL_TOKEN = 'https://oauth2.googleapis.com/token'
const API = 'https://www.googleapis.com/calendar/v3'
const LOGIN_MS = 5 * 60_000

export interface CofreAgenda {
  disponivel(): Promise<boolean>
  cifrar(t: string): Promise<Buffer>
  decifrar(b: Buffer): Promise<string>
}
type Fetcher = (url: string, init?: RequestInit) => Promise<Response>

interface Dados {
  clientId?: string
  secret?: string
  refresh?: string
  conta?: string
}

export function criarAgenda(o: { ficheiro: string; cofre: CofreAgenda; fetcher?: Fetcher; abrirBrowser?: (url: string) => void | Promise<void>; agora?: () => number; log?: (m: string) => void }): AgendaWa {
  const fetcher = o.fetcher ?? ((u: string, i?: RequestInit) => fetch(u, i))
  const agora = o.agora ?? Date.now
  const log = o.log ?? (() => undefined)
  let dados = ler()
  let acesso = { token: '', exp: 0 }
  let login: Promise<{ ok: boolean; erro?: string }> | null = null
  let ultimoErro = ''

  function ler(): Dados {
    try {
      const j = JSON.parse(readFileSync(o.ficheiro, 'utf8')) as Record<string, unknown>
      const s = (v: unknown): string | undefined => (typeof v === 'string' && v.length < 10_000 ? v : undefined)
      return { clientId: s(j.clientId), secret: s(j.secret), refresh: s(j.refresh), conta: s(j.conta) }
    } catch {
      return {}
    }
  }
  function gravar(): void {
    mkdirSync(dirname(o.ficheiro), { recursive: true })
    const tmp = `${o.ficheiro}.tmp`
    writeFileSync(tmp, JSON.stringify(dados, null, 1), { encoding: 'utf8', mode: 0o600 })
    renameSync(tmp, o.ficheiro)
  }
  const cifrar = async (v: string): Promise<string> => {
    if (!(await o.cofre.disponivel())) throw new Error('A cifra do Windows não está disponível: não guardo o segredo do Google sem ela.')
    return (await o.cofre.cifrar(v)).toString('base64')
  }
  const decifrar = async (v: string | undefined): Promise<string> => (v ? o.cofre.decifrar(Buffer.from(v, 'base64')) : '')

  async function post(url: string, form: Record<string, string>): Promise<Record<string, unknown>> {
    const res = await fetcher(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString(), signal: AbortSignal.timeout(20_000) })
    const j = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (!res.ok) throw new Error(`Google: ${String(j.error_description ?? j.error ?? res.status).slice(0, 200)}`)
    return j
  }

  async function token(): Promise<string> {
    if (acesso.token && acesso.exp > agora()) return acesso.token
    if (!dados.refresh || !dados.clientId) throw new Error('O Google Calendar não está ligado. Liga-o outra vez.')
    try {
      const j = await post(URL_TOKEN, { client_id: dados.clientId, client_secret: await decifrar(dados.secret), refresh_token: await decifrar(dados.refresh), grant_type: 'refresh_token' })
      acesso = { token: String(j.access_token ?? ''), exp: agora() + (Number(j.expires_in) - 60) * 1000 }
      ultimoErro = ''
      return acesso.token
    } catch (e) {
      ultimoErro = e instanceof Error ? e.message : String(e)
      if (/invalid_grant/.test(ultimoErro)) {
        delete dados.refresh
        gravar()
        ultimoErro = 'A ligação ao Google expirou: liga outra vez.'
      }
      throw e
    }
  }

  async function api(metodo: string, caminho: string, corpo?: unknown): Promise<Record<string, unknown>> {
    const res = await fetcher(`${API}${caminho}`, { method: metodo, headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(20_000) })
    const j = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (!res.ok) throw new Error(`Google Calendar: ${String((j.error as { message?: string } | undefined)?.message ?? res.status).slice(0, 200)}`)
    return j
  }

  async function ocupado(dias: number): Promise<Array<{ start: number; end: number }>> {
    const t = agora()
    const j = await api('POST', '/freeBusy', { timeMin: new Date(t).toISOString(), timeMax: new Date(t + (dias + 3) * 86_400_000).toISOString(), timeZone: TZ, items: [{ id: 'primary' }] })
    const lista = ((j.calendars as Record<string, { busy?: Array<{ start: string; end: string }> }> | undefined)?.primary?.busy ?? []).slice(0, 2000)
    return lista.map((b) => ({ start: Date.parse(b.start), end: Date.parse(b.end) })).filter((b) => Number.isFinite(b.start) && Number.isFinite(b.end))
  }

  return {
    estado(): EstadoAgenda {
      return { configurado: Boolean(dados.clientId && dados.secret), ligado: Boolean(dados.refresh), conta: dados.conta ?? '', aLigar: Boolean(login), erro: ultimoErro, clientId: dados.clientId ? `${dados.clientId.slice(0, 12)}…` : '' }
    },
    async definirCliente(c) {
      const id = String(c.clientId ?? '').trim().slice(0, 300)
      const sec = String(c.clientSecret ?? '').trim().slice(0, 300)
      if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) throw new Error('O Client ID tem de acabar em .apps.googleusercontent.com (copia-o da Google Cloud Console).')
      if (sec.length < 10) throw new Error('Falta o Client secret: copia-o da Google Cloud Console.')
      dados = { clientId: id, secret: await cifrar(sec) }
      acesso = { token: '', exp: 0 }
      ultimoErro = ''
      gravar()
    },
    /** Abre a página de consentimento do Google; o login acaba sozinho (ou expira em 5 minutos). */
    async ligar() {
      if (!dados.clientId || !dados.secret) throw new Error('Cola primeiro o Client ID e o Client secret do Google.')
      if (login) return
      const clientId = dados.clientId
      const verificador = randomBytes(48).toString('base64url')
      const desafio = createHash('sha256').update(verificador).digest('base64url')
      const estadoOauth = randomBytes(16).toString('hex')
      const servidor: Server = createServer()
      await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', () => r()))
      const end = servidor.address()
      const redirect = `http://127.0.0.1:${typeof end === 'object' && end ? end.port : 0}/google`
      const url = `${URL_AUTH}?${new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: ['openid', 'email', ...ESCOPOS].join(' '), code_challenge: desafio, code_challenge_method: 'S256', state: estadoOauth, access_type: 'offline', prompt: 'consent' }).toString()}`
      ultimoErro = ''
      login = new Promise((resolver) => {
        const acabar = (r: { ok: boolean; erro?: string }): void => {
          clearTimeout(timer)
          servidor.close()
          login = null
          resolver(r)
        }
        const timer = setTimeout(() => {
          ultimoErro = 'O login Google expirou (5 min). Tenta outra vez.'
          acabar({ ok: false, erro: ultimoErro })
        }, LOGIN_MS)
        timer.unref?.()
        servidor.on('request', (req, res) => {
          void (async () => {
            const u = new URL(req.url ?? '/', redirect)
            if (u.pathname !== '/google') return void res.writeHead(404).end()
            const pagina = (t: string): void => {
              res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
              res.end(`<!doctype html><meta charset="utf-8"><body style="font:16px system-ui;padding:40px">${t}</body>`)
            }
            if (u.searchParams.get('state') !== estadoOauth) return pagina('Pedido inválido.')
            if (u.searchParams.get('error')) {
              ultimoErro = `O Google recusou (${String(u.searchParams.get('error')).slice(0, 80)}). Tenta outra vez.`
              pagina('Não ficou ligado. Podes fechar esta janela.')
              return acabar({ ok: false, erro: ultimoErro })
            }
            try {
              const j = await post(URL_TOKEN, { client_id: clientId, client_secret: await decifrar(dados.secret), code: String(u.searchParams.get('code') ?? ''), code_verifier: verificador, grant_type: 'authorization_code', redirect_uri: redirect })
              if (typeof j.refresh_token !== 'string') throw new Error('o Google não devolveu refresh token')
              dados.refresh = await cifrar(j.refresh_token)
              acesso = { token: String(j.access_token ?? ''), exp: agora() + (Number(j.expires_in) - 60) * 1000 }
              try {
                const email = (JSON.parse(Buffer.from(String(j.id_token ?? '').split('.')[1] ?? '', 'base64url').toString()) as { email?: unknown }).email
                if (typeof email === 'string') dados.conta = email.slice(0, 200)
              } catch {
                /* sem email: não faz mal */
              }
              gravar()
              log('WhatsApp: Google Calendar ligado')
              pagina('Google Calendar ligado à Elite Ecosystem. Podes fechar esta janela.')
              acabar({ ok: true })
            } catch (e) {
              ultimoErro = e instanceof Error ? e.message : String(e)
              pagina('Não ficou ligado. Volta à Elite Ecosystem.')
              acabar({ ok: false, erro: ultimoErro })
            }
          })()
        })
      })
      await o.abrirBrowser?.(url)
    },
    desligar() {
      delete dados.refresh
      delete dados.conta
      acesso = { token: '', exp: 0 }
      gravar()
    },
    async livres() {
      if (!dados.refresh) return null
      try {
        return horasLivres({ ocupado: await ocupado(5), de: agora(), dias: 5 })
      } catch (e) {
        log(`WhatsApp: agenda indisponível (${e instanceof Error ? e.message : String(e)})`)
        return null
      }
    },
    async estaLivre(inicio) {
      if (!emHorario(inicio) || inicio < agora() + REGRAS_AGENDA.antecedenciaMin * 60_000) return false
      return livreEm(inicio, await ocupado(14))
    },
    async marcar({ inicio, nome, telefone, nota = '' }) {
      const fim = inicio + REGRAS_AGENDA.durMin * 60_000
      const ev = await api('POST', '/calendars/primary/events?conferenceDataVersion=1', {
        summary: `${nome.slice(0, 120) || 'Lead WhatsApp'} and The Elite Agency`,
        description: `Marcado pelo bot do WhatsApp (Elite Ecosystem).\nTelefone: ${telefone}${nota ? `\n${nota.slice(0, 500)}` : ''}`,
        start: { dateTime: new Date(inicio).toISOString(), timeZone: TZ },
        end: { dateTime: new Date(fim).toISOString(), timeZone: TZ },
        conferenceData: { createRequest: { requestId: randomBytes(8).toString('hex'), conferenceSolutionKey: { type: 'hangoutsMeet' } } },
        reminders: { useDefault: true },
      })
      const entradas = (ev.conferenceData as { entryPoints?: Array<{ entryPointType?: string; uri?: string }> } | undefined)?.entryPoints ?? []
      const meet = typeof ev.hangoutLink === 'string' ? ev.hangoutLink : (entradas.find((e) => e.entryPointType === 'video')?.uri ?? '')
      return { id: String(ev.id ?? ''), link: String(ev.htmlLink ?? ''), meet: /^https:\/\/meet\.google\.com\//.test(meet) ? meet : '' }
    },
    esperaLogin: () => login,
  }
}
