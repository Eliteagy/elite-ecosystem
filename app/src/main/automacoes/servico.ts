// Automações Instagram (tipo ManyChat), lado da app. As regras ficam sempre no PC (config_app 'ig_regras');
// quando a conta do cliente está ligada, cada regra guardada sobe também para o agendador na nuvem
// (agendador/src/ig), que é quem responde aos comentários com o PC desligado.
// Reaproveita o que o Publicar já tem no cofre: a ligação ao agendador, o token do Instagram e o App Secret da Meta.
import { ID_REGRA_RE, MAX_REGRAS_LOCAIS, validarRegraLocal, type ContaLigada, type EstadoAutomacoes, type NumerosRegra, type RegraLocal } from '../../shared/ig-automacoes'
import { clienteNuvemIg } from './nuvem'

export const CHAVE_REGRAS = 'ig_regras'
export const CHAVE_LIGADAS = 'ig_ligadas'

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>
export interface DepsAutomacoes {
  ipcMain: { handle(canal: string, f: (e: unknown, ...a: unknown[]) => unknown): void }
  lerConfig: (chave: string) => string | null
  gravarConfig: (chave: string, valor: string) => void
  /** Lê uma chave cifrada do cofre da app (null se não existir ou não abrir). */
  lerSegredo?: (chave: string) => Promise<string | null>
  fetcher?: Fetcher
}

const erroDe = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 300)

