// Cliente WhatsApp Web (whatsapp-web.js 1.34.8, com o patch em app/patches) para o número do Gui, ligado como
// dispositivo pelo QR. Corre o Brave sem janela com perfil próprio; a sessão fica em userData/whatsapp/session.
// Não é uma API oficial: volumes baixos (ver ronda.ts). O módulo carrega-se só quando se liga, para a app
// arrancar mesmo sem ele instalado.
import { existsSync } from 'node:fs'
import { normTelefone } from './telefone'
import type { ChatRecente, ClienteWa, EventoLigacao, FabricaCliente, MediaWa, MensagemHistorico, MensagemWa } from './tipos'

export const BRAVE = process.env['ELITE_BROWSER'] ?? 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'
/** Notas de voz e áudios: transcritos neste PC para o bot conseguir responder. */
export const VOZ = new Set(['ptt', 'audio'])
/** Tipos que uma pessoa envia. O resto (e2e_notification, call_log, gp2, revoked…) ignora-se. */
export const TIPOS_PESSOA = new Set(['chat', 'ptt', 'audio', 'image', 'video', 'document', 'location', 'vcard', 'multi_vcard', 'sticker'])
const ARRANQUE_MS = 120_000
const MAX_TENTATIVAS = 3

// Só a parte do whatsapp-web.js que se usa, escrita à mão: os tipos do pacote arrastam os do Puppeteer.
interface IdWa {
  _serialized: string
  user?: string
}
interface MsgBruta {
  id?: IdWa
  from: string
  to: string
  fromMe: boolean
  type: string
  body?: string
  timestamp?: number
  isStatus?: boolean
  getContact(): Promise<{ isMyContact?: boolean; pushname?: string; name?: string } | null>
  downloadMedia(): Promise<MediaWa | null | undefined>
}
interface ChatBruto {
  id?: IdWa
  name: string
  isGroup: boolean
  unreadCount: number
  fetchMessages(o: { limit: number }): Promise<MsgBruta[]>
  getContact(): Promise<{ isMyContact?: boolean } | null>
  sendStateTyping(): Promise<void>
  clearState(): Promise<void>
}
interface ClienteBruto {
  info?: { wid?: IdWa }
  on(ev: string, f: (...a: never[]) => void): void
  initialize(): Promise<void>
  destroy(): Promise<void>
  logout(): Promise<void>
  getChats(): Promise<ChatBruto[]>
  getChatById(id: string): Promise<ChatBruto>
  getNumberId(n: string): Promise<IdWa | null>
  getContactLidAndPhone(ids: string[]): Promise<Array<{ lid?: string; pn?: string }>>
  sendMessage(id: string, texto: string): Promise<{ id?: IdWa } | null>
}
interface ModuloWa {
  Client: new (o: Record<string, unknown>) => ClienteBruto
  LocalAuth: new (o: { dataPath: string }) => unknown
}

const dormir = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const erroDe = (e: unknown): string => (e instanceof Error ? e.message : String(e))

export interface OpcoesClienteReal {
  pastaSessao: string
  browser?: string
  /** Carrega o whatsapp-web.js (nos testes, um falso). */
  carregar?: () => Promise<unknown>
  carregarQr?: () => Promise<{ toDataURL(t: string, o: Record<string, unknown>): Promise<string> }>
}

export function fabricaClienteReal(o: OpcoesClienteReal): FabricaCliente {
  return ({ log, aoEstado, aoMensagem }) => criarClienteReal(o, log, aoEstado, aoMensagem)
}

