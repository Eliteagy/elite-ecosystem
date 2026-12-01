import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { connect } from 'node:net'
import type Database from 'better-sqlite3'
import type { IpcMain } from 'electron'
import { extrairEmails, type EstadoEmail, type EstadoVerificador, type EventoEmails, type ResultadoEmail } from '../../shared/emails'

/**
 * Verificar se um email existe sem enviar nada: Reacher (check-if-email-exists, MIT) no Docker deste PC.
 * Só em 127.0.0.1, com um segredo no cabeçalho. Ritmo lento de propósito: centenas de verificações seguidas
 * a partir de um IP de casa podem pô-lo em listas negras.
 */

export const IMAGEM = 'reacherhq/backend:v0.11.11'
export const CONTENTOR = 'elite-reacher'
export const PORTA = 4341
const PAUSA_MS = 2500
const PAUSA_MESMO_DOMINIO_MS = 6000

type Docker = (args: string[], timeoutMs?: number) => Promise<{ code: number | null; out: string; err: string }>

export const dockerReal: Docker = (args, timeoutMs = 120_000) =>
  new Promise((ok) => {
    let out = ''
    let err = ''
    const f = spawn('docker', args, { shell: false, windowsHide: true })
    const t = setTimeout(() => f.kill(), timeoutMs)
    f.stdout.on('data', (d: Buffer) => (out += d.toString('utf8')))
    f.stderr.on('data', (d: Buffer) => (err += d.toString('utf8')))
    f.on('error', (e) => (clearTimeout(t), ok({ code: null, out, err: String(e) })))
    f.on('close', (code) => (clearTimeout(t), ok({ code, out, err })))
  })

/** A resposta do Reacher → estado + motivos em português. */
export function lerResposta(email: string, j: Record<string, unknown>): ResultadoEmail {
  const reach = String(j['is_reachable'] ?? 'unknown')
  const estado: EstadoEmail = reach === 'safe' || reach === 'risky' || reach === 'invalid' ? reach : 'unknown'
  const smtp = (j['smtp'] ?? {}) as Record<string, unknown>
  const misc = (j['misc'] ?? {}) as Record<string, unknown>
  const mx = (j['mx'] ?? {}) as Record<string, unknown>
  const sintaxe = (j['syntax'] ?? {}) as Record<string, unknown>
  const motivos: string[] = []
  if (sintaxe['is_valid_syntax'] === false) motivos.push('formato inválido')
  if (mx['accepts_mail'] === false) motivos.push('o domínio não recebe email')
  if (smtp['is_deliverable'] === false && mx['accepts_mail'] !== false) motivos.push('a caixa não existe')
  if (smtp['is_catch_all'] === true) motivos.push('o domínio aceita tudo (catch-all)')
  if (smtp['has_full_inbox'] === true) motivos.push('caixa cheia')
  if (smtp['is_disabled'] === true) motivos.push('caixa desativada')
  if (misc['is_disposable'] === true) motivos.push('email descartável')
  if (misc['is_role_account'] === true) motivos.push('email genérico (info@, geral@…)')
  if (estado === 'unknown' && !motivos.length) motivos.push('o servidor não respondeu claramente')
  return { email, estado, motivos, dominio: email.split('@')[1] ?? '', verificadoEm: new Date().toISOString() }
}

type Linha = { email: string; estado: EstadoEmail; motivos: string; verificado_em: string }

export class RepoEmails {
  constructor(private readonly db: Database.Database) {}
  guardar(r: ResultadoEmail): void {
    this.db
      .prepare('INSERT INTO email_check (email, estado, motivos, verificado_em) VALUES (?, ?, ?, ?) ON CONFLICT(email) DO UPDATE SET estado = excluded.estado, motivos = excluded.motivos, verificado_em = excluded.verificado_em')
      .run(r.email, r.estado, JSON.stringify(r.motivos), r.verificadoEm)
  }
  listar(): ResultadoEmail[] {
    return (this.db.prepare('SELECT * FROM email_check ORDER BY verificado_em DESC LIMIT 2000').all() as Linha[]).map((l) => ({
      email: l.email,
      estado: l.estado,
      motivos: JSON.parse(l.motivos) as string[],
      dominio: l.email.split('@')[1] ?? '',
      verificadoEm: l.verificado_em,
    }))
  }
  limpar(): void {
    this.db.prepare('DELETE FROM email_check').run()
  }
}

export function paraCsv(rs: ResultadoEmail[]): string {
  const q = (s: string): string => `"${s.replace(/"/g, '""')}"`
  return ['email;estado;motivos;verificado_em', ...rs.map((r) => [q(r.email), r.estado, q(r.motivos.join(', ')), r.verificadoEm].join(';'))].join('\r\n')
}

export interface DepsEmails {
  ipcMain: IpcMain
  db: Database.Database
  lerConfig: (c: string) => string | null
  gravarConfig: (c: string, v: string) => void
  emitir: (e: EventoEmails) => void
  guardarCsv: (nome: string, conteudo: string) => Promise<string | null>
  docker?: Docker
  fetcher?: typeof fetch
}

