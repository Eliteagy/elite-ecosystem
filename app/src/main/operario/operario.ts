import type { EventoOperario, Tarefa } from '../../shared/tipos'
import type { Repo } from '../db/repo'

export type Handler = (payload: unknown) => Promise<unknown>

export const CONCORRENCIA = 2

const temOkFalso = (r: unknown): r is { ok: false; erro?: { mensagem?: string } } =>
  typeof r === 'object' && r !== null && (r as { ok?: unknown }).ok === false

/** Operario no processo main: fila -> a_correr -> feita|falhou, concorrencia 2, retoma orfas ao arrancar. */
export class Operario {
  private ativos = 0
  private readonly esperas = new Map<number, (t: Tarefa) => void>()

  constructor(
    private readonly repo: Repo,
    private readonly handlers: Record<string, Handler>,
    private readonly aoEvento: (e: EventoOperario) => void = () => undefined,
    private readonly concorrencia = CONCORRENCIA,
  ) {}

  arrancar(): number {
    const n = this.repo.retomarOrfas()
    this.bombear()
    return n
  }

  /** Cria a tarefa e resolve quando termina (feita ou falhou). */
  submeter(tipo: string, payload: unknown): Promise<Tarefa> {
    const t = this.repo.criarTarefa(tipo, payload)
    this.aoEvento({ tarefaId: t.id, tipo, estado: 'fila' })
    const p = new Promise<Tarefa>((res) => this.esperas.set(t.id, res))
    this.bombear()
    return p
  }

  get emCurso(): number {
    return this.ativos
  }

  private bombear(): void {
    while (this.ativos < this.concorrencia) {
      const t = this.repo.reclamarProxima()
      if (!t) return
      this.ativos++
      this.aoEvento({ tarefaId: t.id, tipo: t.tipo, estado: 'a_correr' })
      void this.executar(t)
    }
  }

  private async executar(t: Tarefa): Promise<void> {
    try {
      const h = this.handlers[t.tipo]
      if (!h) throw new Error(`no handler for task type "${t.tipo}"`)
      const r = await h(JSON.parse(t.payload) as unknown)
      if (temOkFalso(r)) this.repo.marcarFalhou(t.id, r.erro?.mensagem ?? 'task reported ok=false', r)
      else this.repo.marcarFeita(t.id, r)
    } catch (e) {
      this.repo.marcarFalhou(t.id, e instanceof Error ? e.message : String(e))
    } finally {
      this.ativos--
      const final = this.repo.obterTarefa(t.id) as Tarefa
      this.aoEvento({ tarefaId: t.id, tipo: t.tipo, estado: final.estado })
      const res = this.esperas.get(t.id)
      this.esperas.delete(t.id)
      res?.(final)
      this.bombear()
    }
  }
}
