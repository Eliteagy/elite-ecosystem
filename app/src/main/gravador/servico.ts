import type Database from 'better-sqlite3'
import type { IpcMain, IpcMainInvokeEvent } from 'electron'
import { appendFile, mkdir, rename, rm, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Chamada, ContactoCrm, EventoChamadas } from '../../shared/chamadas'
import {
  FAIXAS, juntarFalas, MAX_GRAVACAO, MAX_MARCAS, MAX_PEDACO, MAX_SEGUNDOS, textoDaChamada, validarMarca, validarPedido,
  type ComandoBarra, type Faixa, type FonteGravacao, type MarcaGravacao, type SessaoGravacao,
} from '../../shared/gravador'
import type { SegmentoBruto } from '../whatsapp/transcrever'
import { responderFicheiro } from './ficheiro'

/**
 * Agência → Chamadas → Gravar chamada. A gravação corre numa janela-barra própria (escondida da captura):
 * ela manda os pedaços de cada pista para aqui, que os junta no disco. No fim: o vídeo é remontado (para
 * se poder saltar no tempo), o Whisper transcreve o microfone (Gui) e o som do PC (cliente) no PC, e a
 * análise das Chamadas corre sobre a transcrição. Nada sai do PC além do texto que vai ao Gemini.
 */

export interface Barra {
  idConteudo: number
  enviar(c: ComandoBarra): void
  altura(px: number): void
  fechar(): void
}

export interface DepsGravador {
  ipcMain: IpcMain
  db: Database.Database
  pasta: string
  fontes(): Promise<FonteGravacao[]>
  /** Abre a janela-barra; chama aoFechar se a janela desaparecer sozinha. */
  abrirBarra(aoFechar: () => void): Barra
  atalhos: { ligar(c: (x: ComandoBarra) => void): void; desligar(): void }
  segmentos(ficheiro: string, progresso: (pct: number) => void): Promise<SegmentoBruto[]>
  /** ffmpeg -c copy: o WebM do MediaRecorder não traz duração nem índice. */
  remontar(entrada: string, saida: string): Promise<void>
  analisar(id: number): Promise<Chamada>
  validarContacto(v: unknown): ContactoCrm | null
  abrirPasta(p: string): void
  emitir(e: EventoChamadas): void
  agora?: () => number
  log?: (m: string) => void
}

type Sessao = SessaoGravacao & {
  pasta: string
  fonteId: string
  barra: Barra
  bytes: number
  marcas: MarcaGravacao[]
  filas: Record<Faixa, Promise<void>>
  aParar: boolean
}

export const ALTURA_BARRA = 64
export const ALTURA_BARRA_ABERTA = 300

