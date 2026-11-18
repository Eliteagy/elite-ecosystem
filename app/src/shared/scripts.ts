import type { BlocoScript, CorpoScript, CtaScript, EstadoVariante, GanchoScript, VarianteScript } from './tipos'

/** Funcoes puras da matriz de variantes (ganchos x corpos x CTAs). Partilhadas pelo main (migracao, testes) e pelo renderer. */

export const ESTADOS_VARIANTE: EstadoVariante[] = ['idea', 'to-record', 'recorded', 'edited', 'live', 'paused']
export const LIMITE_TESTE = 3

export interface MatrizScript {
  prefixo: string
  ganchos: GanchoScript[]
  corpos: CorpoScript[]
  ctas: CtaScript[]
  variantes: VarianteScript[]
}

export const codigoVariante = (prefixo: string, gancho: string, corpo: string, cta: string): string =>
  `${prefixo.trim().toUpperCase() || 'VAR'}_${gancho}_${corpo}_${cta}`

/** Script de corpo unico (formato antigo): todos os blocos vao para B1 e o ultimo bloco passa a CTA C1. */
export function legadoParaMatriz(blocos: BlocoScript[]): { corpos: CorpoScript[]; ctas: CtaScript[] } {
  if (blocos.length === 0) return { corpos: [], ctas: [] }
  if (blocos.length === 1) return { corpos: [{ id: 'B1', nome: 'Corpo principal', blocos: [...blocos] }], ctas: [] }
  const ultimo = blocos[blocos.length - 1]!
  return {
    corpos: [{ id: 'B1', nome: 'Corpo principal', blocos: blocos.slice(0, -1) }],
    ctas: [{ id: 'C1', texto: ultimo.fala, motion: ultimo.motion }],
  }
}

export function proximoId(prefixo: 'G' | 'B' | 'C', ids: string[]): string {
  let n = ids.length + 1
  while (ids.includes(`${prefixo}${n}`)) n++
  return `${prefixo}${n}`
}

/** Aceitar um gancho gerado: entra como o proximo G (G4...), com o angulo; o resto do script fica igual. */
export function acrescentarGancho<T extends { ganchos: GanchoScript[] }>(s: T, texto: string, angulo?: string): T {
  const id = proximoId('G', s.ganchos.map((g) => g.id))
  return { ...s, ganchos: [...s.ganchos, { id, texto, ...(angulo ? { angulo } : {}) }] }
}

export const totalPossivel = (m: MatrizScript): number => m.ganchos.length * m.corpos.length * m.ctas.length

/** Combinacoes que ainda nao existem como variante (sem duplicar), na ordem G, B, C. */
export function gerarEmFalta(m: MatrizScript): VarianteScript[] {
  const ja = new Set(m.variantes.map((v) => v.codigo))
  const novas: VarianteScript[] = []
  for (const g of m.ganchos)
    for (const b of m.corpos)
      for (const c of m.ctas) {
        const codigo = codigoVariante(m.prefixo, g.id, b.id, c.id)
        if (ja.has(codigo)) continue
        ja.add(codigo)
        novas.push({ codigo, gancho: g.id, corpo: b.id, cta: c.id, estado: 'idea', testar: false, videoPath: null, notas: '' })
      }
  return novas
}

export const emTeste = (m: Pick<MatrizScript, 'variantes'>): VarianteScript[] => m.variantes.filter((v) => v.testar)

/** Variante cujas pecas ja nao existem (foram removidas): fica na lista mas nao conta para gravar. */
export const varianteValida = (m: MatrizScript, v: VarianteScript): boolean =>
  m.ganchos.some((g) => g.id === v.gancho) && m.corpos.some((b) => b.id === v.corpo) && m.ctas.some((c) => c.id === v.cta)

export interface Peca {
  tipo: 'gancho' | 'corpo' | 'cta'
  id: string
}

/** Pecas unicas pedidas pelas variantes com Test=on, em ordem G, B, C. */
export function pecasEmTeste(m: MatrizScript): Peca[] {
  const vs = emTeste(m).filter((v) => varianteValida(m, v))
  const g = new Set(vs.map((v) => v.gancho))
  const b = new Set(vs.map((v) => v.corpo))
  const c = new Set(vs.map((v) => v.cta))
  return [
    ...m.ganchos.filter((x) => g.has(x.id)).map((x): Peca => ({ tipo: 'gancho', id: x.id })),
    ...m.corpos.filter((x) => b.has(x.id)).map((x): Peca => ({ tipo: 'corpo', id: x.id })),
    ...m.ctas.filter((x) => c.has(x.id)).map((x): Peca => ({ tipo: 'cta', id: x.id })),
  ]
}

export function pecaGravada(m: MatrizScript, p: Peca): boolean {
  const lista: Array<{ id: string; gravado?: boolean }> = p.tipo === 'gancho' ? m.ganchos : p.tipo === 'corpo' ? m.corpos : m.ctas
  return lista.find((x) => x.id === p.id)?.gravado === true
}

export const pecasPorGravar = (m: MatrizScript): Peca[] => pecasEmTeste(m).filter((p) => !pecaGravada(m, p))
