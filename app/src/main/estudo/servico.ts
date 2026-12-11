/**
 * Engenharia reversa → Estudo. Uma fila em segundo plano estuda, um a um, os vídeos já analisados:
 * ffmpeg tira frames e o áudio, o Gemini devolve uma ficha (gancho, blocos, ritmo, legendas, som, CTA, lições).
 * A cada 10 fichas novas (ou a pedido) o Claude junta tudo em padrões, lições e regras, sempre ligados a
 * vídeos reais. As regras ativas entram nos prompts de Guiões, Storyboard e Ganchos (padroesAprendidos).
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import type Database from 'better-sqlite3'
import type { IpcMain } from 'electron'
import {
  ALVOS_REGRA,
  blocoRegras,
  CATEGORIAS_ESTUDO,
  ehAlvo,
  framePerto,
  limparFicha,
  temposFrames,
  type AlvoRegra,
  type CategoriaEstudo,
  type DetalheEstudo,
  type EstadoEstudo,
  type EventoEstudo,
  type ExemploEstudo,
  type FichaVideo,
  type LicaoEstudo,
  type PadraoEstudo,
  type RegraEstudo,
  type VideoEstudo,
} from '../../shared/estudo'
import type { Analise } from '../../shared/pesquisa'
import { ErroGemini, gerarGemini, MODELO_RAPIDO, type SchemaGemini } from '../elite/gemini'

export interface ResultadoSintese {
  ok: boolean
  saida: unknown
  erro: string | null
}

export interface DepsEstudo {
  ipcMain: IpcMain
  db: Database.Database
  /** userData/estudo */
  pasta: string
  ffmpeg: string
  chaveGemini: () => Promise<string | null>
  analises: () => Analise[]
  /** Claude (motor): prompt + JSON Schema → saída validada. */
  claude: (p: { prompt: string; esquema: object; systemPrompt: string }) => Promise<ResultadoSintese>
  emitir: (e: EventoEstudo) => void
  lerConfig: (c: string) => string | null
  gravarConfig: (c: string, v: string) => void
}

const N_FRAMES = 16
const LARGURA = 360
const MAX_AUDIO = 12 * 1024 * 1024
/** Áudio até 25 min (32 kbps ≈ 6 MB): o pedido inline ao Gemini tem de ficar abaixo de 20 MB. */
const MAX_AUDIO_SEG = 1500
const SINTESE_CADA = 10
const MODELOS = ['gemini-3-flash-preview', MODELO_RAPIDO]
const VIDEO_EXT = new Set(['.mp4', '.mov', '.m4v', '.webm', '.mkv'])

// ── regras para os outros prompts ──────────────────────────────────────────────────────────────

let fonteRegras: () => Array<Pick<RegraEstudo, 'texto' | 'alvo' | 'ativa'>> = () => []

/** Bloco "PADRÕES APRENDIDOS" para juntar a um prompt de Guiões, Storyboard ou Ganchos ('' sem regras ativas). */
export function padroesAprendidos(alvo: AlvoRegra): string {
  try {
    return blocoRegras(fonteRegras(), alvo)
  } catch {
    return ''
  }
}

// ── ffmpeg ──────────────────────────────────────────────────────────────────────────────────────

