// O que as partes do fluxo (entrada, ronda, API) partilham: o estado, o cliente, o registo e o envio.
import type { EventoWhatsapp, EntradaLog, SnapshotWhatsapp } from '../../shared/whatsapp'
import { carregarEstado, gravarEstado } from './estado'
import { telefoneBonito } from './telefone'
import type { AgendaWa, ClienteWa, ContactoWa, CrmWhatsapp, EscritorIA, EstadoFluxo, FabricaCliente, LerListas, MensagemWa, ProcurarMaps, RefCrm, Transcrever } from './tipos'

export interface DepsWhatsapp {
  /** userData/whatsapp/state.json */
  ficheiro: string
  ia: EscritorIA
  crm: CrmWhatsapp
  fabricaCliente: FabricaCliente
  log?: (m: string) => void
  emitir?: (e: EventoWhatsapp) => void
  notificar?: (titulo: string, corpo: string) => void
  agora?: () => number
  dormir?: (ms: number) => Promise<void>
  /** 0 ≤ x < 1; nos testes fixo, para os intervalos serem previsíveis. */
  aleatorio?: () => number
  tickMs?: number
  autoarranque?: boolean
  /** Junta mensagens seguidas antes de responder (as pessoas mandam 2-3 de seguida). */
  esperaMs?: number
  listas?: LerListas
  maps?: ProcurarMaps
  transcrever?: Transcrever | null
  agenda?: AgendaWa | null
  conhecimento?: () => string
}

export interface Nucleo {
  d: DepsWhatsapp
  state: EstadoFluxo
  waiting: Set<string>
  cliente: ClienteWa
  wa: SnapshotWhatsapp['wa']
  agora: () => number
  dormir: (ms: number) => Promise<void>
  log: (m: string) => void
  notificar: (titulo: string, corpo: string) => void
  conhecimento: () => string
  /** Número aleatório entre a e b. */
  entre: (a: number, b: number) => number
  ligado: () => boolean
  persistir: () => void
  contacto: (phone: string, semente?: Partial<ContactoWa>) => ContactoWa
  registar: (e: Omit<EntradaLog, 'at' | 'text'> & { text?: string }) => void
  passarAoGui: (phone: string, nome: string, motivo: string, texto: string) => void
  enviarTexto: (phone: string, nome: string, texto: string, tipo: string, ref?: RefCrm | null) => Promise<boolean>
  versao: () => number
}

const dormirReal = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export function criarNucleo(d: DepsWhatsapp, aoMensagem: (m: MensagemWa) => void | Promise<void>): Nucleo {
  const log = d.log ?? (() => undefined)
  const agora = d.agora ?? Date.now
  const aleatorio = d.aleatorio ?? Math.random
  const state = carregarEstado(d.ficheiro, log)
  const waiting = new Set(state.waiting)
  let versao = 0
  const emitir = (): void => {
    versao++
    d.emitir?.({ tipo: 'estado', versao })
  }

  const n: Nucleo = {
    d,
    state,
    waiting,
    wa: { status: 'off', qr: '', me: '', error: '' },
    agora,
    dormir: d.dormir ?? dormirReal,
    log,
    notificar: d.notificar ?? (() => undefined),
    conhecimento: d.conhecimento ?? (() => ''),
    entre: (a, b) => a + aleatorio() * (b - a),
    versao: () => versao,
    cliente: d.fabricaCliente({
      log,
      aoEstado: (s) => {
        n.wa = { status: s.status, qr: s.qr ?? '', me: s.me || n.wa.me, error: s.error ?? '' }
        emitir()
      },
      aoMensagem: (m) => aoMensagem(m),
    }),
    ligado: () => n.cliente.estado === 'ready',
    persistir() {
      state.waiting = [...waiting]
      try {
        gravarEstado(state, d.ficheiro)
      } catch (e) {
        log(`WhatsApp: não consegui gravar o estado (${e instanceof Error ? e.message : String(e)})`)
      }
      emitir()
    },
    contacto(phone, semente = {}) {
      const atual = state.contacts[phone]
      if (atual) return atual
      const c: ContactoWa = { nome: '', empresa: '', touches: [], lastOutAt: 0, lastInAt: 0, ...semente }
      state.contacts[phone] = c
      return c
    },
    registar(e) {
      state.log.unshift({ at: agora(), ...e, text: String(e.text ?? '').slice(0, 1000) })
      // o registo cresce entre gravações (ronda longa): corta já aqui também
      if (state.log.length > 1000) state.log.length = 1000
    },
    passarAoGui(phone, nome, motivo, texto) {
      state.handoffs.unshift({ id: `h${agora().toString(36)}${Math.floor(aleatorio() * 46656).toString(36)}`, at: agora(), phone, nome, motivo: String(motivo).slice(0, 500), text: String(texto ?? '').slice(0, 500) })
      if (state.handoffs.length > 200) state.handoffs.length = 200
      n.notificar('WhatsApp: passa ao Gui', `${nome || telefoneBonito(phone)}: ${motivo}`)
    },
    /** Envia (ou, em Ensaio, só mostra) uma mensagem e regista-a. */
    async enviarTexto(phone, nome, texto, tipo, ref) {
      if (state.config.ensaio) {
        n.registar({ dir: 'ensaio', phone, nome, text: texto, reason: `${tipo} (não enviada: modo Ensaio)` })
        return true
      }
      await n.cliente.enviar(phone, texto)
      const c = n.contacto(phone, { nome })
      c.lastOutAt = agora()
      if (ref) c.ref = ref
      n.registar({ dir: 'out', phone, nome, text: texto, reason: tipo })
      return true
    },
  }
  return n
}
