import type { Dimensao, EstadoValidacao, Veredicto } from './tipos'

export interface DimensaoDef {
  codigo: Dimensao
  nome: string
  pergunta: string
  /** Motivos rapidos de ✗ (VALIDACAO.md §2). */
  motivos: string[]
}

/** Lista inicial das dimensoes que o dono julga (VALIDACAO.md §2). */
export const DIMENSOES: DimensaoDef[] = [
  { codigo: 'i', nome: 'Ideia', pergunta: 'o angulo e o conceito valem a pena?', motivos: ['fraca', 'não é o nosso cliente', 'já vista', 'confusa'] },
  { codigo: 'e', nome: 'Estrutura', pergunta: 'segue uma estrutura dele (E1/E2…) e a ordem certa?', motivos: ['ordem errada', 'falta peça', 'demasiado longa'] },
  { codigo: 'c', nome: 'Copy', pergunta: 'as palavras, o tom, PT-PT', motivos: ['não sou eu', 'abstracta', 'inventada', 'erro de PT'] },
  { codigo: 'd', nome: 'Design', pergunta: 'layout, hierarquia, legibilidade', motivos: ['confuso', 'pouco denso', 'ilegível', 'feio'] },
  { codigo: 'x', nome: 'Criatividade', pergunta: 'pára o scroll? é diferente?', motivos: ['genérico', 'sem gancho', 'igual aos outros'] },
  { codigo: 'r', nome: 'Realismo', pergunta: 'parece um anúncio, post ou story reais?', motivos: ['parece maquete', 'UI falsa', 'foto falsa'] },
]
export const CODIGOS_DIMENSAO: Dimensao[] = DIMENSOES.map((d) => d.codigo)
export const ehDimensao = (v: unknown): v is Dimensao => typeof v === 'string' && (CODIGOS_DIMENSAO as string[]).includes(v)

/**
 * Estado geral a partir do ULTIMO veredicto de cada dimensao (VALIDACAO.md §3), nunca escrito a mao.
 * - nada julgado                          -> por_validar
 * - Ideia ✗                               -> morto
 * - algum ✗ (Ideia ✓ ou ainda por julgar) -> a_refazer
 * - so ✓ e a Ideia julgada (✓)            -> aprovado
 * - so ✓ mas a Ideia por julgar           -> por_validar (nao se aprova sem a Ideia)
 * Fora da letra da spec: ✗ com a Ideia por julgar conta como a_refazer (o Telegram admite "c✗ motivo" sozinho).
 */
export function calcularEstado(ultimos: Partial<Record<Dimensao, Veredicto>>): EstadoValidacao {
  const julgadas = CODIGOS_DIMENSAO.filter((d) => ultimos[d] !== undefined)
  if (julgadas.length === 0) return 'por_validar'
  if (ultimos.i === 'nao') return 'morto'
  if (julgadas.some((d) => ultimos[d] === 'nao')) return 'a_refazer'
  return ultimos.i === 'ok' ? 'aprovado' : 'por_validar'
}
