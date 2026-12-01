// Elite Ecosystem → Agência → Verificar emails (Reacher, check-if-email-exists, a correr no Docker deste PC).

export type EstadoEmail = 'safe' | 'risky' | 'invalid' | 'unknown'

export const NOME_ESTADO_EMAIL: Record<EstadoEmail, string> = {
  safe: 'Seguro',
  risky: 'Arriscado',
  invalid: 'Inválido',
  unknown: 'Desconhecido',
}

export interface ResultadoEmail {
  email: string
  estado: EstadoEmail
  /** Porquê: "caixa cheia", "aceita tudo (catch-all)", "descartável", "genérico (info@)", "não existe"… */
  motivos: string[]
  dominio: string
  verificadoEm: string
}

export interface EstadoVerificador {
  docker: boolean
  aCorrer: boolean
  porta25: boolean | null
  erro: string | null
}

export type EventoEmails =
  | { tipo: 'progresso'; feitos: number; total: number; ultimo: ResultadoEmail | null }
  | { tipo: 'fim'; feitos: number; total: number; erro?: string }

export interface ApiEmails {
  emails: {
    estado(): Promise<EstadoVerificador>
    verificar(email: string): Promise<ResultadoEmail>
    lista(texto: string): Promise<{ total: number }>
    parar(): Promise<boolean>
    historico(): Promise<ResultadoEmail[]>
    exportar(): Promise<string | null>
    limpar(): Promise<boolean>
    aoEvento(cb: (e: EventoEmails) => void): () => void
  }
}

/** Emails de um texto qualquer (lista colada, CSV exportado do CRM): sem repetidos, minúsculas. */
export function extrairEmails(texto: string, max = 500): string[] {
  const vistos = new Set<string>()
  for (const m of texto.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}/g)) {
    const e = m[0].toLowerCase().replace(/\.+$/, '')
    if (e.length <= 254) vistos.add(e)
    if (vistos.size >= max) break
  }
  return [...vistos]
}
