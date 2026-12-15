import type Database from 'better-sqlite3'
import type { IpcMain } from 'electron'
import type { AnaliseChamada, ContactoCrm } from '../../shared/chamadas'
import { lerTranscricao, type EstadoReunioes, type EventoReunioes, type ResultadoPesquisa, type Reuniao, type ReuniaoCompleta } from '../../shared/reunioes'
import { analisar, type Gerador } from '../chamadas/analise'
import type { Fetcher } from '../publicar/oauth'
import { agrupar, exportarDoc, listarFicheiros, servirVideo, type GrupoMeet } from './drive'

/**
 * Agência → Reuniões. Lê do Drive as gravações, transcrições e Notas do Gemini de cada Meet e junta-as.
 * Usa o login Google das Chamadas (mesmo token, só leitura). O vídeo nunca é descarregado: é servido
 * por partes pelo protocolo elite-reuniao://, com o token só no main.
 */

export const MAX_TRANSCRICAO = 400_000
const CHAVE_ULTIMA = 'reun_ultima'

export interface DepsReunioes {
  ipcMain: IpcMain
  db: Database.Database
  lerConfig(chave: string): string | null
  gravarConfig(chave: string, valor: string): void
  fetcher: Fetcher
  /** Token Google das Chamadas (renova sozinho); falha com mensagem clara se não estiver ligado. */
  token(): Promise<string>
  google(): Promise<{ ligada: boolean; conta: string | null }>
  abrirBrowser(url: string): void | Promise<void>
  chaveGemini(): Promise<string | null>
  emitir(e: EventoReunioes): void
  gerar?: Gerador
  agora?: () => number
}

type Linha = {
  id: number; chave: string; inicio: string; titulo: string | null; meet: string | null; duracao_min: number | null
  video_id: string | null; transcricao_id: string | null; transcricao: string | null; notas_id: string | null
  analise: string | null; erro_analise: string | null
  c_id: number | null; c_titulo: string | null; c_analise: string | null; c_contacto: string | null; c_convidado: string | null; c_notas: string | null
}

const SELECT = `SELECT r.*, c.id c_id, c.titulo c_titulo, c.analise c_analise, c.contacto c_contacto, c.convidado c_convidado, c.notas c_notas
  FROM reuniao r LEFT JOIN chamada c ON c.doc_id = r.notas_id`

const json = <T>(t: string | null): T | null => {
  if (!t) return null
  try {
    return JSON.parse(t) as T
  } catch {
    return null
  }
}

export function deLinha(l: Linha): Reuniao {
  const conv = json<{ nome: string | null }>(l.c_convidado)
  return {
    id: l.id,
    titulo: l.titulo ?? (l.c_titulo && l.c_titulo !== 'Reunião' ? l.c_titulo : null) ?? 'Reunião',
    inicio: l.inicio,
    duracaoMin: l.duracao_min,
    meet: l.meet,
    temVideo: !!l.video_id,
    temTranscricao: !!l.transcricao,
    temNotas: !!l.notas_id,
    chamadaId: l.c_id,
    contacto: json<ContactoCrm>(l.c_contacto),
    convidado: conv?.nome ?? null,
    // a análise da chamada (feita das notas) ganha à feita aqui da transcrição
    analise: json<AnaliseChamada>(l.c_analise) ?? json<AnaliseChamada>(l.analise),
    erroAnalise: l.erro_analise,
  }
}

/** Pedaço do texto à volta da palavra procurada, para a lista de resultados. */
export function excerto(texto: string, termo: string, largura = 160): string {
  const i = texto.toLowerCase().indexOf(termo.toLowerCase())
  if (i < 0) return texto.slice(0, largura).replace(/\s+/g, ' ').trim()
  const ini = Math.max(0, i - Math.floor(largura / 3))
  return `${ini > 0 ? '…' : ''}${texto.slice(ini, ini + largura).replace(/\s+/g, ' ').trim()}…`
}

export interface ServicoReunioes {
  atualizar(): Promise<{ novas: number }>
  /** Resposta para o protocolo elite-reuniao://video/<id>. */
  video(id: number, range: string | null): Promise<Response>
  parar(): void
}