const nomePasta = (d: Date): string => {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

export function registarGravador(d: DepsGravador) {
  const agora = d.agora ?? Date.now
  const log = d.log ?? (() => undefined)
  let sessao: Sessao | null = null
  let fila: Promise<void> = Promise.resolve()

  const publica = (s: Sessao): SessaoGravacao => ({ id: s.id, titulo: s.titulo, contacto: s.contacto, inicio: s.inicio })
  const mudar = (id: number, campos: Record<string, string | number | null>): void => {
    const k = Object.keys(campos)
    d.db.prepare(`UPDATE chamada SET ${k.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...k.map((c) => campos[c] ?? null), id)
    d.emitir({ tipo: 'gravacao', id })
  }
  /** Só a janela-barra da gravação em curso pode mandar pedaços, notas e o fim. */
  const daBarra = (e: IpcMainInvokeEvent): Sessao => {
    if (!sessao || e.sender.id !== sessao.barra.idConteudo) throw new Error('Não há nenhuma gravação a decorrer.')
    return sessao
  }

  const iniciar = async (v: unknown): Promise<SessaoGravacao> => {
    if (sessao) throw new Error('Já há uma chamada a gravar. Para essa primeiro.')
    const p = validarPedido(v)
    const contacto = d.validarContacto(p.contacto)
    const quando = new Date(agora())
    const nome = nomePasta(quando)
    const pasta = join(d.pasta, nome)
    await mkdir(pasta, { recursive: true })
    const r = d.db
      .prepare("INSERT INTO chamada (doc_id, inicio, titulo, notas, contacto, origem, pasta, grav_estado, marcas) VALUES (?, ?, ?, '', ?, 'gravador', ?, 'a gravar', '[]')")
      .run(`grav:${nome}`, quando.toISOString(), p.titulo, contacto ? JSON.stringify(contacto) : null, pasta)
    const id = Number(r.lastInsertRowid)
    const filas = { video: Promise.resolve(), mic: Promise.resolve(), sistema: Promise.resolve() }
    const s: Sessao = { id, titulo: p.titulo, contacto, inicio: quando.toISOString(), pasta, fonteId: p.fonteId, bytes: 0, marcas: [], filas, aParar: false, barra: null as unknown as Barra }
    sessao = s
    try {
      s.barra = d.abrirBarra(() => void terminar(s, null))
    } catch (e) {
      sessao = null
      d.db.prepare('DELETE FROM chamada WHERE id = ?').run(id)
      await rm(pasta, { recursive: true, force: true })
      throw e
    }
    d.atalhos.ligar((c) => sessao?.barra.enviar(c))
    d.emitir({ tipo: 'gravacao', id })
    return publica(s)
  }

  const pedaco = (s: Sessao, faixa: unknown, dados: unknown): Promise<void> => {
    if (typeof faixa !== 'string' || !(FAIXAS as readonly string[]).includes(faixa)) throw new Error('Pista inválida.')
    if (!(dados instanceof Uint8Array) || dados.byteLength > MAX_PEDACO) throw new Error('Pedaço de gravação inválido.')
    s.bytes += dados.byteLength
    if (s.bytes > MAX_GRAVACAO) {
      s.barra.enviar('parar')
      throw new Error('A gravação chegou ao limite de tamanho e vai parar.')
    }
    const f = faixa as Faixa
    // um pedaço de cada vez por pista, pela ordem em que chegam
    s.filas[f] = s.filas[f].then(() => appendFile(join(s.pasta, `${f}.webm`), dados))
    return s.filas[f]
  }

  /** Fecha a gravação (segundos null: a barra fechou sozinha, conta-se pelo relógio) e põe-na na fila. */
  const terminar = async (s: Sessao, segundos: number | null): Promise<void> => {
    if (s.aParar) return
    s.aParar = true
    d.atalhos.desligar()
    await Promise.allSettled(Object.values(s.filas))
    if (sessao === s) sessao = null
    s.barra.fechar()
    const seg = Math.min(MAX_SEGUNDOS, Math.max(0, segundos ?? (agora() - Date.parse(s.inicio)) / 1000))
    mudar(s.id, { grav_estado: 'a transcrever', grav_progresso: 0, duracao_min: Math.max(1, Math.round(seg / 60)), marcas: JSON.stringify(s.marcas) })
    enfileirar(s.id)
  }

  const tamanho = async (f: string): Promise<number> => (await stat(f).catch(() => null))?.size ?? 0

  const processar = async (id: number): Promise<void> => {
    const l = d.db.prepare('SELECT pasta, marcas FROM chamada WHERE id = ?').get(id) as { pasta: string | null; marcas: string | null } | undefined
    if (!l?.pasta) return
    const pasta = l.pasta
    try {
      const video = join(pasta, 'video.webm')
      if ((await tamanho(video)) > 0) {
        const tmp = join(pasta, 'video.tmp.webm')
        try {
          await d.remontar(video, tmp)
          await rename(tmp, video)
        } catch (e) {
          // sem a remontagem o vídeo vê-se na mesma, só não deixa saltar no tempo
          log(`Gravador: remontagem falhou (${(e as Error).message})`)
          await rm(tmp, { force: true })
        }
      }
      const pistas: Array<{ f: Faixa; peso: number; base: number }> = [
        { f: 'mic', peso: 50, base: 0 },
        { f: 'sistema', peso: 50, base: 50 },
      ]
      const brutos: Record<'mic' | 'sistema', SegmentoBruto[]> = { mic: [], sistema: [] }
      let ultimo = -1
      for (const p of pistas) {
        const f = join(pasta, `${p.f}.webm`)
        if ((await tamanho(f)) < 2000) continue
        brutos[p.f as 'mic' | 'sistema'] = await d.segmentos(f, (pct) => {
          const v = Math.round(p.base + (pct * p.peso) / 100)
          if (v >= ultimo + 2) {
            ultimo = v
            mudar(id, { grav_progresso: v })
          }
        })
      }
      let marcas: MarcaGravacao[] = []
      try {
        marcas = JSON.parse(l.marcas ?? '[]') as MarcaGravacao[]
      } catch {
        marcas = []
      }
      const falas = juntarFalas(brutos.mic, brutos.sistema)
      const texto = textoDaChamada(falas, marcas)
      mudar(id, {
        notas: texto,
        falas: JSON.stringify(falas),
        grav_estado: 'pronta',
        grav_progresso: null,
        grav_erro: falas.length ? null : 'Não se ouviu ninguém na gravação. Confirma o microfone e o som do PC antes da próxima.',
      })
      if (falas.length) await d.analisar(id).catch((e: Error) => log(`Gravador: análise falhou (${e.message})`))
      d.emitir({ tipo: 'gravacao', id })
    } catch (e) {
      mudar(id, { grav_estado: 'erro', grav_progresso: null, grav_erro: String((e as Error).message).slice(0, 300) })
    }
  }

  /** Uma transcrição de cada vez (a GPU é uma só). */
  const enfileirar = (id: number): void => {
    fila = fila.then(() => processar(id)).catch(() => undefined)
  }

  d.ipcMain.handle('gravador:fontes', () => d.fontes())
  d.ipcMain.handle('gravador:iniciar', (_e, v: unknown) => iniciar(v))
  d.ipcMain.handle('gravador:atual', () => (sessao ? publica(sessao) : null))
  d.ipcMain.handle('gravador:pedirParar', () => sessao?.barra.enviar('parar'))
  d.ipcMain.handle('gravador:sessao', (e) => publica(daBarra(e)))
  d.ipcMain.handle('gravador:pedaco', (e, faixa: unknown, dados: unknown) => pedaco(daBarra(e), faixa, dados))
  d.ipcMain.handle('gravador:marca', (e, v: unknown) => {
    const s = daBarra(e)
    if (s.marcas.length >= MAX_MARCAS) throw new Error('Chegaste ao limite de notas desta chamada.')
    s.marcas.push(validarMarca(v))
    d.db.prepare('UPDATE chamada SET marcas = ? WHERE id = ?').run(JSON.stringify(s.marcas), s.id)
  })
  d.ipcMain.handle('gravador:parar', (e, segundos: unknown) => {
    const n = Number(segundos)
    return terminar(daBarra(e), Number.isFinite(n) && n >= 0 ? n : null)
  })
  d.ipcMain.handle('gravador:cancelar', async (e) => {
    const s = daBarra(e)
    s.aParar = true
    d.atalhos.desligar()
    sessao = null
    await Promise.allSettled(Object.values(s.filas))
    s.barra.fechar()
    d.db.prepare('DELETE FROM chamada WHERE id = ?').run(s.id)
    await rm(s.pasta, { recursive: true, force: true })
    d.emitir({ tipo: 'gravacao', id: s.id })
  })
  d.ipcMain.handle('gravador:expandir', (e, aberta: unknown) => daBarra(e).barra.altura(aberta === true ? ALTURA_BARRA_ABERTA : ALTURA_BARRA))
  d.ipcMain.handle('gravador:abrirPasta', (_e, v: unknown) => {
    const p = pastaDe(v)
    if (p) d.abrirPasta(p)
  })

  const pastaDe = (v: unknown): string | null => {
    const n = Number(v)
    if (!Number.isInteger(n) || n < 1) throw new Error('Chamada inválida.')
    const l = d.db.prepare("SELECT pasta FROM chamada WHERE id = ? AND origem = 'gravador'").get(n) as { pasta: string | null } | undefined
    return l?.pasta && existsSync(l.pasta) ? l.pasta : null
  }

  // Gravações que ficaram a meio (a app fechou durante a gravação ou a transcrição): processam-se outra vez.
  const retomar = (): void => {
    const ids = d.db.prepare("SELECT id FROM chamada WHERE origem = 'gravador' AND grav_estado IN ('a gravar', 'a transcrever')").all() as Array<{ id: number }>
    for (const { id } of ids) {
      d.db.prepare("UPDATE chamada SET grav_estado = 'a transcrever', grav_progresso = 0 WHERE id = ?").run(id)
      enfileirar(id)
    }
  }

  return {
    retomar,
    /** O pedido de ecrã (getDisplayMedia) só é aceite vindo da barra da gravação em curso. */
    fontePara: (idConteudo: number): string | null => (sessao && !sessao.aParar && sessao.barra?.idConteudo === idConteudo ? sessao.fonteId : null),
    video: async (v: unknown, range: string | null): Promise<Response> => {
      const p = pastaDe(v)
      if (!p) return new Response('not found', { status: 404 })
      return responderFicheiro(join(p, 'video.webm'), range, 'video/webm')
    },
    /** Para a fila (testes): espera que as transcrições pendentes acabem. */
    esperar: (): Promise<void> => fila,
    parar: (): void => {
      if (sessao) sessao.barra.enviar('parar')
    },
  }
}