function correr(bin: string, args: string[], timeoutMs = 120_000): Promise<{ codigo: number; err: string }> {
  return new Promise((res, rej) => {
    const p = spawn(bin, args, { shell: false, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    let err = ''
    p.stderr.on('data', (b: Buffer) => {
      err += b.toString('utf8')
      if (err.length > 1_000_000) err = err.slice(-500_000)
    })
    const t = setTimeout(() => p.kill(), timeoutMs)
    p.on('error', (e) => {
      clearTimeout(t)
      rej(new Error(`ffmpeg não arrancou: ${e.message}`))
    })
    p.on('close', (c) => {
      clearTimeout(t)
      res({ codigo: c ?? 1, err })
    })
  })
}

export function duracaoDoFfmpeg(stderr: string): number {
  const m = stderr.match(/Duration:\s*(\d+):(\d+):([\d.]+)/)
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0
}

/** O ficheiro de vídeo dentro da pasta da análise (video.mp4 primeiro). */
export function videoNaPasta(pasta: string | null): string | null {
  if (!pasta || !existsSync(pasta)) return null
  const direto = join(pasta, 'video.mp4')
  if (existsSync(direto)) return direto
  try {
    const f = readdirSync(pasta).find((n) => VIDEO_EXT.has(extname(n).toLowerCase()))
    return f ? join(pasta, f) : null
  } catch {
    return null
  }
}

// ── Gemini ──────────────────────────────────────────────────────────────────────────────────────

const SISTEMA_VER = [
  'És editor de vídeo e estratega de conteúdo sénior. Estudas vídeos de referência (reels, shorts, TikTok, YouTube) para ensinar o dono de uma agência a fazer conteúdo que resulta.',
  'Escreve em português de Portugal, frases curtas e concretas.',
  'Descreve só o que vês nas imagens e ouves no áudio. Nunca inventes números, resultados ou nomes. Se não dá para saber, deixa o campo curto e diz isso.',
  'Tempos sempre em segundos do vídeo. Os frames vêm por ordem com o segundo de cada um.',
  'cortesPorMinuto: estima pelos frames e pelo áudio (0 se não der para estimar).',
  'licoes: 2 a 4 coisas que alguém deve copiar deste vídeo, cada uma com o segundo onde se vê.',
  `categorias: as categorias em que este vídeo é um BOM exemplo, só destas: ${CATEGORIAS_ESTUDO.join(', ')}.`,
].join('\n')

const S = (type: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ type, ...extra })
const SCHEMA_VER: SchemaGemini = {
  type: 'OBJECT',
  properties: {
    resumo: S('STRING'),
    gancho: S('OBJECT', { properties: { texto: S('STRING'), tipo: S('STRING'), ateSeg: S('NUMBER') }, required: ['texto', 'tipo', 'ateSeg'] }),
    blocos: S('ARRAY', { items: S('OBJECT', { properties: { inicioSeg: S('NUMBER'), fimSeg: S('NUMBER'), nome: S('STRING'), descricao: S('STRING') }, required: ['inicioSeg', 'fimSeg', 'nome', 'descricao'] }) }),
    cortesPorMinuto: S('NUMBER'),
    legendas: S('STRING'),
    som: S('STRING'),
    visual: S('STRING'),
    cta: S('STRING'),
    porqueFunciona: S('STRING'),
    licoes: S('ARRAY', { items: S('OBJECT', { properties: { titulo: S('STRING'), porque: S('STRING'), segundo: S('NUMBER') }, required: ['titulo', 'porque', 'segundo'] }) }),
    categorias: S('ARRAY', { items: S('STRING', { enum: [...CATEGORIAS_ESTUDO] }) }),
  },
  required: ['resumo', 'gancho', 'blocos', 'cortesPorMinuto', 'legendas', 'som', 'visual', 'cta', 'porqueFunciona', 'licoes', 'categorias'],
}

class QuotaEsgotada extends Error {}

const passageiro = (e: unknown): boolean => e instanceof ErroGemini && (e.estado === 0 || (e.estado >= 500 && e.estado !== 503))

async function comCadeia(fn: (m: string) => Promise<string>): Promise<string> {
  let ultimo: unknown = null
  for (const m of MODELOS) {
    // falhas de rede ou do servidor: até 2 novas tentativas no mesmo modelo
    for (let t = 0; t < 3; t++) {
      try {
        return await fn(m)
      } catch (e) {
        ultimo = e
        if (passageiro(e) && t < 2) {
          await new Promise((r) => setTimeout(r, 8_000 * (t + 1)))
          continue
        }
        if (!(e instanceof ErroGemini) || !e.passarAoSeguinte) throw e
        break
      }
    }
  }
  if (ultimo instanceof ErroGemini && ultimo.estado === 429) throw new QuotaEsgotada('Quota do Gemini esgotada; volto a tentar daqui a pouco.')
  // 503 em todos os modelos = Gemini sobrecarregado: o vídeo fica na fila e o estudo espera, como na quota
  if (ultimo instanceof ErroGemini && ultimo.estado === 503) throw new QuotaEsgotada('O Gemini está sobrecarregado; volto a tentar daqui a pouco.')
  throw ultimo instanceof Error ? ultimo : new Error('O Gemini não respondeu.')
}

// ── Claude (síntese) ────────────────────────────────────────────────────────────────────────────

const SISTEMA_SINTESE = [
  'You are a senior short-form video strategist. You receive study sheets of reference videos (one per video, each with an id).',
  'Find what they have in common and write it for the owner of a Portuguese video agency, in European Portuguese.',
  'Rules: only patterns that appear in at least 2 videos; list in "ids" EVERY video id where the pattern clearly appears; never invent ids, numbers or facts that are not in the sheets.',
  'padroes: 8 to 30 patterns, each in one category, with a short title and one or two sentences on how to do it; exemplos = up to 4 {id, segundo} that best show it.',
  'licoes: 10 to 30 short lessons (what to do + why), each proven by one video id and second.',
  'regras: 5 to 20 imperative rules an AI script/storyboard/hook writer should follow, each with alvo (guioes, storyboard or criativos) and suporte = number of videos that support it.',
].join('\n')

const ESQ_SINTESE = {
  type: 'object',
  additionalProperties: false,
  required: ['padroes', 'licoes', 'regras'],
  properties: {
    padroes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['categoria', 'titulo', 'como', 'ids', 'exemplos'],
        properties: {
          categoria: { type: 'string', enum: [...CATEGORIAS_ESTUDO] },
          titulo: { type: 'string' },
          como: { type: 'string' },
          ids: { type: 'array', items: { type: 'integer' } },
          exemplos: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'segundo'], properties: { id: { type: 'integer' }, segundo: { type: 'number' } } } },
        },
      },
    },
    licoes: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['titulo', 'porque', 'id', 'segundo'], properties: { titulo: { type: 'string' }, porque: { type: 'string' }, id: { type: 'integer' }, segundo: { type: 'number' } } },
    },
    regras: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['texto', 'alvo', 'suporte'], properties: { texto: { type: 'string' }, alvo: { type: 'string', enum: [...ALVOS_REGRA] }, suporte: { type: 'integer' } } },
    },
  },
}

