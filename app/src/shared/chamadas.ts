/** Agência → Chamadas: notas do Gemini de cada Meet, analisadas e ligadas ao contacto certo do CRM. */

import type { GravacaoInfo } from './gravador'

export type TipoContacto = 'cliente' | 'lead'

export interface ContactoCrm {
  tipo: TipoContacto
  id: string
  nome: string
  empresa: string | null
  email: string | null
}

export interface AnaliseChamada {
  resumo: string
  objecoes: string[]
  sinais: string[]
  melhorar: string[]
  nota: number
  proximoPasso: string
  proximoPassoEm: string | null
  mensagem: string
}

/** Estado do negócio depois da chamada. */
export type FechoChamada = 'fechado' | 'nao_fechado' | 'por_fechar'
export const FECHOS: readonly FechoChamada[] = ['fechado', 'nao_fechado', 'por_fechar']

export interface Chamada {
  id: number
  docId: string
  meet: string | null
  inicio: string
  titulo: string
  duracaoMin: number | null
  notas: string
  analise: AnaliseChamada | null
  erroAnalise: string | null
  contacto: ContactoCrm | null
  /** Nome e email do convidado tirados do Calendar (mesmo sem contacto no CRM). */
  convidado: { nome: string | null; email: string | null } | null
  noCrm: boolean
  fecho: FechoChamada
  /** gemini: Notas do Gemini do Drive; gravador: gravada na própria app (vídeo + transcrição Gui/Cliente). */
  origem: 'gemini' | 'gravador'
  gravacao: GravacaoInfo | null
}

export interface EstadoChamadas {
  configurada: boolean
  ligada: boolean
  conta: string | null
  ultimaVez: string | null
  aImportar: boolean
  total: number
}

export type EventoChamadas =
  | { tipo: 'progresso'; feitas: number; total: number }
  | { tipo: 'fim'; novas: number; erro?: string }
  | { tipo: 'gravacao'; id: number }

export interface ApiChamadas {
  chamadas: {
    estado(): Promise<EstadoChamadas>
    ligar(): Promise<EstadoChamadas>
    desligar(): Promise<EstadoChamadas>
    atualizar(): Promise<{ novas: number }>
    listar(): Promise<Chamada[]>
    analisar(id: number): Promise<Chamada>
    procurarContactos(texto: string): Promise<ContactoCrm[]>
    definirContacto(id: number, contacto: ContactoCrm | null): Promise<Chamada>
    guardarNoCrm(id: number): Promise<Chamada>
    definirFecho(id: number, fecho: FechoChamada): Promise<Chamada>
    aoEvento(cb: (e: EventoChamadas) => void): () => void
  }
}
