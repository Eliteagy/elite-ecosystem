import type { CamposCriativo, FiltroCriativo } from '../../shared/tipos'
import { camposDeTexto, modeloPorId, textoDoCampo } from '../../shared/criativos/templates'
import { semMarcacao } from '../../shared/criativos/rico'
import type { Filtro } from '../filtro'

/** Filtro PT-PT campo a campo, sobre o texto SEM marcacao. Modelo desconhecido bloqueia (falha fechado). */
export function verificarCriativo(filtro: Filtro, modeloId: string, campos: CamposCriativo, marcaId?: string): FiltroCriativo {
  const m = modeloPorId(modeloId)
  if (!m) return { campos: { _modelo: { rotulo: 'Template', bloqueios: [{ id: 'modelo-desconhecido', categoria: 'sistema', porque: `Unknown template "${modeloId}".` }], avisos: [], exclamacoes: 0, bloqueado: true } }, bloqueado: true }
  const out: FiltroCriativo['campos'] = {}
  let bloqueado = false
  for (const f of camposDeTexto(m)) {
    const texto = semMarcacao(textoDoCampo(campos, f.id))
    if (!texto.trim()) continue
    const r = filtro.verificar(texto, marcaId)
    out[f.id] = { rotulo: f.rotulo, bloqueios: r.bloqueios, avisos: r.avisos, exclamacoes: r.exclamacoes, bloqueado: r.bloqueado }
    if (r.bloqueado) bloqueado = true
  }
  return { campos: out, bloqueado }
}