/** Ficha curta de um vídeo para o prompt da síntese (o prompt com 120 vídeos tem de caber). */
export function fichaCurta(id: number, nome: string, f: FichaVideo): string {
  const blocos = f.blocos.map((b) => `${b.nome} ${b.inicioSeg.toFixed(0)}-${b.fimSeg.toFixed(0)}s`).join(' | ')
  const licoes = f.licoes.map((l) => `${l.titulo} (${l.segundo.toFixed(0)}s)`).join(' | ')
  return [
    `### id ${id}: ${nome.slice(0, 80)}`,
    `gancho (${f.gancho.tipo}, até ${f.gancho.ateSeg.toFixed(0)}s): ${f.gancho.texto}`,
    `blocos: ${blocos}`,
    `cortes/min: ${f.cortesPorMinuto} · legendas: ${f.legendas} · som: ${f.som}`,
    `visual: ${f.visual} · cta: ${f.cta}`,
    `porque funciona: ${f.porqueFunciona}`,
    `lições: ${licoes}`,
  ].join('\n').slice(0, 1400)
}

// ── serviço ─────────────────────────────────────────────────────────────────────────────────────

interface LinhaVideo {
  analise_id: number
  estado: 'fila' | 'pronto' | 'erro'
  dados: string | null
  tempos: string | null
  duracao: number | null
  erro: string | null
}

