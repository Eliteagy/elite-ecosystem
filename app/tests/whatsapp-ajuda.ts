// Falsos para os testes do WhatsApp: cliente, CRM, IA e relógio. Só números obviamente falsos (+351 900 …).
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CONFIG_PADRAO, type ConfigWhatsapp } from '../src/shared/whatsapp'
import { gravarEstado, limparEstado } from '../src/main/whatsapp/estado'
import { criarWhatsapp } from '../src/main/whatsapp/servico'
import type { ClienteWa, CrmWhatsapp, DadosRonda, EntradaCrm, MensagemHistorico, MensagemWa, RefCrm } from '../src/main/whatsapp/tipos'

/** Segunda-feira 14/12/2026, 11:00 em Lisboa (inverno: UTC+0). */
export const MANHA = Date.UTC(2026, 11, 14, 11, 0)
export const NOITE = Date.UTC(2026, 11, 14, 23, 0)
export const EU = '351900000009'
export const LEAD = '351900000001'

export const RESPOSTA_OK = { resposta: 'Olá! Tem 15 minutos amanhã às 11h para falarmos?', intencao: 'interesse', passarAoGui: false, motivo: '' }

export function msg(o: Partial<MensagemWa> = {}): MensagemWa {
  return { phone: LEAD, fromMe: false, byBot: false, isGroup: false, isStatus: false, isMyContact: false, type: 'chat', body: 'Olá, queria saber mais', at: MANHA, name: '', download: null, ...o }
}

export interface Montagem {
  w: ReturnType<typeof criarWhatsapp>
  ficheiro: string
  relogio: { t: number }
  enviados: Array<{ phone: string; texto: string }>
  prompts: string[]
  esperas: number[]
  crmChamadas: string[]
  cliente: ClienteWa & { estado: ClienteWa['estado'] }
}

export function montar(o: {
  config?: Partial<ConfigWhatsapp>
  crm?: Partial<CrmWhatsapp>
  porTelefone?: (t: string) => EntradaCrm | null
  ronda?: DadosRonda
  respostas?: unknown[]
  pedir?: (prompt: string) => Promise<unknown>
  historico?: MensagemHistorico[]
  agora?: number
  ligado?: boolean
  estadoExtra?: Record<string, unknown>
} = {}): Montagem {
  const pasta = mkdtempSync(join(tmpdir(), 'wa-'))
  const ficheiro = join(pasta, 'state.json')
  gravarEstado(limparEstado({ config: { ...CONFIG_PADRAO, ...o.config }, ...o.estadoExtra }), ficheiro)
  const relogio = { t: o.agora ?? MANHA }
  const enviados: Montagem['enviados'] = []
  const prompts: string[] = []
  const esperas: number[] = []
  const crmChamadas: string[] = []
  const respostas = [...(o.respostas ?? [])]
  const cliente = {
    estado: (o.ligado ?? true) ? 'ready' : 'off',
    eu: EU,
    iniciar: async () => undefined,
    parar: async () => undefined,
    enviar: async (phone: string, texto: string) => {
      enviados.push({ phone, texto })
      return `id${enviados.length}`
    },
    historico: async () => ({ onWhatsapp: true, messages: o.historico ?? [] }),
    recentes: async () => [],
  } as Montagem['cliente']
  const crm: CrmWhatsapp = {
    porTelefone: async (t) => (o.porTelefone ? o.porTelefone(t) : null),
    paraRonda: async () => o.ronda ?? { clientes: [], leads: [], chamadas: [] },
    criarCliente: async (c) => {
      crmChamadas.push(`criar ${c.status}`)
      return { kind: 'cliente', id: 'c-novo' }
    },
    avancar: async (ref: RefCrm | null | undefined, alvo) => {
      crmChamadas.push(`avancar ${ref?.id ?? '-'} ${alvo}`)
    },
    nota: async (ref) => {
      crmChamadas.push(`nota ${ref?.id ?? '-'}`)
    },
    ...o.crm,
  }
  const w = criarWhatsapp({
    ficheiro,
    ia: {
      pedir: async (p) => {
        prompts.push(p)
        if (o.pedir) return o.pedir(p)
        return respostas.length ? respostas.shift() : RESPOSTA_OK
      },
    },
    crm,
    fabricaCliente: () => cliente,
    agora: () => relogio.t,
    dormir: async (ms) => {
      esperas.push(ms)
    },
    aleatorio: () => 0,
    autoarranque: false,
  })
  return { w, ficheiro, relogio, enviados, prompts, esperas, crmChamadas, cliente }
}

export const leadCrm = (estado = 'contactado'): EntradaCrm => ({ kind: 'lead', id: 'l-1', nome: 'Lead Teste', empresa: 'Empresa Exemplo', estado, notas: null })
