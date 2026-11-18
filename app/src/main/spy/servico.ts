// Servico do Spy: grava a recomendacao (BD + pasta referencias/recomendacoes/<id>/), junta os exemplos do Telegram, lista por espaco.
// Nao toca em rede nem em Electron: o PNG chega ja capturado. O que vem da pagina da Meta e dado, nunca codigo.
import { createHash, randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'
import type { SqliteRepo } from '../db/sqlite'
import { ESTADOS_REC, ESTILOS_PADRAO, lerIndexTelegram, ORIGENS, SEGUIDOS_LR, slugPasta, TIPOS_REC, urlBibliotecaMeta, type EntradaRec, type EstadoRec, type Recomendacao, type Seguido } from '../../shared/spy'

export interface DepsSpy {
  repo: SqliteRepo
  /** referencias/recomendacoes */
  pasta: string
  /** referencias/telegram */
  pastaTelegram: string
  agora?: () => Date
}

const EXT_MIDIA = new Set(['.mp4', '.mov', '.webm', '.png', '.jpg', '.jpeg', '.webp', '.gif'])
const EXT_VIDEO = new Set(['.mp4', '.mov', '.webm'])
const limita = (v: unknown, n: number): string => (typeof v === 'string' ? v.trim().slice(0, n) : '')

export class ServicoSpy {
  private readonly agora: () => Date
  constructor(private readonly d: DepsSpy) {
    this.agora = d.agora ?? (() => new Date())
  }

  /** Seguidos de partida da LR (a Segundo fica vazia). Idempotente. */
  semear(): void {
    const lr = this.d.repo.espacoPorNome('Espaço Exemplo')
    if (lr == null) return
    const tem = new Set(this.d.repo.listarSeguidos(lr).map((s) => s.nome))
    for (const n of SEGUIDOS_LR) if (!tem.has(n)) this.d.repo.seguirAnunciante(lr, n, urlBibliotecaMeta(n))
  }

  estilos(): string[] {
    try {
      const l = JSON.parse(this.d.repo.lerConfig('spy_estilos') ?? 'null') as unknown
      if (Array.isArray(l)) return l.filter((x): x is string => typeof x === 'string' && x.trim() !== '')
    } catch {
      // config ilegivel: volta aos de partida
    }
    return [...ESTILOS_PADRAO]
  }
  guardarEstilos(lista: unknown): string[] {
    const l = (Array.isArray(lista) ? lista : []).map((x) => limita(x, 40)).filter(Boolean)
    const unicos = [...new Set(l)].slice(0, 40)
    this.d.repo.gravarConfig('spy_estilos', JSON.stringify(unicos))
    return unicos
  }

  /** Pasta da recomendacao, SEMPRE dentro de `pasta`: id fora do padrao e recusado. */
  pastaDe(id: string): string {
    if (!slugPasta(id)) throw new Error('invalid id')
    const raiz = resolve(this.d.pasta)
    const p = resolve(raiz, id)
    if (!p.startsWith(raiz + sep)) throw new Error('invalid path')
    return p
  }

  /** `png` = captura da regiao; `anexo` = ficheiro arrastado (copiado para a pasta). */
  guardar(e: EntradaRec, png?: Buffer | null, anexo?: string | null): Recomendacao {
    if (!Number.isInteger(e.espacoId)) throw new Error('invalid space')
    if (!(ORIGENS as readonly string[]).includes(e.origem)) throw new Error('invalid origin')
    const id = `rec-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`
    const dir = this.pastaDe(id)
    const ficheiros: string[] = []
    mkdirSync(dir, { recursive: true })
    if (png && png.length > 0) {
      writeFileSync(join(dir, 'ref.png'), png)
      ficheiros.push('ref.png')
    }
    if (anexo) {
      const ext = extname(anexo).toLowerCase()
      if (!EXT_MIDIA.has(ext) || !existsSync(anexo) || !statSync(anexo).isFile()) throw new Error('invalid file')
      const nome = (EXT_VIDEO.has(ext) ? 'video' : 'ref-ficheiro') + ext
      copyFileSync(anexo, join(dir, nome))
      ficheiros.push(nome)
    }
    const tipo = (TIPOS_REC as readonly string[]).includes(e.tipo ?? '') ? e.tipo : 'estatico'
    const dias = typeof e.dias === 'number' && Number.isFinite(e.dias) && e.dias >= 0 ? Math.floor(e.dias) : null
    const inicio = typeof e.inicio === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.inicio) ? e.inicio : null
    const norm: EntradaRec = {
      espacoId: e.espacoId,
      origem: e.origem,
      url: limita(e.url, 600),
      anunciante: limita(e.anunciante, 120),
      inicio,
      dias,
      tipo,
      estilos: (Array.isArray(e.estilos) ? e.estilos : []).map((x) => limita(x, 40)).filter(Boolean).slice(0, 12),
      nota: limita(e.nota, 1000),
      chave: e.chave,
      ficheiros,
    }
    const r = this.d.repo.inserirRecomendacao(id, norm, this.agora().toISOString())
    if (!r) throw new Error('duplicate')
    writeFileSync(join(dir, 'meta.json'), JSON.stringify(r, null, 2))
    return r
  }

  listar(espacoId: number): Recomendacao[] {
    return this.d.repo.listarRecomendacoes(espacoId)
  }
  contarNovos(espacoId: number): number {
    return this.d.repo.listarRecomendacoes(espacoId).filter((r) => r.estado === 'novo').length
  }
  mudarEstado(espacoId: number, id: string, estado: unknown): Recomendacao {
    if (!(ESTADOS_REC as readonly string[]).includes(estado as string)) throw new Error('invalid status')
    const r = this.d.repo.estadoRecomendacao(espacoId, id, estado as EstadoRec)
    if (!r) throw new Error('recommendation not found in this space')
    if (r.origem !== 'telegram') writeFileSync(join(this.pastaDe(id), 'meta.json'), JSON.stringify(r, null, 2))
    return r
  }

  /** Caminho da imagem de uma recomendacao (para o protocolo adscale-rec). Nunca sai de `pasta` / `pastaTelegram`. */
  caminhoImagem(id: string): string | null {
    if (!slugPasta(id)) return null
    const r = this.d.repo.obterRecomendacao(id)
    if (!r) return null
    const img = r.ficheiros.find((f) => /\.(png|jpe?g|webp|gif)$/i.test(f))
    if (!img) return null
    const base = resolve(r.origem === 'telegram' ? this.d.pastaTelegram : this.pastaDe(id))
    const p = resolve(base, img)
    return p.startsWith(base + sep) && existsSync(p) ? p : null
  }

  /** Junta o INDEX.jsonl do Telegram a MESMA lista. Idempotente: a chave telegram:<ficheiro> impede duplicados. */
  importarTelegram(espacoPadrao: number): { novos: number; total: number } {
    const idx = join(this.d.pastaTelegram, 'INDEX.jsonl')
    if (!existsSync(idx)) return { novos: 0, total: 0 }
    const linhas = lerIndexTelegram(readFileSync(idx, 'utf8'))
    let novos = 0
    for (const l of linhas) {
      const espacoId = (l.espaco ? this.d.repo.espacoPorNome(l.espaco) : null) ?? espacoPadrao
      const id = `rec-tg-${createHash('sha1').update(l.ficheiro).digest('hex').slice(0, 12)}`
      const quando = l.data && !Number.isNaN(Date.parse(l.data)) ? new Date(l.data).toISOString() : this.agora().toISOString()
      const r = this.d.repo.inserirRecomendacao(
        id,
        { espacoId, origem: 'telegram', url: l.url, anunciante: l.autor, tipo: /\.(mp4|mov|webm)$/i.test(l.ficheiro) ? 'video' : 'estatico', nota: l.nota, chave: `telegram:${l.ficheiro}`, ficheiros: [l.ficheiro] },
        quando,
      )
      if (r) novos++
    }
    return { novos, total: linhas.length }
  }

  seguidos(espacoId: number): Seguido[] {
    return this.d.repo.listarSeguidos(espacoId)
  }
  seguir(espacoId: number, nome: unknown): Seguido[] {
    const n = limita(nome, 80)
    if (!n) throw new Error('invalid name')
    this.d.repo.seguirAnunciante(espacoId, n, urlBibliotecaMeta(n))
    return this.seguidos(espacoId)
  }
  arquivarSeguido(espacoId: number, id: number): Seguido[] {
    this.d.repo.arquivarSeguido(espacoId, id)
    return this.seguidos(espacoId)
  }
  visitar(espacoId: number, id: number, novos: number | null): Seguido[] {
    this.d.repo.visitarSeguido(espacoId, id, this.agora().toISOString(), novos)
    return this.seguidos(espacoId)
  }
}
