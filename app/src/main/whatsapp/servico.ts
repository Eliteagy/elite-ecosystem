// WhatsApp do Gui dentro da Ecosystem (antes era o Agent Floor que o tinha). Seguro por defeito: tudo começa
// desligado e em "Ensaio". Uma mensagem que o Gui escreva à mão numa conversa pausa o bot lá 48 h;
// "pára / remove-me" é opt-out para sempre. Ver shared/whatsapp.ts.
import type { ChatDiag, ConfigWhatsapp, SnapshotWhatsapp, VerificacaoNumero } from '../../shared/whatsapp'
import { limparConfig } from '../../shared/whatsapp'
import { criarEntrada } from './entrada'
import { decidirEntrada, dentroDeHoras } from './filtro'
import { criarNucleo, type DepsWhatsapp } from './nucleo'
import { proximaHora, rondaDevida } from './ronda'
import { criarRonda } from './ronda-correr'
import { normTelefone, telefoneBonito } from './telefone'
import type { MensagemWa } from './tipos'

export type { DepsWhatsapp } from './nucleo'

const diaLisboa = (t: number): string => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date(t))
const ERRO_DESLIGADO = 'O WhatsApp não está ligado. Liga-o e lê o código QR com o telemóvel (Dispositivos ligados).'
const ERRO_NUMERO = 'Número inválido: escreve o telefone com indicativo (ex.: +351 900 000 001).'
const ERRO_SEM_AGENDA = 'A agenda Google não está disponível nesta app.'

