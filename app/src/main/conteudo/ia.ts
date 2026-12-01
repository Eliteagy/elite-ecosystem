import { CADEIA_GUIOES, ErroGemini, gerarGemini, type SchemaGemini } from '../elite/gemini'
import type { Filtro } from '../filtro'

export interface DepsIA {
  chave: () => Promise<string | null>
  filtro: () => Filtro
  /** Para testes. */
  gerar?: typeof gerarGemini
}

/** Regras comuns a todo o texto da área Conteúdo. */
export const REGRAS_PT = `Escreves em português europeu (PT-PT) falado e natural: "tu" (nunca "você"), "estás a fazer" (nunca "estás fazendo"), "telemóvel", "ecrã", "equipa".
Nada de clichés de IA ("no mundo de hoje", "descobre o segredo", "revolucionário", "desbloqueia"). Frases curtas. Máximo um ponto de exclamação.
Nunca inventes números, resultados ou nomes de clientes: quando faltar um dado, usa [colchetes] para o dono preencher.`

const hoje = (): string => new Date().toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' })

/**
 * Pede JSON ao Gemini com a cadeia de modelos (Pro → Flash). Quota/modelo indisponível passa ao seguinte;
 * JSON inválido tenta mais uma vez o mesmo modelo. `ler` valida e normaliza (lança se faltar algo).
 */
export async function gerarJson<T>(d: DepsIA, o: { prompt: string; sistema: string; schema: SchemaGemini; ler: (x: unknown) => T; temperatura?: number }): Promise<{ valor: T; modelo: string }> {
  const chave = await d.chave()
  if (!chave) throw new Error('Falta a chave do Gemini. Põe-na em Ligações.')
  const gerar = d.gerar ?? gerarGemini
  const sistema = `${o.sistema}\n\n${REGRAS_PT}\nDATA DE HOJE: ${hoje()}.`
  let ultimo: unknown
  for (const modelo of CADEIA_GUIOES) {
    for (let t = 0; t < 2; t++) {
      try {
        const bruto = await gerar({ chave, modelo, prompt: o.prompt, sistema, schema: o.schema, temperatura: o.temperatura ?? 0.9 })
        return { valor: o.ler(JSON.parse(bruto)), modelo }
      } catch (e) {
        ultimo = e
        if (e instanceof ErroGemini && (e.passarAoSeguinte || e.estado === 504)) break
        if (e instanceof ErroGemini && (e.estado === 400 || e.estado === 401 || e.estado === 403)) throw e
      }
    }
  }
  throw ultimo instanceof Error ? ultimo : new Error('A IA não respondeu.')
}

/** Problemas de PT-PT num texto (lista vazia = limpo). */
export function problemasPt(filtro: Filtro, texto: string, marca?: string): string[] {
  const r = filtro.verificar(texto, marca)
  const l = r.bloqueios.map((b) => `${b.porque}${b.trocar ? ` (troca por: ${b.trocar})` : ''}`)
  if (r.exclamacoes > 1) l.push('Demasiados pontos de exclamação.')
  return l
}

export const descricaoCliente = (c: { cliente: string; nicho: string; publico: string; oferta: string }): string =>
  [`CLIENTE: ${c.cliente || 'Elite Agency'}`, `NICHO: ${c.nicho || 'geral'}`, c.publico ? `PÚBLICO: ${c.publico}` : '', c.oferta ? `OFERTA: ${c.oferta}` : ''].filter(Boolean).join('\n')