export function registarEmails(d: DepsEmails): void {
  const docker = d.docker ?? dockerReal
  const fetcher = d.fetcher ?? fetch
  const repo = new RepoEmails(d.db)
  let segredo = d.lerConfig('reacher_segredo')
  if (!segredo) {
    segredo = randomBytes(24).toString('hex')
    d.gravarConfig('reacher_segredo', segredo)
  }
  let parar = false
  let aCorrer = false

  const porta25 = (): Promise<boolean> =>
    new Promise((ok) => {
      const s = connect({ host: 'gmail-smtp-in.l.google.com', port: 25, timeout: 6000 })
      s.on('connect', () => (s.destroy(), ok(true)))
      s.on('timeout', () => (s.destroy(), ok(false)))
      s.on('error', () => ok(false))
    })

  const responde = async (): Promise<boolean> => {
    try {
      const r = await fetcher(`http://127.0.0.1:${PORTA}/`, { signal: AbortSignal.timeout(2000) })
      return r.status > 0
    } catch {
      return false
    }
  }

  /** Arranca o contentor (cria-o na primeira vez). Idempotente. */
  const garantir = async (): Promise<void> => {
    if (await responde()) return
    const info = await docker(['info', '--format', '{{.ServerVersion}}'], 20_000)
    if (info.code !== 0) throw new Error('O Docker Desktop não está a correr. Abre-o e tenta outra vez.')
    const existe = await docker(['ps', '-a', '--filter', `name=^/${CONTENTOR}$`, '--format', '{{.Names}}'])
    if (existe.out.trim() === CONTENTOR) {
      await docker(['start', CONTENTOR])
    } else {
      const r = await docker(
        [
          'run', '-d', '--name', CONTENTOR, '--restart', 'unless-stopped',
          '-p', `127.0.0.1:${PORTA}:8080`,
          '-e', 'RCH__HTTP_HOST=0.0.0.0',
          '-e', `RCH__HEADER_SECRET=${segredo}`,
          '-e', 'RCH__HELLO_NAME=eliteagency.digital',
          '-e', 'RCH__FROM_EMAIL=verificar@eliteagency.digital',
          '-e', 'RCH__SMTP_TIMEOUT=30',
          IMAGEM,
        ],
        600_000,
      )
      if (r.code !== 0) throw new Error(`Não consegui arrancar o verificador: ${r.err.slice(-200)}`)
    }
    for (let i = 0; i < 30; i++) {
      if (await responde()) return
      await new Promise((ok) => setTimeout(ok, 1000))
    }
    throw new Error('O verificador não arrancou a tempo.')
  }

  const verificarUm = async (email: string): Promise<ResultadoEmail> => {
    const e = email.trim().toLowerCase()
    if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i.test(e)) throw new Error('Email inválido.')
    await garantir()
    const r = await fetcher(`http://127.0.0.1:${PORTA}/v0/check_email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-reacher-secret': segredo! },
      body: JSON.stringify({ to_email: e }),
      signal: AbortSignal.timeout(90_000),
    })
    if (!r.ok) throw new Error(`O verificador respondeu ${r.status}.`)
    const res = lerResposta(e, (await r.json()) as Record<string, unknown>)
    repo.guardar(res)
    return res
  }

  d.ipcMain.handle('emails:estado', async (): Promise<EstadoVerificador> => {
    const info = await docker(['info', '--format', '{{.ServerVersion}}'], 20_000)
    return { docker: info.code === 0, aCorrer: await responde(), porta25: await porta25(), erro: null }
  })
  d.ipcMain.handle('emails:verificar', (_e, email: unknown) => verificarUm(typeof email === 'string' ? email : ''))
  d.ipcMain.handle('emails:lista', (_e, texto: unknown) => {
    if (aCorrer) throw new Error('Já há uma lista a ser verificada.')
    const lista = extrairEmails(typeof texto === 'string' ? texto.slice(0, 2_000_000) : '')
    if (!lista.length) throw new Error('Não encontrei emails nesse texto.')
    aCorrer = true
    parar = false
    void (async () => {
      let feitos = 0
      const ultimoPorDominio = new Map<string, number>()
      let erro: string | undefined
      try {
        for (const e of lista) {
          if (parar) break
          const dom = e.split('@')[1] ?? ''
          const espera = (ultimoPorDominio.get(dom) ?? 0) + PAUSA_MESMO_DOMINIO_MS - Date.now()
          if (espera > 0) await new Promise((ok) => setTimeout(ok, espera))
          let r: ResultadoEmail | null = null
          try {
            r = await verificarUm(e)
          } catch (x) {
            r = { email: e, estado: 'unknown', motivos: [x instanceof Error ? x.message : String(x)], dominio: dom, verificadoEm: new Date().toISOString() }
            repo.guardar(r)
          }
          ultimoPorDominio.set(dom, Date.now())
          feitos++
          d.emitir({ tipo: 'progresso', feitos, total: lista.length, ultimo: r })
          await new Promise((ok) => setTimeout(ok, PAUSA_MS))
        }
      } catch (x) {
        erro = x instanceof Error ? x.message : String(x)
      } finally {
        aCorrer = false
        d.emitir({ tipo: 'fim', feitos, total: lista.length, ...(erro ? { erro } : parar ? { erro: 'Parado.' } : {}) })
      }
    })()
    return { total: lista.length }
  })
  d.ipcMain.handle('emails:parar', () => {
    parar = true
    return aCorrer
  })
  d.ipcMain.handle('emails:historico', () => repo.listar())
  d.ipcMain.handle('emails:exportar', () => d.guardarCsv(`emails-verificados-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + paraCsv(repo.listar())))
  d.ipcMain.handle('emails:limpar', () => {
    repo.limpar()
    return true
  })
}
