import { existsSync } from 'node:fs'
import { get } from 'node:http'
import { join } from 'node:path'
import type { IpcMain } from 'electron'
import type { CriativoEntrada, Criativo, ScriptEntrada, Script } from '../../shared/tipos'
import { CONSCIENCIA, FONTES, GEOS, OBJETIVOS, PLATAFORMAS, type ChaveElite, type EstadoChaves, type PedidoGuiao, type PedidoAnuncio, type PedidoTendencias, type ResultadoAnuncios, type ResultadoGuiao } from '../../shared/elite'
import type { Filtro } from '../filtro'
import { gerarAnuncios } from './anuncios'
import { escreverGuioes, paraScript } from './guioes'
import { recolherTendencias } from './tendencias'
import { desligarCrm, ligarCrm } from './crm-servidor'

/** Serviços locais que só existem no PC da Elite. O renderer não pode fazer fetch (CSP): o main verifica por ele. */
export const SERVICOS_LOCAIS = { crm: 'http://localhost:4311/agencia/login', agentFloor: 'http://127.0.0.1:4317/' } as const
export type ServicoLocal = keyof typeof SERVICOS_LOCAIS

export interface Cofre {
  disponivel(): Promise<boolean>
  cifrar(t: string): Promise<Buffer>
  decifrar(b: Buffer): Promise<string>
}

export interface DepsElite {
  ipcMain: IpcMain
  repo: {
    lerConfig(c: string): string | null
    gravarConfig(c: string, v: string): void
    guardarScript(s: ScriptEntrada): Script
    listarCriativos(espacoId: number): Criativo[]
    guardarCriativo(c: CriativoEntrada): Criativo
    guardarVersao(criativoId: number, rotulo?: string): void
  }
  cerebro: string
  cofre: Cofre
  filtro: () => Filtro
  marcaDe: (espacoId: number) => string | undefined
  /** Pasta da CRM (Next.js; o servidor corre em segundo plano, arrancado por esta app). */
  pastaCrm: string
}

const CHAVE_CONFIG: Record<ChaveElite, string> = { gemini: 'elite_chave_gemini', youtube: 'elite_chave_youtube' }

const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const umDe = <T extends string>(v: unknown, lista: readonly T[], def: T): T => (lista.includes(v as T) ? (v as T) : def)

function lerPedidoGuiao(x: unknown): PedidoGuiao {
  const o = (x ?? {}) as Record<string, unknown>
  const espacoId = o['espacoId']
  if (typeof espacoId !== 'number' || !Number.isInteger(espacoId)) throw new Error('invalid request')
  const tema = txt(o['tema'], 400)
  if (tema.length < 3) throw new Error('Escreve um tema com pelo menos 3 letras.')
  const dur = Number(o['duracaoSeg'])
  const contexto = txt(o['contextoTendencia'], 600)
  return {
    espacoId,
    tema,
    ...(contexto ? { contextoTendencia: contexto } : {}),
    cliente: txt(o['cliente'], 80),
    publico: txt(o['publico'], 400),
    oferta: txt(o['oferta'], 400),
    tom: txt(o['tom'], 300),
    nicho: txt(o['nicho'], 80) || 'geral',
    plataforma: umDe(o['plataforma'], PLATAFORMAS, 'Reels'),
    duracaoSeg: Number.isFinite(dur) ? Math.min(180, Math.max(10, Math.round(dur))) : 30,
    objetivo: umDe(o['objetivo'], OBJETIVOS, 'angariar-leads'),
    consciencia: umDe(o['consciencia'], CONSCIENCIA, 'consciente-problema'),
  }
}

function lerPedidoAnuncio(x: unknown): PedidoAnuncio {
  const o = (x ?? {}) as Record<string, unknown>
  const espacoId = o['espacoId']
  if (typeof espacoId !== 'number' || !Number.isInteger(espacoId)) throw new Error('invalid request')
  const tema = txt(o['tema'], 400)
  if (tema.length < 3) throw new Error('Tendência sem tema.')
  const contexto = txt(o['contextoTendencia'], 600)
  return {
    espacoId,
    tema,
    ...(contexto ? { contextoTendencia: contexto } : {}),
    cliente: txt(o['cliente'], 80) || 'Elite Agency',
    nicho: txt(o['nicho'], 80) || 'geral',
    publico: txt(o['publico'], 400),
    oferta: txt(o['oferta'], 400),
    objetivo: umDe(o['objetivo'], OBJETIVOS, 'angariar-leads'),
  }
}

function lerPedidoTendencias(x: unknown): PedidoTendencias {
  const o = (x ?? {}) as Record<string, unknown>
  const fontes = Array.isArray(o['fontes']) ? (o['fontes'] as unknown[]).filter((f): f is PedidoTendencias['fontes'][number] => FONTES.includes(f as never)) : []
  return { geo: umDe(o['geo'], GEOS, 'PT'), fontes, nicho: txt(o['nicho'], 60) || 'geral' }
}

function verificarServico(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const req = get(url, { timeout: 2000 }, (res) => {
      res.resume()
      resolve(true)
    })
    req.on('timeout', () => req.destroy())
    req.on('error', () => resolve(false))
  })
}