export function registarEstudo(d: DepsEstudo): { arrancar(): void } {
  mkdirSync(d.pasta, { recursive: true })
  let pausado = d.lerConfig('estudo_pausado') === '1'
  let atual: string | null = null
  let atualId: number | null = null
  let aSintetizar = false
  let aviso: string | null = null
  let aCorrer = false
  let novosDesdeSintese = 0
  const duracoes: number[] = []

  const db = d.db
  const regrasTodas = (): RegraEstudo[] =>
    (db.prepare('SELECT id, texto, alvo, ativa, suporte FROM estudo_regra ORDER BY suporte DESC, id').all() as Array<{ id: number; texto: string; alvo: string; ativa: number; suporte: number }>)
      .filter((r) => ehAlvo(r.alvo))
      .map((r) => ({ id: r.id, texto: r.texto, alvo: r.alvo as AlvoRegra, ativa: r.ativa === 1, suporte: r.suporte }))
  fonteRegras = regrasTodas

  const videosAnalisados = (): Analise[] => d.analises().filter((a) => a.tipo === 'video' && a.estado === 'pronto' && !!a.pastaVideo)
  const nomes = (): Map<number, Analise> => new Map(videosAnalisados().map((a) => [a.id, a]))

  /** Junta à fila os vídeos analisados que ainda não têm linha. */
  function sincronizar(): void {
    const ins = db.prepare("INSERT OR IGNORE INTO estudo_video (analise_id, estado) VALUES (?, 'fila')")
    const tx = db.transaction((ids: number[]) => {
      for (const id of ids) ins.run(id)
    })
    tx(videosAnalisados().map((a) => a.id))
  }

  function estado(): EstadoEstudo {
    const c = db.prepare('SELECT estado, COUNT(*) n FROM estudo_video GROUP BY estado').all() as Array<{ estado: string; n: number }>
    const n = (e: string): number => c.find((x) => x.estado === e)?.n ?? 0
    const total = n('fila') + n('pronto') + n('erro')
    const media = duracoes.length ? duracoes.reduce((a, b) => a + b, 0) / duracoes.length : 45
    const ult = db.prepare('SELECT MAX(criado_em) m FROM estudo_padrao').get() as { m: string | null }
    return {
      total,
      estudados: n('pronto'),
      naFila: n('fila'),
      erros: n('erro'),
      pausado,
      atual,
      etaSeg: n('fila') ? Math.round(n('fila') * media) : null,
      aSintetizar,
      ultimaSintese: ult.m,
      aviso,
    }
  }
  const emitir = (): void => d.emitir({ tipo: 'estado', estado: estado() })

  const dirVideo = (id: number): string => join(d.pasta, String(id))
  const frameUrl = (id: number, i: number): string => {
    const f = join(dirVideo(id), `f${String(i).padStart(2, '0')}.jpg`)
    try {
      return existsSync(f) ? `data:image/jpeg;base64,${readFileSync(f).toString('base64')}` : ''
    } catch {
      return ''
    }
  }
  const linha = (id: number): LinhaVideo | undefined => db.prepare('SELECT * FROM estudo_video WHERE analise_id = ?').get(id) as LinhaVideo | undefined
  const temposDe = (l: LinhaVideo | undefined): number[] => {
    try {
      const t = JSON.parse(l?.tempos ?? '[]') as unknown
      return Array.isArray(t) ? t.filter((x): x is number => typeof x === 'number') : []
    } catch {
      return []
    }
  }
  function exemplo(id: number, segundo: number, mapa: Map<number, Analise>): ExemploEstudo | null {
    const a = mapa.get(id)
    const l = linha(id)
    if (!a || !l || l.estado !== 'pronto') return null
    const t = temposDe(l)
    return { analiseId: id, segundo, nome: a.nome, img: t.length ? frameUrl(id, framePerto(t, segundo)) : '' }
  }

  // ── estudar um vídeo ──
  async function estudarUm(a: Analise, chave: string): Promise<void> {
    const video = videoNaPasta(a.pastaVideo)
    if (!video) throw new Error('Não encontrei o ficheiro do vídeo na pasta da análise.')
    const info = await correr(d.ffmpeg, ['-hide_banner', '-i', video], 30_000)
    const duracao = duracaoDoFfmpeg(info.err)
    if (!(duracao > 0)) throw new Error('O ffmpeg não conseguiu ler a duração do vídeo.')
    const dir = dirVideo(a.id)
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    const tempos = temposFrames(duracao, N_FRAMES)
    const ok: number[] = []
    for (let i = 0; i < tempos.length; i++) {
      const dest = join(dir, `f${String(i).padStart(2, '0')}.jpg`)
      const r = await correr(d.ffmpeg, ['-hide_banner', '-v', 'error', '-ss', (tempos[i] ?? 0).toFixed(2), '-i', video, '-frames:v', '1', '-vf', `scale=${LARGURA}:-2`, '-q:v', '5', '-y', dest], 60_000).catch(() => ({ codigo: 1, err: '' }))
      if (r.codigo === 0 && existsSync(dest)) ok.push(i)
    }
    if (!ok.length) throw new Error('Não consegui tirar frames do vídeo.')
    const media: Array<{ mime: string; base64: string }> = ok.map((i) => ({ mime: 'image/jpeg', base64: readFileSync(join(dir, `f${String(i).padStart(2, '0')}.jpg`)).toString('base64') }))
    const audio = join(dir, 'audio.mp3')
    const ra = await correr(d.ffmpeg, ['-hide_banner', '-v', 'error', '-i', video, '-t', String(MAX_AUDIO_SEG), '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k', '-y', audio], 180_000).catch(() => ({ codigo: 1, err: '' }))
    const temAudio = ra.codigo === 0 && existsSync(audio) && statSync(audio).size > 0 && statSync(audio).size <= MAX_AUDIO
    if (temAudio) media.push({ mime: 'audio/mp3', base64: readFileSync(audio).toString('base64') })
    let transcricao = ''
    try {
      const tf = join(a.pastaVideo ?? '', 'transcricao.txt')
      if (existsSync(tf)) transcricao = readFileSync(tf, 'utf8').slice(0, 5000)
    } catch {
      /* sem transcrição */
    }
    const lista = ok.map((i, k) => `F${k + 1} = ${(tempos[i] ?? 0).toFixed(1)} s`).join(', ')
    const prompt = [
      `VÍDEO: ${a.nome}`,
      a.descricao ? `LEGENDA DO POST: ${a.descricao.slice(0, 600)}` : '',
      `DURAÇÃO: ${duracao.toFixed(1)} s`,
      `FRAMES por ordem: ${lista}`,
      temAudio ? `Depois das imagens vem o áudio ${duracao > MAX_AUDIO_SEG ? `dos primeiros ${Math.round(MAX_AUDIO_SEG / 60)} min` : 'do vídeo inteiro'} (voz, música, efeitos).` : 'Sem áudio disponível: estuda só as imagens.',
      transcricao ? `TRANSCRIÇÃO:\n${transcricao}` : '',
      'Devolve a ficha de estudo deste vídeo.',
    ].filter(Boolean).join('\n')
    try {
      const bruto = await comCadeia((modelo) => gerarGemini({ chave, modelo, prompt, sistema: SISTEMA_VER, schema: SCHEMA_VER, imagens: media, temperatura: 0.3, timeoutMs: 180_000 }))
      const ficha = limparFicha(JSON.parse(bruto), duracao)
      const temposOk = ok.map((i) => tempos[i] ?? 0)
      // os frames passam a f00..fNN contíguos (os que falharam saem)
      ok.forEach((i, k) => {
        if (i !== k) {
          const de = join(dir, `f${String(i).padStart(2, '0')}.jpg`)
          const para = join(dir, `f${String(k).padStart(2, '0')}.jpg`)
          try {
            rmSync(para, { force: true })
            renameSync(de, para)
          } catch {
            /* mantém */
          }
        }
      })
      db.prepare("UPDATE estudo_video SET estado = 'pronto', dados = ?, tempos = ?, duracao = ?, erro = NULL, acabado_em = datetime('now') WHERE analise_id = ?").run(JSON.stringify(ficha), JSON.stringify(temposOk), duracao, a.id)
    } finally {
      rmSync(audio, { force: true })
    }
  }

  async function ciclo(): Promise<void> {
    if (aCorrer) return
    aCorrer = true
    try {
      sincronizar()
      for (;;) {
        if (pausado) break
        const prox = db.prepare("SELECT analise_id FROM estudo_video WHERE estado = 'fila' ORDER BY analise_id DESC LIMIT 1").get() as { analise_id: number } | undefined
        if (!prox) break
        const a = nomes().get(prox.analise_id)
        if (!a) {
          db.prepare("UPDATE estudo_video SET estado = 'erro', erro = 'A análise já não existe ou não tem vídeo.' WHERE analise_id = ?").run(prox.analise_id)
          continue
        }
        const chave = await d.chaveGemini()
        if (!chave) {
          aviso = 'Falta a chave do Gemini (Conta → Ligações). O estudo continua quando a puseres.'
          break
        }
        aviso = null
        atual = a.nome
        atualId = a.id
        emitir()
        const t0 = Date.now()
        try {
          await estudarUm(a, chave)
          duracoes.push((Date.now() - t0) / 1000)
          if (duracoes.length > 20) duracoes.shift()
          novosDesdeSintese++
        } catch (e) {
          if (e instanceof QuotaEsgotada) {
            aviso = e.message
            atual = null
            emitir()
            setTimeout(() => void ciclo(), 5 * 60_000)
            return
          }
          db.prepare("UPDATE estudo_video SET estado = 'erro', erro = ? WHERE analise_id = ?").run(((e as Error)?.message ?? 'Erro').slice(0, 300), a.id)
        }
        atual = null
        atualId = null
        emitir()
        if (novosDesdeSintese >= SINTESE_CADA) await sintetizar().catch(() => undefined)
      }
      if (novosDesdeSintese > 0 && !pausado) await sintetizar().catch(() => undefined)
    } finally {
      aCorrer = false
      atual = null
      atualId = null
      emitir()
    }
  }

  async function sintetizar(): Promise<void> {
    if (aSintetizar) return
    const linhas = db.prepare("SELECT analise_id, dados FROM estudo_video WHERE estado = 'pronto' ORDER BY analise_id").all() as Array<{ analise_id: number; dados: string }>
    if (linhas.length < 3) {
      aviso = 'Preciso de pelo menos 3 vídeos estudados para encontrar padrões.'
      emitir()
      return
    }
    aSintetizar = true
    emitir()
    try {
      const mapa = nomes()
      const fichas = linhas.map((l) => {
        let f: FichaVideo
        try {
          f = limparFicha(JSON.parse(l.dados), 1e6)
        } catch {
          return ''
        }
        return fichaCurta(l.analise_id, mapa.get(l.analise_id)?.nome ?? `vídeo ${l.analise_id}`, f)
      }).filter(Boolean)
      const r = await d.claude({ prompt: `${fichas.length} study sheets:\n\n${fichas.join('\n\n')}`, esquema: ESQ_SINTESE, systemPrompt: SISTEMA_SINTESE })
      if (!r.ok) throw new Error(r.erro ?? 'O Claude não devolveu a síntese.')
      gravarSintese(r.saida, new Set(linhas.map((l) => l.analise_id)))
      novosDesdeSintese = 0
      aviso = null
    } catch (e) {
      aviso = `Síntese falhou: ${((e as Error)?.message ?? '').slice(0, 200)}`
    } finally {
      aSintetizar = false
      emitir()
    }
  }

  /** Grava padrões, lições e regras novos. Ids que não são vídeos estudados saem. Lições aprendidas e regras desligadas mantêm-se pelo texto. */
  function gravarSintese(saida: unknown, validos: Set<number>): void {
    const o = (saida ?? {}) as { padroes?: unknown[]; licoes?: unknown[]; regras?: unknown[] }
    const s = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')
    const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
    const aprendidas = new Set((db.prepare('SELECT titulo FROM estudo_licao WHERE aprendida = 1').all() as Array<{ titulo: string }>).map((x) => x.titulo.toLowerCase()))
    const desligadas = new Set((db.prepare('SELECT texto FROM estudo_regra WHERE ativa = 0').all() as Array<{ texto: string }>).map((x) => x.texto.toLowerCase()))
    db.transaction(() => {
      db.prepare('DELETE FROM estudo_padrao').run()
      db.prepare('DELETE FROM estudo_licao').run()
      db.prepare('DELETE FROM estudo_regra').run()
      const ip = db.prepare('INSERT INTO estudo_padrao (categoria, titulo, como, frequencia, exemplos) VALUES (?, ?, ?, ?, ?)')
      for (const p of (o.padroes ?? []).slice(0, 40)) {
        const x = (p ?? {}) as Record<string, unknown>
        const cat = x.categoria
        if (typeof cat !== 'string' || !(CATEGORIAS_ESTUDO as readonly string[]).includes(cat)) continue
        const ids = [...new Set((Array.isArray(x.ids) ? x.ids : []).filter((i): i is number => typeof i === 'number' && validos.has(i)))]
        if (ids.length < 2 || !s(x.titulo, 120)) continue
        const ex = (Array.isArray(x.exemplos) ? x.exemplos : [])
          .map((e) => (e ?? {}) as Record<string, unknown>)
          .filter((e) => typeof e.id === 'number' && validos.has(e.id))
          .slice(0, 4)
          .map((e) => ({ id: e.id as number, segundo: Math.max(0, n(e.segundo)) }))
        ip.run(cat, s(x.titulo, 120), s(x.como, 500), ids.length, JSON.stringify(ex.length ? ex : ids.slice(0, 3).map((id) => ({ id, segundo: 1 }))))
      }
      const il = db.prepare('INSERT INTO estudo_licao (titulo, porque, analise_id, segundo, aprendida) VALUES (?, ?, ?, ?, ?)')
      for (const l of (o.licoes ?? []).slice(0, 40)) {
        const x = (l ?? {}) as Record<string, unknown>
        const titulo = s(x.titulo, 160)
        if (!titulo) continue
        const id = typeof x.id === 'number' && validos.has(x.id) ? x.id : null
        il.run(titulo, s(x.porque, 600), id, id === null ? null : Math.max(0, n(x.segundo)), aprendidas.has(titulo.toLowerCase()) ? 1 : 0)
      }
      const ir = db.prepare('INSERT INTO estudo_regra (texto, alvo, ativa, suporte) VALUES (?, ?, ?, ?)')
      for (const r of (o.regras ?? []).slice(0, 30)) {
        const x = (r ?? {}) as Record<string, unknown>
        const texto = s(x.texto, 300)
        if (!texto || !ehAlvo(x.alvo)) continue
        ir.run(texto, x.alvo, desligadas.has(texto.toLowerCase()) ? 0 : 1, Math.max(0, Math.min(validos.size, Math.round(n(x.suporte)))))
      }
    })()
  }

  // ── leituras ──
  function padroes(): PadraoEstudo[] {
    const mapa = nomes()
    return (db.prepare('SELECT * FROM estudo_padrao ORDER BY frequencia DESC, id').all() as Array<{ id: number; categoria: CategoriaEstudo; titulo: string; como: string; frequencia: number; exemplos: string }>).map((p) => {
      let ex: Array<{ id: number; segundo: number }> = []
      try {
        ex = JSON.parse(p.exemplos) as typeof ex
      } catch {
        /* vazio */
      }
      return { id: p.id, categoria: p.categoria, titulo: p.titulo, como: p.como, frequencia: p.frequencia, exemplos: ex.map((e) => exemplo(e.id, e.segundo, mapa)).filter((e): e is ExemploEstudo => !!e) }
    })
  }
  function licoes(): LicaoEstudo[] {
    const mapa = nomes()
    return (db.prepare('SELECT * FROM estudo_licao ORDER BY aprendida, id').all() as Array<{ id: number; titulo: string; porque: string; analise_id: number | null; segundo: number | null; aprendida: number }>).map((l) => ({
      id: l.id,
      titulo: l.titulo,
      porque: l.porque,
      exemplo: l.analise_id === null ? null : exemplo(l.analise_id, l.segundo ?? 0, mapa),
      aprendida: l.aprendida === 1,
    }))
  }
  function videos(): VideoEstudo[] {
    sincronizar()
    const mapa = nomes()
    return (db.prepare('SELECT analise_id, estado, erro, tempos FROM estudo_video ORDER BY analise_id DESC').all() as LinhaVideo[]).map((l) => {
      const t = temposDe(l)
      return {
        analiseId: l.analise_id,
        nome: mapa.get(l.analise_id)?.nome ?? `Vídeo ${l.analise_id}`,
        estado: atualId === l.analise_id && l.estado === 'fila' ? 'a-estudar' : l.estado,
        erro: l.erro,
        img: t.length ? frameUrl(l.analise_id, Math.floor(t.length / 3)) : '',
      }
    })
  }
  function detalhe(id: number): DetalheEstudo | null {
    const l = linha(id)
    const a = nomes().get(id)
    if (!l || !a || l.estado !== 'pronto' || !l.dados) return null
    const t = temposDe(l)
    return {
      analiseId: id,
      nome: a.nome,
      alvo: a.alvo,
      video: videoNaPasta(a.pastaVideo) ? `elite-rev://video/${id}` : null,
      ficha: limparFicha(JSON.parse(l.dados), l.duracao ?? 1e6),
      frames: t.map((s, i) => ({ segundo: s, img: frameUrl(id, i) })),
    }
  }

  const idOk = (v: unknown): number => {
    if (typeof v !== 'number' || !Number.isInteger(v) || v <= 0) throw new Error('id inválido')
    return v
  }

  d.ipcMain.handle('estudo:estado', () => estado())
  d.ipcMain.handle('estudo:padroes', () => padroes())
  d.ipcMain.handle('estudo:licoes', () => licoes())
  d.ipcMain.handle('estudo:regras', () => regrasTodas())
  d.ipcMain.handle('estudo:videos', () => videos())
  d.ipcMain.handle('estudo:detalhe', (_e, id: unknown) => detalhe(idOk(id)))
  d.ipcMain.handle('estudo:pausar', (_e, p: unknown) => {
    pausado = p === true
    d.gravarConfig('estudo_pausado', pausado ? '1' : '0')
    if (!pausado) void ciclo()
    return estado()
  })
  d.ipcMain.handle('estudo:sintetizar', () => {
    void sintetizar()
    return estado()
  })
  d.ipcMain.handle('estudo:reestudar', (_e, id: unknown) => {
    db.prepare("UPDATE estudo_video SET estado = 'fila', erro = NULL WHERE analise_id = ?").run(idOk(id))
    void ciclo()
    return estado()
  })
  d.ipcMain.handle('estudo:marcarLicao', (_e, id: unknown, v: unknown) => {
    db.prepare('UPDATE estudo_licao SET aprendida = ? WHERE id = ?').run(v === true ? 1 : 0, idOk(id))
  })
  d.ipcMain.handle('estudo:ativarRegra', (_e, id: unknown, v: unknown) => {
    db.prepare('UPDATE estudo_regra SET ativa = ? WHERE id = ?').run(v === true ? 1 : 0, idOk(id))
  })

  return {
    arrancar(): void {
      // erros de rede de sessões anteriores voltam à fila
      db.prepare("UPDATE estudo_video SET estado = 'fila', erro = NULL WHERE estado = 'erro' AND (erro LIKE '%fetch failed%' OR erro LIKE '%demorou demasiado%' OR erro LIKE '%Falha de rede%' OR erro LIKE '%high demand%' OR erro LIKE '%sobrecarregado%')").run()
      // depois do arranque, para não pesar na abertura; depois volta a ver a cada 10 min (análises novas entram sozinhas)
      setTimeout(() => void ciclo(), 20_000)
      setInterval(() => void ciclo(), 10 * 60_000)
    },
  }
}
