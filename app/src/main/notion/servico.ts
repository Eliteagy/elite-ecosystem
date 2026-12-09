// Agência → Semana. Liga a página "Preparação da semana" do Notion ao Ecosystem, nos dois sentidos:
// - o que se muda na app vai já para o Notion (PATCH só do campo mudado, por isso não pisa outros campos);
// - o que se muda no Notion chega à app na volta seguinte (a cada 30 s com a janela aberta).
// O token fica cifrado (safeStorage) e nunca volta ao renderer. A última leitura fica em config_app para a app
// abrir logo com dados, mesmo sem internet.
import type { IpcMain } from 'electron'
import { idDePagina, type Base, type EstadoNotion, type EventoNotion, type Valor } from '../../shared/notion'
import type { Cofre } from '../elite/servico'
import type { Fetcher } from '../publicar/oauth'
import { basesDaPagina, criarCliente, explicar, type ClienteNotion } from './api'
import { baseDe, linhaDe, pessoasDe, propriedadeDe, textoDe } from './mapa'

export const CHAVE_TOKEN = 'notion_token'
export const CHAVE_PAGINA = 'notion_pagina'
export const CHAVE_CACHE = 'notion_cache'
export const INTERVALO_SYNC_MS = 30_000

export interface DepsNotion {
  ipcMain: IpcMain
  lerConfig(c: string): string | null
  gravarConfig(c: string, v: string): void
  cofre: Cofre
  fetcher: Fetcher
  abrirBrowser: (url: string) => Promise<void>
  emitir: (e: EventoNotion) => void
  /** Só sincroniza em segundo plano com a janela aberta (a app pode estar escondida na bandeja). */
  janelaVisivel?: () => boolean
  esperar?: (ms: number) => Promise<void>
  agora?: () => number
}

export interface ServicoNotion {
  sincronizar(): Promise<EstadoNotion>
  parar(): void
}

type Pagina = { id: string; titulo: string; url: string }
type Cache = { pagina: Pagina | null; bases: Base[]; sincronizadoEm: string | null }

