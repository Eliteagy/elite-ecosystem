import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { IpcMain } from 'electron'
import type { ConfigCerebro, EstadoCerebroUI, MapaCerebro, MensagemCerebro, OrigemCerebro } from '../../shared/cerebro'
import { SERVIDORES, type ServidorMcp } from '../agente/ferramentas'
import { lerMapa } from './mapa'
import { apagarInstinto, blocoMemoria, contarUso, gravarEstado, juntarInstinto, lerEstado, limitarTeto, registarMensagem, sessaoDoDia, usoHoje, type EstadoCerebro } from './memoria'
import { argsCerebro, correrReal, lerResposta, MAX_PERGUNTA, separarMemorias, sistemaCerebro, type CorrerProcesso } from './motor'
import type { PonteWhatsapp } from './whatsapp'

/**
 * Serviço do Cérebro: uma pergunta de cada vez (fila), da app ou do WhatsApp. Arranca com a Ecosystem,
 * por isso está ligado enquanto o PC estiver ligado.
 */

export interface OpcoesCerebro {
  pasta: string
  claudeBin: () => string | null
  /** Pasta da app (para o comando do MCP elite-ecosystem). */
  pastaApp: string
  pastasLeitura: string[]
  emitir: () => void
  /** memoria/cerebro.json da Elite: inventário das skills, agentes e MCP para o cérebro 3D. */
  ficheiroMapa?: string | null
  correr?: CorrerProcesso
  /** Conversa "Mensagem para mim" (módulo WhatsApp da Ecosystem). */
  ponte: PonteWhatsapp
  agora?: () => number
  intervaloWhatsappMs?: number
  /** Browser Obscura para ler a web (por defeito o instalado; null = sem Obscura). */
  obscura?: ServidorMcp | null
}

export interface Cerebro {
  estadoUI(): EstadoCerebroUI
  perguntar(texto: string, origem: OrigemCerebro): Promise<MensagemCerebro>
  config(c: Partial<ConfigCerebro>): EstadoCerebroUI
  apagarInstinto(id: string): EstadoCerebroUI
  novaConversa(): EstadoCerebroUI
  mapa(): MapaCerebro
  verificarWhatsapp(): Promise<void>
  parar(): void
}

const TIMEOUT_MS = 240_000
const idMsg = (agora: number): string => `m${agora.toString(36)}${Math.random().toString(36).slice(2, 6)}`

