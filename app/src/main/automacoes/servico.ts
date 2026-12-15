// Automações Instagram (tipo ManyChat), lado da app: as regras ficam no PC (config_app 'ig_regras').
// A ligação ao agendador na nuvem (agendador/src/ig) entra depois: aí cada regra guardada sobe para o Worker
// e os números vêm de lá. Até lá `ligado` é false e o ecrã diz o que falta.
import { ID_REGRA_RE, MAX_REGRAS_LOCAIS, validarRegraLocal, type EstadoAutomacoes, type RegraLocal } from '../../shared/ig-automacoes'

export const CHAVE_REGRAS = 'ig_regras'

export interface DepsAutomacoes {
  ipcMain: { handle(canal: string, f: (e: unknown, ...a: unknown[]) => unknown): void }
  lerConfig: (chave: string) => string | null
  gravarConfig: (chave: string, valor: string) => void
}

export function criarAutomacoes(d: Pick<DepsAutomacoes, 'lerConfig' | 'gravarConfig'>) {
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

  return {
    estado: (): EstadoAutomacoes => ({ regras: ler(), ligado: false, numeros: {} }),
    guardar: (v: unknown): { ok: true; regra: RegraLocal } | { ok: false; erro: string } => {
      const r = validarRegraLocal(v)
      if (!r.ok) return r
      const lista = ler()
      const i = lista.findIndex((x) => x.regra.id === r.valor.regra.id)
      if (i < 0 && lista.length >= MAX_REGRAS_LOCAIS) return { ok: false, erro: `Máximo de ${MAX_REGRAS_LOCAIS} regras. Apaga uma antes de criar outra.` }
      if (i < 0) lista.push(r.valor)
      else lista[i] = r.valor
      gravar(lista)
      return { ok: true, regra: r.valor }
    },
    apagar: (id: unknown): void => {
      if (typeof id !== 'string' || !ID_REGRA_RE.test(id)) throw new Error('Regra inválida.')
      gravar(ler().filter((x) => x.regra.id !== id))
    },
  }
}

export function registarAutomacoes(d: DepsAutomacoes): ReturnType<typeof criarAutomacoes> {
  const s = criarAutomacoes(d)
  d.ipcMain.handle('automacoes:estado', () => s.estado())
  d.ipcMain.handle('automacoes:guardar', (_e, r) => s.guardar(r))
  d.ipcMain.handle('automacoes:apagar', (_e, id) => s.apagar(id))
  return s
}