export function registarElite(d: DepsElite): { importarChaveAmbiente(nome: ChaveElite, valor: string | undefined): Promise<void>; chaveGemini(): Promise<string | null>; ligarCrm(): Promise<void>; desligarCrm(): void } {
  const lerChave = async (nome: ChaveElite): Promise<string | null> => {
    const b64 = d.repo.lerConfig(CHAVE_CONFIG[nome])
    if (!b64 || !(await d.cofre.disponivel())) return null
    try {
      return await d.cofre.decifrar(Buffer.from(b64, 'base64'))
    } catch {
      return null
    }
  }
  const guardarChave = async (nome: ChaveElite, valor: string): Promise<void> => {
    if (!(await d.cofre.disponivel())) throw new Error('A cifra do sistema não está disponível: a chave não foi guardada.')
    d.repo.gravarConfig(CHAVE_CONFIG[nome], (await d.cofre.cifrar(valor)).toString('base64'))
  }
  const estado = async (): Promise<EstadoChaves> => ({
    gemini: !!d.repo.lerConfig(CHAVE_CONFIG.gemini),
    youtube: !!d.repo.lerConfig(CHAVE_CONFIG.youtube),
    cifraDisponivel: await d.cofre.disponivel(),
  })
  const nomeChave = (v: unknown): ChaveElite => {
    if (v !== 'gemini' && v !== 'youtube') throw new Error('invalid key name')
    return v
  }

  // A chave só entra; nunca volta para o renderer.
  d.ipcMain.handle('elite:chaves', () => estado())
  d.ipcMain.handle('elite:guardarChave', async (_e, nome: unknown, valor: unknown) => {
    const v = txt(valor, 300)
    if (v.length < 10) throw new Error('Chave inválida.')
    await guardarChave(nomeChave(nome), v)
    return estado()
  })
  d.ipcMain.handle('elite:removerChave', (_e, nome: unknown) => {
    d.repo.gravarConfig(CHAVE_CONFIG[nomeChave(nome)], '')
    return estado()
  })

  d.ipcMain.handle('tendencias:listar', (_e, pedido: unknown) => {
    const p = lerPedidoTendencias(pedido)
    return recolherTendencias(p.geo, p.fontes, p.nicho, { gemini: () => lerChave('gemini'), youtube: () => lerChave('youtube') })
  })

  d.ipcMain.handle('guioes:gerar', async (_e, pedido: unknown): Promise<ResultadoGuiao> => {
    const p = lerPedidoGuiao(pedido)
    const marca = d.marcaDe(p.espacoId)
    const r = await escreverGuioes(p, { chave: () => lerChave('gemini'), filtro: d.filtro, ...(marca ? { marca } : {}) })
    const script = d.repo.guardarScript(paraScript(p, r.variantes))
    return { scriptId: script.id, modelo: r.modelo, bloqueiosRestantes: r.restantes, corrigido: r.corrigido }
  })

  d.ipcMain.handle('anuncios:gerar', async (_e, pedido: unknown): Promise<ResultadoAnuncios> => {
    const p = lerPedidoAnuncio(pedido)
    const marca = d.marcaDe(p.espacoId)
    return gerarAnuncios(p, {
      chave: () => lerChave('gemini'),
      filtro: d.filtro,
      cerebro: d.cerebro,
      ...(marca ? { marca } : {}),
      codigosExistentes: () => new Set(d.repo.listarCriativos(p.espacoId).map((c) => c.codigo)),
      gravar: (c) => {
        const r = d.repo.guardarCriativo(c)
        d.repo.guardarVersao(r.id)
        return { id: r.id, codigo: r.codigo, modelo: r.modelo }
      },
    })
  })

  d.ipcMain.handle('elite:servicoLocal', (_e, nome: unknown) => {
    if (nome !== 'crm' && nome !== 'agentFloor') throw new Error('invalid service')
    return verificarServico(SERVICOS_LOCAIS[nome])
  })
  // "Ligar CRM": arranca o servidor da CRM em segundo plano; a página dela aparece no iframe sozinha.
  // Não espera pelo build (pode levar 1-2 min): o renderer vai verificando com servicoLocal.
  d.ipcMain.handle('elite:abrirCrm', () => {
    if (!existsSync(join(d.pastaCrm, 'package.json'))) throw new Error(`Pasta da CRM não encontrada: ${d.pastaCrm}`)
    void ligarCrm(d.pastaCrm).catch(() => {})
    return true
  })

  return {
    /** Arranque da app: a CRM liga-se logo, para estar pronta quando se abrir o separador. */
    ligarCrm: () => ligarCrm(d.pastaCrm),
    desligarCrm,
    /** Para os módulos novos (Conteúdo): a chave fica no main, nunca vai ao renderer. */
    chaveGemini: () => lerChave('gemini'),
    /** Primeiro arranque: uma chave em variável de ambiente entra no cofre e deixa de ser precisa. */
    async importarChaveAmbiente(nome, valor) {
      if (!valor || valor.length < 10 || d.repo.lerConfig(CHAVE_CONFIG[nome]) || !(await d.cofre.disponivel())) return
      await guardarChave(nome, valor.trim())
    },
  }
}
