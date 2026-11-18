import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Filtro PT-PT da AdscaleAI (passo 4 do pipeline). Fonte unica das regras: cerebro/conhecimento/proibidas-pt.json + marcas.json,
 * lidos em tempo de execucao. A compilacao dos padroes e IDENTICA a compilar() de verificar-filtro.cjs (ver "leitura" em
 * proibidas-pt.json): cada \b passa a fronteira de palavra Unicode e a flag e 'iu'. Sem isto "voce" com acento nunca casa.
 */

const W = '[\\p{L}\\p{N}_]'
export const compilar = (p: string): RegExp => new RegExp(p.replace(/\\b/g, `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`), 'iu')

export interface RegraBruta {
  id: string
  categoria: string
  nivel: 'bloqueia' | 'aviso'
  padrao: string
  porque: string
  trocar?: string
}
export interface MarcaBruta {
  proibido?: Array<{ padrao: string; porque: string }>
}
export interface ItemFiltro {
  id: string
  categoria: string
  porque: string
  trocar?: string
}
export interface ResultadoFiltro {
  bloqueios: ItemFiltro[]
  avisos: ItemFiltro[]
  exclamacoes: number
  /** Qualquer bloqueio, ou mais "!" do que limites.exclamacoes_max. */
  bloqueado: boolean
}

interface RegraCompilada extends RegraBruta {
  re: RegExp
}

export class Filtro {
  private readonly regras: RegraCompilada[]
  private readonly marcas: Record<string, RegraCompilada[]>

  constructor(
    regras: RegraBruta[],
    marcas: Record<string, MarcaBruta>,
    private readonly exclamacoesMax: number,
  ) {
    this.regras = regras.map((r) => ({ ...r, re: compilar(r.padrao) }))
    this.marcas = Object.fromEntries(
      Object.entries(marcas).map(([k, m]) => [
        k,
        (m.proibido ?? []).map((p): RegraCompilada => ({ id: `marca-${k}`, categoria: 'marca', nivel: 'bloqueia', padrao: p.padrao, porque: p.porque, re: compilar(p.padrao) })),
      ]),
    )
  }

  temMarca(marcaId: string): boolean {
    return marcaId in this.marcas
  }

  verificar(texto: string, marcaId?: string): ResultadoFiltro {
    const ativas = [...this.regras, ...(marcaId ? (this.marcas[marcaId] ?? []) : [])]
    const itens = ativas.filter((r) => r.re.test(texto))
    const para = (r: RegraCompilada): ItemFiltro => ({ id: r.id, categoria: r.categoria, porque: r.porque, ...(r.trocar ? { trocar: r.trocar } : {}) })
    const bloqueios = itens.filter((r) => r.nivel === 'bloqueia').map(para)
    const avisos = itens.filter((r) => r.nivel === 'aviso').map(para)
    const exclamacoes = (texto.match(/!/g) ?? []).length
    return { bloqueios, avisos, exclamacoes, bloqueado: bloqueios.length > 0 || exclamacoes > this.exclamacoesMax }
  }
}

/** "Espaço Exemplo" -> "espaco-exemplo": a chave usada em marcas.json. */
export const slugMarca = (nome: string): string =>
  nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** Le proibidas-pt.json e marcas.json de <cerebro>/conhecimento. Falha alto: sem filtro nao ha gancho "limpo". */
export function carregarFiltro(cerebro: string): Filtro {
  const dir = join(cerebro, 'conhecimento')
  const regras = JSON.parse(readFileSync(join(dir, 'proibidas-pt.json'), 'utf8')) as { regras: RegraBruta[]; limites?: { exclamacoes_max?: number } }
  const marcas = JSON.parse(readFileSync(join(dir, 'marcas.json'), 'utf8')) as { marcas: Record<string, MarcaBruta> }
  return new Filtro(regras.regras, marcas.marcas, regras.limites?.exclamacoes_max ?? 1)
}