export function criarWhatsapp(d: DepsWhatsapp) {
  let entrada: ReturnType<typeof criarEntrada> | null = null
  const n = criarNucleo(d, (m: MensagemWa) => entrada?.aoMensagem(m))
  entrada = criarEntrada(n)
  const e = entrada
  const { ronda, correr } = criarRonda(n)
  let timer: ReturnType<typeof setInterval> | null = null
  const log = (x: unknown): void => n.log(`WhatsApp: ${x instanceof Error ? x.message : String(x)}`)

  function tick(): void {
    const t = n.agora()
    const cfg = n.state.config
    if (dentroDeHoras(cfg, t)) {
      for (const phone of [...n.waiting]) {
        n.waiting.delete(phone)
        void e.processar(phone, [{ phone, body: '', type: 'chat', at: n.state.contacts[phone]?.lastInAt || t, download: null }])
      }
    }
    if (!ronda.running && rondaDevida(cfg, n.state.round, t) && dentroDeHoras(cfg, t) && (cfg.ensaio || n.ligado())) void correr().catch(log)
  }

  function hoje(): SnapshotWhatsapp['today'] {
    const dia = diaLisboa(n.agora())
    const de = (dir: string): number => n.state.log.filter((x) => x.dir === dir && diaLisboa(x.at) === dia).length
    return { recebidas: de('in'), enviadas: de('out'), ensaio: de('ensaio'), erros: de('erro'), passar: n.state.handoffs.filter((h) => diaLisboa(h.at) === dia).length }
  }

  function snapshot(): SnapshotWhatsapp {
    const t = n.agora()
    const s = n.state
    return {
      config: { ...s.config, dias: [...s.config.dias], pesquisas: s.config.pesquisas.map((p) => ({ ...p })) },
      wa: { ...n.wa },
      round: { ...s.round, running: ronda.running, done: ronda.done, total: ronda.total, nextAt: s.config.ronda ? proximaHora(s.config, t) : 0 },
      today: hoje(),
      log: s.log.slice(0, 150).map((x) => ({ ...x, phone: x.phone ? telefoneBonito(x.phone) : '', raw: x.phone ?? '' })),
      handoffs: s.handoffs.slice(0, 30).map((h) => ({ ...h, phone: telefoneBonito(h.phone), raw: h.phone })),
      paused: Object.entries(s.contacts)
        .filter(([, c]) => (c.pausedUntil ?? 0) > t)
        .slice(0, 200)
        .map(([phone, c]) => ({ phone, nome: c.nome, until: c.pausedUntil ?? 0 })),
      contactos: Object.keys(s.contacts).length,
      optOuts: Object.values(s.contacts).filter((c) => c.optOut).length,
      pool: s.pool.length,
      agenda: d.agenda ? d.agenda.estado() : null,
      version: n.versao(),
    }
  }

  function config(body: unknown): SnapshotWhatsapp {
    const out = limparConfig(body, n.state.config)
    if ('erro' in out) throw new Error(out.erro)
    const antes = n.state.config
    n.state.config = out.config
    if (out.config.ronda && !antes.ronda) n.state.round.enabledAt = n.agora()
    if (out.config.hora !== antes.hora) n.state.round.enabledAt = n.agora()
    n.persistir()
    if (out.config.ligado && !antes.ligado) void n.cliente.iniciar().catch(log)
    if (!out.config.ligado && antes.ligado) void n.cliente.parar().catch(log)
    return snapshot()
  }

  /** Só dígitos (o ecrã manda o "raw" do snapshot). */
  const digitos = (bruto: unknown): string => {
    const p = String(bruto ?? '').slice(0, 40).replace(/\D/g, '')
    if (p.length < 8 || p.length > 15) throw new Error(ERRO_NUMERO)
    return p
  }
  const numero = (bruto: unknown): string => {
    const p = normTelefone(bruto)
    if (!p) throw new Error(ERRO_NUMERO)
    return p
  }

  function pausarConversa(bruto: unknown, horas: unknown = 48): SnapshotWhatsapp {
    const phone = digitos(bruto)
    const h = Math.max(0, Math.min(24 * 30, Number(horas) || 0))
    n.contacto(phone).pausedUntil = h ? n.agora() + h * 3600_000 : 0
    n.persistir()
    return snapshot()
  }

  async function diag(horas: unknown = 8): Promise<ChatDiag[]> {
    if (!n.ligado()) throw new Error(ERRO_DESLIGADO)
    const h = Math.max(1, Math.min(72, Number(horas) || 8))
    const chats = (await n.cliente.recentes(h)).slice(0, 200)
    const out: ChatDiag[] = []
    for (const ch of chats) {
      const crm = ch.phone ? await d.crm.porTelefone(ch.phone).catch(() => null) : null
      const c = ch.phone ? n.state.contacts[ch.phone] : undefined
      const dec = ch.phone
        ? decidirEntrada({ msg: { isGroup: false, isStatus: false, isMyContact: ch.isMyContact, type: ch.lastInType, body: '' }, crm, contacto: c, config: n.state.config, agora: n.agora() })
        : { action: 'ignore', reason: 'id @lid sem número' }
      out.push({
        nome: crm?.nome || ch.name || '',
        phone: ch.phone ? telefoneBonito(ch.phone) : ch.chatId,
        crm: crm ? `${crm.kind} ${crm.status || crm.estado}` : null,
        gravado: ch.isMyContact,
        porLer: ch.unread,
        recebidaEm: ch.lastInAt,
        respondida: ch.lastOutAt > ch.lastInAt,
        decisao: dec.action,
        motivo: dec.reason,
        bot: n.state.log.some((x) => x.phone === ch.phone),
      })
    }
    return out.sort((a, b) => b.recebidaEm - a.recebidaEm)
  }

  async function verificar(bruto: unknown): Promise<VerificacaoNumero> {
    const phone = numero(bruto)
    if (!n.ligado()) throw new Error(ERRO_DESLIGADO)
    const h = await n.cliente.historico(phone, 30)
    const ultima = h.messages[h.messages.length - 1]
    return { phone: telefoneBonito(phone), onWhatsapp: h.onWhatsapp, mensagens: h.messages.length, ultimaEm: ultima?.at ?? 0, ultimaMinha: Boolean(ultima?.fromMe) }
  }

  async function enviarManual(bruto: unknown, texto: unknown, nome: unknown = ''): Promise<{ phone: string }> {
    const phone = numero(bruto)
    const msg = String(texto ?? '').trim().slice(0, 2000)
    if (!msg) throw new Error('Mensagem vazia: escreve o texto a enviar.')
    if (!n.ligado()) throw new Error(ERRO_DESLIGADO)
    pausarConversa(phone, 48) // o Gui está agora nesta conversa: o bot não responde por cima dele
    await n.enviarTexto(phone, String(nome ?? '').slice(0, 200), msg, 'manual')
    n.persistir()
    return { phone: telefoneBonito(phone) }
  }

  /** Responde já à última mensagem por responder de um número, como se tivesse acabado de chegar. */
  async function responderAgora(bruto: unknown, dica: unknown = ''): Promise<SnapshotWhatsapp> {
    const phone = numero(bruto)
    if (!n.ligado()) throw new Error(ERRO_DESLIGADO)
    const h = await n.cliente.historico(phone, 20)
    const ultimaMinha = Math.max(0, ...h.messages.filter((m) => m.fromMe).map((m) => m.at))
    const porResponder = h.messages.filter((m) => !m.fromMe && m.at > ultimaMinha)
    if (!porResponder.length) throw new Error('Não há mensagens por responder neste número.')
    await e.processar(phone, porResponder.map((m) => ({ ...m, phone, isMyContact: false, download: m.download ?? null })), { dica: String(dica ?? '').slice(0, 500) })
    return snapshot()
  }

  function correrRonda(max?: unknown): SnapshotWhatsapp {
    if (ronda.running) throw new Error('A ronda já está a correr. Espera que acabe ou pára-a primeiro.')
    if (!n.state.config.ensaio && !n.ligado()) throw new Error('Liga o WhatsApp primeiro (ou usa o modo Ensaio).')
    const m = Math.round(Number(max))
    void correr({ manual: true, max: m >= 1 && m <= 50 ? m : Infinity }).catch(log)
    return snapshot()
  }

  /** "Pausar tudo": desliga todas as partes automáticas de uma vez. */
  function pausarTudo(): SnapshotWhatsapp {
    n.state.config = { ...n.state.config, respostas: false, ronda: false }
    ronda.cancel = true
    n.persistir()
    return snapshot()
  }

  const agenda = () => {
    if (!d.agenda) throw new Error(ERRO_SEM_AGENDA)
    return d.agenda
  }

  if (n.state.config.ligado) void n.cliente.iniciar().catch(log)
  if (d.autoarranque ?? true) {
    timer = setInterval(() => {
      try {
        tick()
      } catch (x) {
        log(x)
      }
    }, d.tickMs ?? 30_000)
    timer.unref?.()
  }

  return {
    snapshot,
    config,
    ligar: () => config({ ligado: true }),
    async desligar(logout: unknown): Promise<SnapshotWhatsapp> {
      config({ ligado: false })
      await n.cliente.parar({ logout: logout === true })
      return snapshot()
    },
    correrRonda,
    pararRonda(): SnapshotWhatsapp {
      ronda.cancel = true
      return snapshot()
    },
    pausarTudo,
    pausarConversa,
    optOut(bruto: unknown): SnapshotWhatsapp {
      n.contacto(digitos(bruto)).optOut = true
      n.persistir()
      return snapshot()
    },
    passagemFeita(id: unknown): SnapshotWhatsapp {
      n.state.handoffs = n.state.handoffs.filter((h) => h.id !== String(id ?? '').slice(0, 40))
      n.persistir()
      return snapshot()
    },
    diag,
    verificar,
    enviarManual,
    responderAgora,
    /** Conversa "Mensagem para mim": para o Cérebro. */
    mensagensProprias: (depoisDe: number) => e.proprias(depoisDe),
    async enviarProprio(texto: unknown): Promise<void> {
      const msg = String(texto ?? '').trim().slice(0, 4000)
      if (!msg) throw new Error('Mensagem vazia.')
      if (!n.ligado() || !n.cliente.eu) throw new Error(ERRO_DESLIGADO)
      await n.cliente.enviar(normTelefone(n.cliente.eu) ?? n.cliente.eu, msg)
    },
    async agendaCliente(c: unknown): Promise<SnapshotWhatsapp> {
      const o = (typeof c === 'object' && c !== null ? c : {}) as Record<string, unknown>
      await agenda().definirCliente({ clientId: o.clientId, clientSecret: o.clientSecret })
      n.persistir()
      return snapshot()
    },
    async agendaLigar(): Promise<SnapshotWhatsapp> {
      await agenda().ligar()
      n.persistir()
      // Avisa o ecrã quando o login Google acabar.
      void agenda().esperaLogin()?.then(() => n.persistir())
      return snapshot()
    },
    agendaDesligar(): SnapshotWhatsapp {
      agenda().desligar()
      n.persistir()
      return snapshot()
    },
    tick,
    aoMensagem: (m: MensagemWa) => e.aoMensagem(m),
    processar: e.processar,
    correr,
    async fechar(): Promise<void> {
      if (timer) clearInterval(timer)
      e.parar()
      await n.cliente.parar().catch(() => undefined)
      await d.crm.fechar?.().catch(() => undefined)
    },
  }
}