function criarClienteReal(o: OpcoesClienteReal, log: (m: string) => void, aoEstado: (e: EventoLigacao) => void, aoMensagem: (m: MensagemWa) => void | Promise<void>): ClienteWa {
  let cliente: ClienteBruto | null = null
  let estado: EventoLigacao['status'] = 'off'
  let qr = ''
  let eu = ''
  let prontoEm = Date.now()
  /** Sobe a cada arranque/paragem: eventos de um cliente antigo não mexem no estado do novo. */
  let geracao = 0
  let tentativas = 0
  /** Ids das mensagens que este módulo enviou, para distinguir as do Gui. */
  const idsBot = new Set<string>()
  /** Textos a sair agora: o message_create pode chegar antes de o sendMessage acabar. */
  const aEnviar = new Set<string>()

  const mudar = (s: EventoLigacao['status'], extra: Partial<EventoLigacao> = {}): void => {
    estado = s
    aoEstado({ status: s, qr: s === 'qr' ? qr : '', me: eu, ...extra })
  }

  /** Telefone do outro lado. Conversas novas usam ids "@lid", que não são números: resolvem-se pelo WhatsApp. */
  async function telefoneDe(msg: MsgBruta): Promise<string | null> {
    const chatId = msg.fromMe ? msg.to : msg.from
    if (/@c\.us$/.test(chatId)) return normTelefone(chatId.replace(/@.*/, ''))
    if (!/@lid$/.test(chatId) || !cliente) return null
    try {
      const [r] = await cliente.getContactLidAndPhone([chatId])
      return r?.pn && /@c\.us$/.test(r.pn) ? normTelefone(r.pn.replace(/@.*/, '')) : null
    } catch {
      return null
    }
  }

  async function tratar(msg: MsgBruta, o2: { atrasada?: boolean } = {}): Promise<void> {
    try {
      // Mensagens de sistema (cifra, chamadas, grupos, apagadas…) não são conversa.
      if (!TIPOS_PESSOA.has(msg.type)) return
      // O histórico sincronizado logo a seguir a ligar é notícia velha (as por ler chegam pelo recuperar()).
      if (!o2.atrasada && !msg.fromMe && (msg.timestamp ?? 0) * 1000 < prontoEm - 60_000) return
      const chatId = msg.fromMe ? msg.to : msg.from
      const isGroup = /@g\.us$/.test(chatId)
      const isStatus = chatId === 'status@broadcast' || Boolean(msg.isStatus)
      const phone = isGroup || isStatus ? null : await telefoneDe(msg)
      let isMyContact = false
      let name = ''
      if (!msg.fromMe && !isGroup && !isStatus) {
        try {
          const c = await msg.getContact()
          isMyContact = Boolean(c?.isMyContact)
          name = String(c?.pushname || c?.name || '').slice(0, 200)
        } catch {
          /* contacto desconhecido */
        }
      }
      const id = msg.id?._serialized
      await aoMensagem({
        id,
        chatId,
        phone,
        fromMe: Boolean(msg.fromMe),
        byBot: (id ? idsBot.has(id) : false) || (msg.fromMe && aEnviar.has(String(msg.body ?? '').trim())),
        isGroup,
        isStatus,
        isMyContact,
        type: msg.type,
        download: VOZ.has(msg.type) && !msg.fromMe ? () => msg.downloadMedia() : null,
        body: String(msg.body ?? '').slice(0, 8000),
        at: (msg.timestamp ?? Date.now() / 1000) * 1000,
        name,
      })
    } catch (e) {
      log(`WhatsApp: mensagem ignorada (${erroDe(e)})`)
    }
  }

  /** Mensagens que chegaram com o PC desligado: privadas, por ler, última do outro lado e com menos de 24 h. */
  async function recuperar(): Promise<void> {
    if (!cliente || estado !== 'ready') return
    try {
      for (const chat of (await cliente.getChats()).slice(0, 500)) {
        if (chat.isGroup || !chat.unreadCount) continue
        const msgs = await chat.fetchMessages({ limit: Math.min(chat.unreadCount, 5) })
        const ultima = msgs[msgs.length - 1]
        if (!ultima || ultima.fromMe || Date.now() - (ultima.timestamp ?? 0) * 1000 > 24 * 3600_000) continue
        for (const m of msgs) if (!m.fromMe) await tratar(m, { atrasada: true })
      }
    } catch (e) {
      log(`WhatsApp: não consegui ler as mensagens por ler (${erroDe(e)})`)
    }
  }

  function pronto(): ClienteBruto {
    if (!cliente || estado !== 'ready') throw new Error('O WhatsApp não está ligado. Liga-o e lê o código QR com o telemóvel.')
    return cliente
  }

  async function iniciar(): Promise<void> {
    if (cliente) return
    const minha = ++geracao
    const minhaVez = (): boolean => minha === geracao
    mudar('starting')
    const browser = o.browser ?? BRAVE
    if (!existsSync(browser)) {
      mudar('error', { error: `Não encontrei o Brave em ${browser}. Instala o Brave ou define ELITE_BROWSER com o caminho do browser.` })
      return
    }
    let mod: ModuloWa
    try {
      const bruto = (await (o.carregar ?? (() => import('whatsapp-web.js')))()) as { default?: ModuloWa } & Partial<ModuloWa>
      mod = (bruto.Client ? bruto : bruto.default) as ModuloWa
      if (!mod?.Client) throw new Error('módulo sem Client')
    } catch (e) {
      mudar('error', { error: `O whatsapp-web.js não está instalado (${erroDe(e)}). Corre "npm install" na pasta app.` })
      return
    }
    if (!minhaVez()) return
    const c = new mod.Client({
      authStrategy: new mod.LocalAuth({ dataPath: o.pastaSessao }),
      puppeteer: { executablePath: browser, headless: true, args: ['--no-first-run', '--disable-gpu'] },
    })
    cliente = c
    // O WhatsApp Web às vezes nunca acaba de carregar (sem QR, sem pronto): recomeça passado este tempo.
    const vigia = setTimeout(() => {
      if (!minhaVez() || estado !== 'starting') return
      tentativas += 1
      log(`WhatsApp: não ligou em ${ARRANQUE_MS / 1000} s (tentativa ${tentativas}/${MAX_TENTATIVAS})`)
      geracao += 1
      cliente = null
      void c.destroy().catch(() => undefined)
      if (tentativas < MAX_TENTATIVAS) {
        mudar('starting', { error: `Não ligou à primeira; a tentar de novo (${tentativas + 1}/${MAX_TENTATIVAS})` })
        setTimeout(() => void iniciar(), 10_000).unref?.()
      } else {
        tentativas = 0
        mudar('error', { error: 'O WhatsApp Web não acabou de carregar. Desliga e liga outra vez.' })
      }
    }, ARRANQUE_MS)
    vigia.unref?.()
    c.on('loading_screen', (pct: never) => minhaVez() && log(`WhatsApp: a carregar ${String(pct)}%`))
    c.on('authenticated', () => minhaVez() && log('WhatsApp: sessão aceite'))
    c.on('qr', (texto: never) => {
      if (!minhaVez()) return
      void (async () => {
        try {
          const QR = await (o.carregarQr ?? (async () => (await import('qrcode')).default))()
          qr = await QR.toDataURL(String(texto), { margin: 1, width: 280 })
        } catch {
          qr = ''
        }
        if (minhaVez()) mudar('qr')
      })()
    })
    c.on('ready', () => {
      if (!minhaVez()) return
      clearTimeout(vigia)
      tentativas = 0
      prontoEm = Date.now()
      eu = c.info?.wid?.user ?? ''
      mudar('ready')
      log('WhatsApp: ligado')
      setTimeout(() => void recuperar(), 15_000).unref?.()
    })
    c.on('auth_failure', (m: never) => {
      if (!minhaVez()) return
      clearTimeout(vigia)
      mudar('error', { error: `Falha na autenticação (${String(m)}). Desliga com "terminar sessão" e lê o QR outra vez.` })
    })
    c.on('disconnected', (motivo: never) => {
      if (!minhaVez()) return
      clearTimeout(vigia)
      log(`WhatsApp: desligado (${String(motivo)})`)
      geracao += 1
      cliente = null
      mudar('off', { error: String(motivo) === 'LOGOUT' ? 'Sessão terminada no telemóvel: liga outra vez com o QR.' : String(motivo ?? '') })
      void c.destroy().catch(() => undefined)
    })
    // message_create chega para as mensagens recebidas e para todas as enviadas deste número (bot ou Gui).
    c.on('message_create', (msg: never) => {
      if (minhaVez()) void tratar(msg as MsgBruta)
    })
    try {
      await c.initialize()
    } catch (e) {
      if (!minhaVez()) return
      clearTimeout(vigia)
      cliente = null
      mudar('error', { error: `O WhatsApp não arrancou (${erroDe(e)}). Tenta desligar e ligar outra vez.` })
    }
  }

  async function parar(o2: { logout?: boolean } = {}): Promise<void> {
    const c = cliente
    cliente = null
    geracao += 1
    tentativas = 0
    mudar('off')
    if (c) {
      if (o2.logout) await c.logout().catch(() => undefined)
      await c.destroy().catch(() => undefined)
    }
  }

  /** Todos os ids que o WhatsApp pode usar para este número: o do telefone ("…@c.us") e o "@lid" mais recente. */
  async function idsDe(phone: string): Promise<{ wid: string | null; lid: string | null }> {
    const c = pronto()
    const wid = (await c.getNumberId(phone).catch(() => null))?._serialized ?? null
    let lid: string | null = null
    try {
      const [r] = await c.getContactLidAndPhone([wid ?? `${phone}@c.us`])
      lid = r?.lid && /@lid$/.test(r.lid) ? r.lid : null
    } catch {
      /* contas antigas: sem lid */
    }
    return { wid, lid }
  }

  async function historico(phone: string, limite = 20): Promise<{ onWhatsapp: boolean; messages: MensagemHistorico[] }> {
    const lim = Math.max(1, Math.min(50, limite))
    const { wid, lid } = await idsDe(phone)
    const vistos = new Set<string>()
    const messages: MensagemHistorico[] = []
    for (const id of [wid, lid, `${phone}@c.us`]) {
      if (!id || vistos.has(id)) continue
      vistos.add(id)
      try {
        const chat = await pronto().getChatById(id)
        for (const m of await chat.fetchMessages({ limit: lim })) {
          const chave = m.id?._serialized ?? `${m.timestamp}:${m.body}`
          if (vistos.has(chave) || !TIPOS_PESSOA.has(m.type)) continue
          vistos.add(chave)
          messages.push({ id: m.id?._serialized, fromMe: Boolean(m.fromMe), body: String(m.body ?? '').slice(0, 4000), type: m.type, at: (m.timestamp ?? 0) * 1000, download: VOZ.has(m.type) && !m.fromMe ? () => m.downloadMedia() : null })
        }
      } catch {
        /* não há conversa com este id */
      }
    }
    messages.sort((a, b) => a.at - b.at)
    return { onWhatsapp: Boolean(wid || lid || messages.length), messages: messages.slice(-lim) }
  }

  async function recentes(horas = 8): Promise<ChatRecente[]> {
    const c = pronto()
    const out: ChatRecente[] = []
    for (const chat of (await c.getChats()).slice(0, 500)) {
      if (chat.isGroup) continue
      const msgs = await chat.fetchMessages({ limit: 6 }).catch(() => [] as MsgBruta[])
      const ultimaIn = [...msgs].reverse().find((m) => !m.fromMe && TIPOS_PESSOA.has(m.type))
      if (!ultimaIn || Date.now() - (ultimaIn.timestamp ?? 0) * 1000 > horas * 3600_000) continue
      const ultimaOut = [...msgs].reverse().find((m) => m.fromMe)
      let phone: string | null = null
      let isMyContact = false
      try {
        isMyContact = Boolean((await chat.getContact())?.isMyContact)
        const id = chat.id?._serialized ?? ''
        if (/@c\.us$/.test(id)) phone = normTelefone(id.replace(/@.*/, ''))
        else if (/@lid$/.test(id)) {
          const [r] = await c.getContactLidAndPhone([id])
          phone = r?.pn ? normTelefone(r.pn.replace(/@.*/, '')) : null
        }
      } catch {
        /* sem número */
      }
      out.push({ chatId: chat.id?._serialized ?? '', phone, name: String(chat.name ?? '').slice(0, 200), isMyContact, unread: chat.unreadCount, lastInAt: (ultimaIn.timestamp ?? 0) * 1000, lastInType: ultimaIn.type, lastOutAt: ultimaOut ? (ultimaOut.timestamp ?? 0) * 1000 : 0 })
    }
    return out
  }

  /** Envia como uma pessoa: "a escrever…" durante um tempo proporcional ao tamanho. */
  async function enviar(phone: string, texto: string): Promise<string> {
    const { wid, lid } = await idsDe(phone)
    const id = wid ?? lid
    if (!id) throw new Error('Este número não tem WhatsApp.')
    const c = pronto()
    try {
      const chat = await c.getChatById(id)
      await chat.sendStateTyping()
      await dormir(Math.min(12_000, 2500 + texto.length * 35))
      await chat.clearState().catch(() => undefined)
    } catch {
      /* o "a escrever…" é só aparência */
    }
    const chave = texto.trim()
    aEnviar.add(chave)
    let enviada: { id?: IdWa } | null
    try {
      enviada = await c.sendMessage(id, texto)
    } finally {
      setTimeout(() => aEnviar.delete(chave), 30_000).unref?.()
    }
    const sid = enviada?.id?._serialized ?? ''
    if (sid) idsBot.add(sid)
    if (idsBot.size > 2000) idsBot.delete(idsBot.values().next().value as string)
    return sid
  }

  return {
    iniciar,
    parar,
    enviar,
    historico,
    recentes,
    get estado() {
      return estado
    },
    get eu() {
      return eu
    },
  }
}