export function criarCerebro(o: OpcoesCerebro): Cerebro {
  const ficheiro = join(o.pasta, 'estado.json')
  const trabalho = join(o.pasta, 'trabalho')
  const ficheiroMcp = join(o.pasta, 'mcp.json')
  mkdirSync(trabalho, { recursive: true })
  const obscura = o.obscura === undefined ? SERVIDORES.obscura() : o.obscura
  writeFileSync(
    ficheiroMcp,
    JSON.stringify({
      mcpServers: {
        'elite-ecosystem': { command: 'node', args: [join(o.pastaApp, 'node_modules', 'tsx', 'dist', 'cli.mjs'), join(o.pastaApp, 'mcp', 'server.ts')] },
        ...(obscura ? { obscura } : {}),
      },
    }),
  )
  const agora = o.agora ?? Date.now
  const correr = o.correr ?? correrReal
  const ponte = o.ponte
  const e: EstadoCerebro = lerEstado(ficheiro)
  let aPensar = false
  let fila: Promise<unknown> = Promise.resolve()
  const wa = { ligado: false, erro: null as string | null, ultimaVerificacao: 0 }
  const gravar = (): void => {
    gravarEstado(ficheiro, e)
    o.emitir()
  }

  const estadoUI = (): EstadoCerebroUI => ({
    config: { ...e.config },
    usoHoje: usoHoje(e, agora()),
    aPensar,
    whatsapp: { ...wa },
    instintos: [...e.instintos].sort((a, b) => b.confianca - a.confianca || b.vistoEm - a.vistoEm),
    resumos: [...e.resumos].reverse(),
    conversa: e.conversa.slice(-120),
  })

  async function responder(texto: string, origem: OrigemCerebro): Promise<MensagemCerebro> {
    const t0 = agora()
    const falha = (msg: string): MensagemCerebro => {
      const m: MensagemCerebro = { id: idMsg(agora()), de: 'cerebro', origem, texto: msg, em: agora(), erro: true }
      registarMensagem(e, m)
      return m
    }
    if (usoHoje(e, t0) >= e.config.teto) return falha(`Cheguei ao teto de hoje (${e.config.teto} mensagens). Sobe-o em IAs > Cérebro ou espera por amanhã.`)
    const bin = o.claudeBin()
    if (!bin) return falha('Não encontrei o Claude Code neste PC.')
    contarUso(e, t0)
    let sessao = sessaoDoDia(e, t0)
    const pedido = (s: string | null): string[] =>
      argsCerebro({ ficheiroMcp, sistema: sistemaCerebro(blocoMemoria(e), new Date(t0), origem, !!obscura), modelo: e.config.modelo, sessao: s, pastasLeitura: o.pastasLeitura, obscura: !!obscura })
    let r = await correr(bin, pedido(sessao), { cwd: trabalho, input: texto, timeoutMs: TIMEOUT_MS })
    let lido = lerResposta(r.stdout, r.stderr)
    // A sessão do dia pode ter sido apagada pelo Claude Code: recomeça sem ela, uma vez.
    if (lido.erro && sessao && !r.expirou && /session|sess[ãa]o|resume/i.test(`${lido.erro} ${r.stderr}`)) {
      sessao = null
      r = await correr(bin, pedido(null), { cwd: trabalho, input: texto, timeoutMs: TIMEOUT_MS })
      lido = lerResposta(r.stdout, r.stderr)
    }
    if (r.erroSpawn) return falha(r.erroSpawn === 'ENOENT' ? 'Não encontrei o Claude Code neste PC.' : `Não consegui arrancar o Claude: ${r.erroSpawn}`)
    if (r.expirou) return falha('Demorou mais de 4 minutos e parei. Tenta um pedido mais pequeno.')
    if (lido.erro) return falha(lido.erro)
    if (lido.sessao) e.sessao = { dia: e.sessao.dia, id: lido.sessao }
    const { resposta, memorias } = separarMemorias(lido.texto)
    for (const m of memorias) juntarInstinto(e, m, agora())
    const m: MensagemCerebro = { id: idMsg(agora()), de: 'cerebro', origem, texto: resposta || '(sem texto)', em: agora(), ms: agora() - t0, ferramentas: Math.max(0, lido.turnos - 1) }
    registarMensagem(e, m)
    return m
  }

  function perguntar(texto: string, origem: OrigemCerebro): Promise<MensagemCerebro> {
    const limpo = String(texto ?? '').trim().slice(0, MAX_PERGUNTA)
    if (!limpo) return Promise.reject(new Error('Escreve uma pergunta.'))
    registarMensagem(e, { id: idMsg(agora()), de: 'gui', origem, texto: limpo, em: agora() })
    gravar()
    const vez = fila.then(async () => {
      aPensar = true
      o.emitir()
      try {
        return await responder(limpo, origem)
      } finally {
        aPensar = false
        gravar()
      }
    })
    fila = vez.catch(() => undefined)
    return vez
  }

  let aVerificar = false
  async function verificarWhatsapp(): Promise<void> {
    if (!e.config.whatsapp || aVerificar) return
    aVerificar = true
    try {
      // Na primeira vez só se olha para a frente: mensagens antigas da conversa não são pedidos.
      if (!e.ultimoWhatsapp) {
        e.ultimoWhatsapp = agora()
        gravar()
      }
      const r = await ponte.ler(e.ultimoWhatsapp)
      const mudou = wa.ligado !== r.ligado || wa.erro !== r.erro
      wa.ligado = r.ligado
      wa.erro = r.erro
      wa.ultimaVerificacao = agora()
      if (mudou) o.emitir()
      for (const msg of r.mensagens) {
        e.ultimoWhatsapp = Math.max(e.ultimoWhatsapp, msg.at)
        gravar()
        if (!msg.texto) {
          await ponte.enviar('Cérebro: por agora só leio mensagens de texto.').catch(() => undefined)
          continue
        }
        const resp = await perguntar(msg.texto, 'whatsapp')
        await ponte.enviar(`Cérebro: ${resp.texto}`).catch((x: unknown) => {
          wa.erro = `Não consegui responder no WhatsApp: ${x instanceof Error ? x.message : String(x)}`
          o.emitir()
        })
      }
    } finally {
      aVerificar = false
    }
  }

  const timer = setInterval(() => void verificarWhatsapp(), o.intervaloWhatsappMs ?? 5_000)
  timer.unref?.()

  return {
    estadoUI,
    perguntar,
    verificarWhatsapp,
    config(c) {
      if (typeof c.whatsapp === 'boolean') {
        // Voltar a ligar não deve responder ao que se escreveu enquanto esteve desligado.
        if (c.whatsapp && !e.config.whatsapp) e.ultimoWhatsapp = agora()
        e.config.whatsapp = c.whatsapp
      }
      if (c.teto !== undefined) e.config.teto = limitarTeto(c.teto)
      if (c.modelo === 'sonnet' || c.modelo === 'opus') e.config.modelo = c.modelo
      gravar()
      return estadoUI()
    },
    apagarInstinto(id) {
      apagarInstinto(e, String(id))
      gravar()
      return estadoUI()
    },
    mapa() {
      return lerMapa(o.ficheiroMapa ?? null, e.instintos)
    },
    novaConversa() {
      e.sessao = { dia: e.sessao.dia, id: null }
      gravar()
      return estadoUI()
    },
    parar() {
      clearInterval(timer)
    },
  }
}

export function registarCerebro(ipcMain: IpcMain, c: Cerebro): void {
  ipcMain.handle('cerebro:estado', () => c.estadoUI())
  ipcMain.handle('cerebro:perguntar', (_e, texto: unknown) => c.perguntar(typeof texto === 'string' ? texto : '', 'app'))
  ipcMain.handle('cerebro:config', (_e, cfg: unknown) => c.config(typeof cfg === 'object' && cfg !== null ? (cfg as Partial<ConfigCerebro>) : {}))
  ipcMain.handle('cerebro:apagarInstinto', (_e, id: unknown) => c.apagarInstinto(typeof id === 'string' ? id : ''))
  ipcMain.handle('cerebro:novaConversa', () => c.novaConversa())
  ipcMain.handle('cerebro:mapa', () => c.mapa())
}