export function registarReunioes(d: DepsReunioes): ServicoReunioes {
  const agora = d.agora ?? Date.now
  let aImportar: Promise<{ novas: number }> | null = null

  const linha = (id: number): Linha => {
    const l = d.db.prepare(`${SELECT} WHERE r.id = ?`).get(id) as Linha | undefined
    if (!l) throw new Error('Essa reunião já não existe.')
    return l
  }
  const contar = (): { total: number; comVideo: number } => d.db.prepare('SELECT COUNT(*) total, COUNT(video_id) comVideo FROM reuniao').get() as { total: number; comVideo: number }

  const estado = async (): Promise<EstadoReunioes> => {
    const g = await d.google().catch(() => ({ ligada: false, conta: null }))
    return { ...g, ...contar(), ultimaVez: d.lerConfig(CHAVE_ULTIMA) || null, aImportar: !!aImportar }
  }

  /** Reunião já guardada com algum destes ficheiros: assim um ficheiro que chega depois junta-se à mesma. */
  const existente = (g: GrupoMeet): Linha | undefined => {
    const ids = [g.video?.id, g.transcricao?.id, g.notas?.id].filter((x): x is string => !!x)
    const porId = d.db.prepare('SELECT * FROM reuniao WHERE video_id = ? OR transcricao_id = ? OR notas_id = ? LIMIT 1')
    for (const i of ids) {
      const l = porId.get(i, i, i) as Linha | undefined
      if (l) return l
    }
    return d.db.prepare('SELECT * FROM reuniao WHERE chave = ?').get(g.chave) as Linha | undefined
  }

  const importar = async (): Promise<{ novas: number }> => {
    const token = await d.token()
    const grupos = agrupar(await listarFicheiros(d.fetcher, token))
    const ins = d.db.prepare('INSERT OR IGNORE INTO reuniao (chave, inicio, titulo, meet, duracao_min, video_id, transcricao_id, notas_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    const upd = d.db.prepare(`UPDATE reuniao SET titulo = COALESCE(titulo, ?), meet = COALESCE(meet, ?), duracao_min = COALESCE(?, duracao_min),
      video_id = COALESCE(?, video_id), transcricao_id = COALESCE(?, transcricao_id), notas_id = COALESCE(?, notas_id) WHERE id = ?`)
    let novas = 0
    const porLer: Array<{ id: number; doc: string }> = []
    for (const g of grupos) {
      const e = existente(g)
      let id: number
      if (e) {
        upd.run(g.titulo, g.meet, g.duracaoMin, g.video?.id ?? null, g.transcricao?.id ?? null, g.notas?.id ?? null, e.id)
        id = e.id
      } else {
        const r = ins.run(g.chave, g.inicio, g.titulo, g.meet, g.duracaoMin, g.video?.id ?? null, g.transcricao?.id ?? null, g.notas?.id ?? null)
        if (!r.changes) continue
        id = Number(r.lastInsertRowid)
        novas++
      }
      if (g.transcricao && (!e || e.transcricao === null || e.transcricao_id !== g.transcricao.id)) porLer.push({ id, doc: g.transcricao.id })
    }
    // as transcrições depois: a lista aparece logo e o texto vai chegando
    let feitas = 0
    const gravar = d.db.prepare('UPDATE reuniao SET transcricao = ?, transcricao_id = ? WHERE id = ?')
    for (const p of porLer) {
      try {
        gravar.run(await exportarDoc(d.fetcher, token, p.doc, MAX_TRANSCRICAO), p.doc, p.id)
      } catch {
        // fica sem texto; tenta de novo na próxima importação
      }
      d.emitir({ tipo: 'progresso', feitas: ++feitas, total: porLer.length })
    }
    d.gravarConfig(CHAVE_ULTIMA, new Date(agora()).toISOString())
    return { novas }
  }

  const atualizar = (): Promise<{ novas: number }> => {
    if (aImportar) return aImportar
    aImportar = importar()
      .then((r) => (d.emitir({ tipo: 'fim', novas: r.novas }), r))
      .catch((e: Error) => {
        d.emitir({ tipo: 'fim', novas: 0, erro: e.message })
        throw e
      })
      .finally(() => (aImportar = null))
    return aImportar
  }

  const abrir = (id: number): ReuniaoCompleta => {
    const l = linha(id)
    return { ...deLinha(l), falas: l.transcricao ? lerTranscricao(l.transcricao) : [], notas: l.transcricao ? null : l.c_notas }
  }

  const resumir = async (id: number): Promise<Reuniao> => {
    const l = linha(id)
    const r = deLinha(l)
    if (r.analise) return r
    const texto = l.transcricao ?? l.c_notas
    if (!texto) throw new Error('Esta reunião não tem transcrição nem notas para resumir.')
    const chave = await d.chaveGemini()
    if (!chave) throw new Error('Falta a chave do Gemini (Conta → Ligações).')
    try {
      const a = await analisar(chave, { notas: texto, titulo: r.titulo, inicio: r.inicio, contacto: r.contacto?.nome ?? r.convidado }, d.gerar)
      d.db.prepare('UPDATE reuniao SET analise = ?, erro_analise = NULL WHERE id = ?').run(JSON.stringify(a), id)
    } catch (e) {
      d.db.prepare('UPDATE reuniao SET erro_analise = ? WHERE id = ?').run(String((e as Error).message).slice(0, 300), id)
    }
    return deLinha(linha(id))
  }

  const procurar = (t: unknown): ResultadoPesquisa[] => {
    if (typeof t !== 'string' || t.trim().length < 2) return []
    const termo = t.trim().slice(0, 100)
    const like = `%${termo.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
    const ls = d.db
      .prepare(`${SELECT} WHERE r.titulo LIKE ? ESCAPE '\\' OR r.transcricao LIKE ? ESCAPE '\\' OR c.notas LIKE ? ESCAPE '\\' OR c.titulo LIKE ? ESCAPE '\\' ORDER BY r.inicio DESC LIMIT 50`)
      .all(like, like, like, like) as Linha[]
    return ls.map((l) => {
      const r = deLinha(l)
      const fonte = [l.transcricao, l.c_notas].find((x) => x?.toLowerCase().includes(termo.toLowerCase())) ?? ''
      return { id: r.id, titulo: r.contacto?.nome ?? r.titulo, inicio: r.inicio, excerto: fonte ? excerto(fonte, termo) : r.titulo }
    })
  }

  const id = (v: unknown): number => {
    const n = Number(v)
    if (!Number.isInteger(n) || n < 1) throw new Error('Reunião inválida.')
    return n
  }

  d.ipcMain.handle('reunioes:estado', () => estado())
  d.ipcMain.handle('reunioes:atualizar', () => atualizar())
  d.ipcMain.handle('reunioes:listar', () => (d.db.prepare(`${SELECT} ORDER BY r.inicio DESC LIMIT 500`).all() as Linha[]).map(deLinha))
  d.ipcMain.handle('reunioes:abrir', async (_e, v: unknown) => abrir(id(v)))
  d.ipcMain.handle('reunioes:procurar', async (_e, t: unknown) => procurar(t))
  d.ipcMain.handle('reunioes:resumir', (_e, v: unknown) => resumir(id(v)))
  d.ipcMain.handle('reunioes:abrirDrive', async (_e, v: unknown) => {
    const l = linha(id(v))
    const f = l.video_id ?? l.transcricao_id ?? l.notas_id
    if (!f) throw new Error('Esta reunião não tem ficheiros no Drive.')
    await d.abrirBrowser(l.video_id ? `https://drive.google.com/file/d/${f}/view` : `https://docs.google.com/document/d/${f}/edit`)
  })

  const relogio = setInterval(() => {
    void d.google().then((g) => (g.ligada ? atualizar().catch(() => {}) : undefined)).catch(() => {})
  }, 10 * 60_000)
  relogio.unref?.()

  return {
    atualizar,
    video: async (n, range) => {
      if (!Number.isInteger(n) || n < 1) return new Response('not found', { status: 404 })
      const l = d.db.prepare('SELECT video_id FROM reuniao WHERE id = ?').get(n) as { video_id: string | null } | undefined
      if (!l?.video_id) return new Response('not found', { status: 404 })
      try {
        return await servirVideo(d.fetcher, await d.token(), l.video_id, range)
      } catch {
        return new Response('erro', { status: 502 })
      }
    },
    parar: () => clearInterval(relogio),
  }
}