const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function registarNotion(d: DepsNotion): ServicoNotion {
  const esperar = d.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const agora = d.agora ?? Date.now

  // ---- cofre ----
  const lerToken = async (): Promise<string | null> => {
    const b64 = d.lerConfig(CHAVE_TOKEN)
    if (!b64 || !(await d.cofre.disponivel())) return null
    try {
      return await d.cofre.decifrar(Buffer.from(b64, 'base64'))
    } catch {
      return null
    }
  }
  const gravarToken = async (t: string | null): Promise<void> => {
    if (t === null) return d.gravarConfig(CHAVE_TOKEN, '')
    if (!(await d.cofre.disponivel())) throw new Error('A cifra do sistema não está disponível: nada foi guardado.')
    d.gravarConfig(CHAVE_TOKEN, (await d.cofre.cifrar(t)).toString('base64'))
  }

  // ---- estado em memória + cópia local ----
  let cache: Cache = (() => {
    try {
      const c = JSON.parse(d.lerConfig(CHAVE_CACHE) || 'null') as Cache | null
      return c && Array.isArray(c.bases) ? c : { pagina: null, bases: [], sincronizadoEm: null }
    } catch {
      return { pagina: null, bases: [], sincronizadoEm: null }
    }
  })()
  let ligado = !!d.lerConfig(CHAVE_TOKEN)
  let aSincronizar = false
  let erro: string | null = null
  let cliente: { token: string; c: ClienteNotion } | null = null

  const estado = (): EstadoNotion => ({
    ligado,
    paginaId: cache.pagina?.id ?? null,
    paginaTitulo: cache.pagina?.titulo ?? null,
    paginaUrl: cache.pagina?.url ?? null,
    bases: cache.bases,
    pessoas: pessoasDe(cache.bases),
    sincronizadoEm: cache.sincronizadoEm,
    aSincronizar,
    erro,
  })
  const avisar = (): EstadoNotion => {
    const e = estado()
    d.emitir({ tipo: 'estado', estado: e })
    return e
  }
  const guardarCache = (): void => d.gravarConfig(CHAVE_CACHE, JSON.stringify(cache))

  const clienteDe = async (): Promise<ClienteNotion> => {
    const t = await lerToken()
    if (!t) throw new Error('O Notion não está ligado: vai a Ligações → Notion.')
    if (cliente?.token !== t) cliente = { token: t, c: criarCliente(t, d.fetcher, esperar, agora) }
    return cliente.c
  }

  const lerPagina = async (c: ClienteNotion, id: string): Promise<Pagina> => {
    const p = await c.pedir('GET', `/pages/${id}`)
    const props = Object.values((p['properties'] ?? {}) as Record<string, { type?: string; title?: unknown }>)
    const t = props.find((x) => x.type === 'title')
    return { id, titulo: textoDe(t?.title) || 'Sem título', url: typeof p['url'] === 'string' ? p['url'] : '' }
  }

  const lerBases = async (c: ClienteNotion, paginaId: string): Promise<Base[]> => {
    const ids = await basesDaPagina(c, paginaId)
    const out: Base[] = []
    for (const id of ids) {
      const db = await c.pedir('GET', `/databases/${id}`)
      const paginas = await c.todos('POST', `/databases/${id}/query`, {})
      out.push(baseDe(db, paginas))
    }
    return out
  }

  // ---- sincronizar (lê tudo: as bases são pequenas, e assim apanha também as linhas apagadas) ----
  let emCurso: Promise<EstadoNotion> | null = null
  const sincronizar = (): Promise<EstadoNotion> => {
    emCurso ??= (async () => {
      const paginaId = d.lerConfig(CHAVE_PAGINA)
      if (!ligado || !paginaId) return estado()
      aSincronizar = true
      avisar()
      try {
        const c = await clienteDe()
        const pagina = await lerPagina(c, paginaId)
        const bases = await lerBases(c, paginaId)
        cache = { pagina, bases, sincronizadoEm: new Date(agora()).toISOString() }
        guardarCache()
        erro = null
      } catch (e) {
        erro = explicar(e)
      } finally {
        aSincronizar = false
      }
      return avisar()
    })().finally(() => {
      emCurso = null
    })
    return emCurso
  }

  const base = (baseId: string): Base => {
    const b = cache.bases.find((x) => x.id === baseId)
    if (!b) throw new Error('Essa base já não está na página. Sincroniza outra vez.')
    return b
  }

  // ---- IPC ----
  d.ipcMain.handle('notion:estado', () => estado())

  d.ipcMain.handle('notion:ligar', async (_e, token: unknown, pagina: unknown) => {
    const t = txt(token, 300)
    const p = idDePagina(txt(pagina, 500))
    if (!/^(secret_|ntn_)[A-Za-z0-9]{20,}$/.test(t)) throw new Error('Isso não parece um token de integração do Notion (começa por "ntn_" ou "secret_").')
    if (!p) throw new Error('Cola o link da página do Notion (ou o id de 32 caracteres).')
    const c = criarCliente(t, d.fetcher, esperar, agora)
    let pag: Pagina
    let bases: Base[]
    try {
      pag = await lerPagina(c, p)
      bases = await lerBases(c, p)
    } catch (e) {
      throw new Error(explicar(e))
    }
    if (!bases.length) throw new Error('A página não tem bases de dados que a integração consiga ler. As vistas ligadas ("linked view") não passam pela API: usa as bases originais.')
    await gravarToken(t)
    d.gravarConfig(CHAVE_PAGINA, p)
    cliente = { token: t, c }
    ligado = true
    erro = null
    cache = { pagina: pag, bases, sincronizadoEm: new Date(agora()).toISOString() }
    guardarCache()
    return avisar()
  })

  d.ipcMain.handle('notion:desligar', async () => {
    await gravarToken(null)
    d.gravarConfig(CHAVE_PAGINA, '')
    d.gravarConfig(CHAVE_CACHE, '')
    cache = { pagina: null, bases: [], sincronizadoEm: null }
    cliente = null
    ligado = false
    erro = null
    return avisar()
  })

  d.ipcMain.handle('notion:sincronizar', () => sincronizar())

  d.ipcMain.handle('notion:atualizar', async (_e, baseId: unknown, linhaId: unknown, colunaId: unknown, valor: unknown) => {
    const b = base(txt(baseId, 64))
    const linha = b.linhas.find((l) => l.id === txt(linhaId, 64))
    const col = b.colunas.find((x) => x.id === (typeof colunaId === 'string' ? colunaId : ''))
    if (!linha || !col) throw new Error('Essa linha ou coluna já não existe. Sincroniza outra vez.')
    const corpo = { properties: { [col.id]: propriedadeDe(col, valor as Valor) } }
    const c = await clienteDe()
    try {
      const nova = await c.pedir('PATCH', `/pages/${linha.id}`, corpo)
      const atual = linhaDe(nova)
      linha.valores = atual.valores
      linha.editadoEm = atual.editadoEm
      guardarCache()
      erro = null
    } catch (e) {
      throw new Error(explicar(e))
    }
    return avisar()
  })

  d.ipcMain.handle('notion:criar', async (_e, baseId: unknown, valores: unknown) => {
    const b = base(txt(baseId, 64))
    const v = (valores && typeof valores === 'object' ? valores : {}) as Record<string, Valor>
    const properties: Record<string, unknown> = {}
    for (const col of b.colunas) if (col.id in v && col.editavel) properties[col.id] = propriedadeDe(col, v[col.id] ?? null)
    const c = await clienteDe()
    try {
      const nova = await c.pedir('POST', '/pages', { parent: { database_id: b.id }, properties })
      b.linhas.push(linhaDe(nova))
      guardarCache()
    } catch (e) {
      throw new Error(explicar(e))
    }
    return avisar()
  })

  d.ipcMain.handle('notion:arquivar', async (_e, baseId: unknown, linhaId: unknown) => {
    const b = base(txt(baseId, 64))
    const id = txt(linhaId, 64)
    if (!b.linhas.some((l) => l.id === id)) throw new Error('Essa linha já não existe.')
    const c = await clienteDe()
    try {
      await c.pedir('PATCH', `/pages/${id}`, { archived: true })
    } catch (e) {
      throw new Error(explicar(e))
    }
    b.linhas = b.linhas.filter((l) => l.id !== id)
    guardarCache()
    return avisar()
  })

  d.ipcMain.handle('notion:abrir', async (_e, url: unknown) => {
    const u = txt(url, 500)
    if (!/^https:\/\/(www\.|app\.)?notion\.(so|com)\//.test(u)) throw new Error('Link do Notion inválido.')
    await d.abrirBrowser(u)
  })

  // ---- volta automática ----
  const relogio = setInterval(() => {
    if (ligado && (d.janelaVisivel?.() ?? true)) void sincronizar()
  }, INTERVALO_SYNC_MS)
  relogio.unref?.()
  if (ligado) void sincronizar()

  return { sincronizar, parar: () => clearInterval(relogio) }
}