export function criarAutomacoes(d: Omit<DepsAutomacoes, 'ipcMain'>) {
  const ler = (): RegraLocal[] => {
    try {
      const v = JSON.parse(d.lerConfig(CHAVE_REGRAS) ?? '[]') as unknown
      if (!Array.isArray(v)) return []
      // o que está gravado volta a passar pela validação (pode ter vindo de uma versão antiga)
      return v.flatMap((x) => {
        const r = validarRegraLocal(x)
        return r.ok ? [{ ...r.valor, atualizadaEm: typeof (x as RegraLocal).atualizadaEm === 'string' ? (x as RegraLocal).atualizadaEm : r.valor.atualizadaEm }] : []
      })
    } catch {
      return []
    }
  }
  const gravar = (l: RegraLocal[]): void => d.gravarConfig(CHAVE_REGRAS, JSON.stringify(l))
  const ligadas = (): Record<number, ContaLigada> => {
    try {
      const v = JSON.parse(d.lerConfig(CHAVE_LIGADAS) ?? '{}') as Record<string, ContaLigada>
      const out: Record<number, ContaLigada> = {}
      for (const [k, c] of Object.entries(v)) if (/^\d+$/.test(k) && /^\d{5,30}$/.test(c?.igId ?? '')) out[Number(k)] = { igId: c.igId, nome: String(c.nome ?? '').slice(0, 80) }
      return out
    } catch {
      return {}
    }
  }
  const segredo = async (chave: string): Promise<string | null> => (d.lerSegredo ? d.lerSegredo(chave) : null)
  const nuvem = async () => {
    const t = await segredo('pub_agendador')
    return t && d.fetcher ? clienteNuvemIg(t, d.fetcher) : null
  }

  return {
    async estado(): Promise<EstadoAutomacoes> {
      const contas = ligadas()
      const c = await nuvem().catch(() => null)
      const base: EstadoAutomacoes = { regras: ler(), ligado: !!c, contas, numeros: {}, aviso: null }
      if (!c || !Object.keys(contas).length) return base
      try {
        const remotas = await c.regras()
        const numeros: Record<string, NumerosRegra> = {}
        for (const r of remotas) numeros[r.id] = r.numeros
        return { ...base, numeros }
      } catch (e) {
        return { ...base, aviso: `Não consegui ler os números do agendador: ${erroDe(e)}` }
      }
    },

    /** Liga a conta Instagram de um cliente (a mesma do Publicar) às automações e sobe as regras dela. */
    async ligar(cli: unknown): Promise<{ conta: ContaLigada; aviso: string | null }> {
      const cliente = typeof cli === 'number' && Number.isInteger(cli) && cli >= 0 ? cli : 0
      const c = await nuvem()
      if (!c) throw new Error('Falta a ligação ao agendador na nuvem. Configura-a em Conta → Ligações (Publicar para clientes).')
      const conta = JSON.parse((await segredo(cliente ? `pub_conta_instagram_c${cliente}` : 'pub_conta_instagram')) ?? 'null') as { token?: string; alvo?: string; nome?: string } | null
      if (!conta?.token || !conta.alvo) throw new Error('Esta conta ainda não tem o Instagram ligado. Liga-o primeiro em Conta → Ligações.')
      const app = JSON.parse((await segredo('pub_app_meta')) ?? 'null') as { clientSecret?: string } | null
      if (!app?.clientSecret) throw new Error('Falta o App Secret da Meta em Conta → Ligações → Configurar app.')
      await c.app(app.clientSecret)
      const nome = conta.nome ?? 'Instagram'
      const aviso = await c.conta({ id: conta.alvo, nome, token: conta.token, cliente: String(cliente) })
      const l = { ...ligadas(), [cliente]: { igId: conta.alvo, nome } }
      d.gravarConfig(CHAVE_LIGADAS, JSON.stringify(l))
      // regras que já existiam para este cliente ficam presas a esta conta e sobem
      const lista = ler().map((r) => (r.cliente === cliente ? { ...r, regra: { ...r.regra, conta: conta.alvo! } } : r))
      gravar(lista)
      for (const r of lista.filter((x) => x.cliente === cliente)) await c.guardarRegra(r.regra)
      return { conta: l[cliente]!, aviso }
    },

    async guardar(v: unknown): Promise<{ ok: true; regra: RegraLocal; aviso: string | null } | { ok: false; erro: string }> {
      const r = validarRegraLocal(v)
      if (!r.ok) return r
      const ligada = ligadas()[r.valor.cliente]
      const valor: RegraLocal = { ...r.valor, regra: { ...r.valor.regra, conta: ligada?.igId ?? '' } }
      const lista = ler()
      const i = lista.findIndex((x) => x.regra.id === valor.regra.id)
      if (i < 0 && lista.length >= MAX_REGRAS_LOCAIS) return { ok: false, erro: `Máximo de ${MAX_REGRAS_LOCAIS} regras. Apaga uma antes de criar outra.` }
      if (i < 0) lista.push(valor)
      else lista[i] = valor
      gravar(lista)
      if (!ligada) return { ok: true, regra: valor, aviso: null }
      try {
        const c = await nuvem()
        if (!c) return { ok: true, regra: valor, aviso: 'Guardada no PC, mas falta a ligação ao agendador.' }
        await c.guardarRegra(valor.regra)
        return { ok: true, regra: valor, aviso: null }
      } catch (e) {
        return { ok: true, regra: valor, aviso: `Guardada no PC, mas não subiu para o agendador: ${erroDe(e)}. Carrega em Guardar outra vez.` }
      }
    },

    async apagar(id: unknown): Promise<void> {
      if (typeof id !== 'string' || !ID_REGRA_RE.test(id)) throw new Error('Regra inválida.')
      const r = ler().find((x) => x.regra.id === id)
      gravar(ler().filter((x) => x.regra.id !== id))
      if (r && ligadas()[r.cliente]) await (await nuvem())?.apagarRegra(id)
    },
  }
}

export function registarAutomacoes(d: DepsAutomacoes): ReturnType<typeof criarAutomacoes> {
  const s = criarAutomacoes(d)
  d.ipcMain.handle('automacoes:estado', () => s.estado())
  d.ipcMain.handle('automacoes:guardar', (_e, r) => s.guardar(r))
  d.ipcMain.handle('automacoes:apagar', (_e, id) => s.apagar(id))
  d.ipcMain.handle('automacoes:ligar', (_e, c) => s.ligar(c))
  return s
}