export type ServicoWhatsapp = ReturnType<typeof criarWhatsapp>

type Ipc = { handle(canal: string, f: (e: unknown, ...a: unknown[]) => unknown): void }

/** Partial<ConfigWhatsapp> vindo do ecrã: limparConfig valida cada campo. */
const cfgDe = (c: unknown): Partial<ConfigWhatsapp> => (typeof c === 'object' && c !== null ? (c as Partial<ConfigWhatsapp>) : {})

export function registarWhatsapp(ipc: Ipc, w: ServicoWhatsapp): void {
  ipc.handle('whatsapp:estado', () => w.snapshot())
  ipc.handle('whatsapp:config', (_e, c) => w.config(cfgDe(c)))
  ipc.handle('whatsapp:ligar', () => w.ligar())
  ipc.handle('whatsapp:desligar', (_e, logout) => w.desligar(logout === true))
  ipc.handle('whatsapp:correrRonda', (_e, max) => w.correrRonda(max))
  ipc.handle('whatsapp:pararRonda', () => w.pararRonda())
  ipc.handle('whatsapp:pausarTudo', () => w.pausarTudo())
  ipc.handle('whatsapp:pausarConversa', (_e, p, h) => w.pausarConversa(p, h))
  ipc.handle('whatsapp:optOut', (_e, p) => w.optOut(p))
  ipc.handle('whatsapp:passagemFeita', (_e, id) => w.passagemFeita(id))
  ipc.handle('whatsapp:diag', (_e, h) => w.diag(h))
  ipc.handle('whatsapp:verificar', (_e, p) => w.verificar(p))
  ipc.handle('whatsapp:enviarManual', (_e, p, t, nome) => w.enviarManual(p, t, nome))
  ipc.handle('whatsapp:responderAgora', (_e, p, dica) => w.responderAgora(p, dica))
  ipc.handle('whatsapp:agendaCliente', (_e, c) => w.agendaCliente(c))
  ipc.handle('whatsapp:agendaLigar', () => w.agendaLigar())
  ipc.handle('whatsapp:agendaDesligar', () => w.agendaDesligar())
}
