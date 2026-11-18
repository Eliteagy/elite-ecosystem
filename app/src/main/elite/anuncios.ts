import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CamposCriativo, CriativoEntrada } from '../../shared/tipos'
import type { PedidoAnuncio } from '../../shared/elite'
import { camposPorOmissao, modeloPorId, type Campo, type Modelo } from '../../shared/criativos/templates'
import { codigoLivre } from '../../shared/criativos/editor'
import type { Filtro } from '../filtro'
import { verificarCriativo } from '../criativos/verificar'
import { CADEIA_GUIOES, ErroGemini, gerarGemini, type SchemaGemini } from './gemini'

/**
 * Elite Ecosystem — anúncios Meta a partir de uma tendência. Escreve os campos de texto de 3 templates
 * do AdscaleAI (seguindo a espinha de 6 peças do cerebro), passa pelo filtro PT-PT campo a campo e grava
 * cada anúncio como rascunho (autor 'motor') na fila Validar. Fotos, cores e escolhas ficam por omissão.
 */

export const TEMPLATES_TENDENCIA = ['pergunta-seca', 'muro', 'vencedor-cor'] as const
const TIPOS_TEXTO = new Set(['texto', 'texto-rico', 'lista'])

const camposEscritos = (m: Modelo): Campo[] => m.campos.filter((c) => TIPOS_TEXTO.has(c.tipo))

function schemaDe(m: Modelo): SchemaGemini {
  const props: Record<string, SchemaGemini> = {}
  for (const c of camposEscritos(m)) {
    const desc = `${c.rotulo}. Máx. ${c.max} caracteres${c.tipo === 'texto-rico' ? '; pode usar **negrito**, ==destaque amarelo==, [[chip preto]]' : ''}.`
    props[c.id] = c.tipo === 'lista'
      ? { type: 'ARRAY', description: `${desc} ${c.itens ?? 2} linhas.`, items: { type: 'STRING' }, maxItems: String(c.itens ?? 2) }
      : { type: 'STRING', description: desc }
  }
  return { type: 'OBJECT', required: Object.keys(props), properties: props }
}

function lerEspinha(cerebro: string): string {
  const f = join(cerebro, 'conhecimento', 'espinha-e-rubrica.md')
  return existsSync(f) ? readFileSync(f, 'utf8') : ''
}

const sistema = (espinha: string): string => `És o copywriter de anúncios Meta da Elite Agency. Escreves anúncios estáticos (imagem com texto) que param o scroll e geram leads.

LÍNGUA: português de Portugal, tratamento por "tu", frases curtas. Nunca "você", gerúndio brasileiro, imperativo formal ("descubra", "clique", "saiba"), clichés de IA ("desbloqueia", "próximo nível", "jornada", "revolucionário") nem promessas ("garantido", "resultados rápidos"). No máximo um ponto de exclamação por campo.

REGRAS:
- Segue a espinha de 6 peças abaixo: Quem (nicho + filtro) → Dor com número que ele reconhece → Agravante → Prova (só se existir; senão salta) → Mecanismo → CTA leve.
- Liga a tendência ao nicho do cliente. A tendência é o gancho; a dor e a oferta são do cliente.
- Nunca afirmes nada sobre pessoas, empresas ou casos reais que não esteja no contexto. Nada de números inventados sobre o cliente: os números da dor são valores que o público reconhece no dia dele, em pergunta.
- Respeita os limites de caracteres de cada campo. Texto na imagem curto (≤ ~25 palavras no total).
- Política Meta: perguntas sobre o NEGÓCIO de quem vê, nunca sobre atributos pessoais (saúde, finanças pessoais, etc.).
- Os 3 anúncios usam ângulos diferentes (a Meta trata quase-iguais como o mesmo anúncio).

=== ESPINHA E RUBRICA (AdscaleAI) ===
${espinha}`

const cortar = (s: string, max: number): string => (s.length > max ? s.slice(0, max).replace(/\s+\S*$/, '').trim() : s.trim())

/** Valores do modelo dentro dos limites do template; campos que não vieram ficam com o valor por omissão. */
function normalizar(m: Modelo, bruto: unknown): CamposCriativo {
  const o = (bruto ?? {}) as Record<string, unknown>
  const campos: CamposCriativo = { ...camposPorOmissao(m) }
  for (const c of camposEscritos(m)) {
    const v = o[c.id]
    if (c.tipo === 'lista') {
      if (Array.isArray(v)) campos[c.id] = v.filter((x): x is string => typeof x === 'string' && !!x.trim()).slice(0, c.itens ?? 2).map((x) => cortar(x, c.max))
    } else if (typeof v === 'string' && v.trim()) {
      campos[c.id] = cortar(v, c.max)
    }
  }
  return campos
}

export interface DepsAnuncios {
  chave: () => Promise<string | null>
  filtro: () => Filtro
  cerebro: string
  marca?: string
  codigosExistentes: () => Set<string>
  gravar: (c: CriativoEntrada) => { id: number; codigo: string; modelo: string }
}

export async function gerarAnuncios(p: PedidoAnuncio, d: DepsAnuncios): Promise<{ criados: Array<{ id: number; codigo: string; modelo: string }>; modelo: string; comBloqueios: number }> {
  const chave = await d.chave()
  if (!chave) throw new Error('Falta a chave do Gemini. Põe-na em Ligações.')
  const modelos = TEMPLATES_TENDENCIA.map((id) => modeloPorId(id)).filter((m): m is Modelo => !!m)
  const schema: SchemaGemini = {
    type: 'OBJECT',
    required: modelos.map((m) => m.id),
    properties: Object.fromEntries(modelos.map((m) => [m.id, schemaDe(m)])),
  }
  const prompt = `TENDÊNCIA: ${p.tema}
${p.contextoTendencia ? `CONTEXTO: ${p.contextoTendencia}\n` : ''}CLIENTE: ${p.cliente}
NICHO: ${p.nicho}
PÚBLICO: ${p.publico}
OFERTA: ${p.oferta}
OBJETIVO: ${p.objetivo === 'vender' ? 'Vender' : 'Angariar leads'}

Escreve um anúncio para cada template: ${modelos.map((m) => `${m.id} (${m.nome})`).join(', ')}.`

  const filtro = d.filtro()
  let ultimo: unknown
  for (const modelo of CADEIA_GUIOES) {
    try {
      const bruto = JSON.parse(await gerarGemini({ chave, modelo, prompt, sistema: sistema(lerEspinha(d.cerebro)), schema, temperatura: 0.8 })) as Record<string, unknown>
      let porModelo = modelos.map((m) => ({ m, campos: normalizar(m, bruto[m.id]) }))

      // Um passe de correção só nos campos que o filtro PT-PT bloqueia.
      const problemas = porModelo
        .map(({ m, campos }) => ({ m, f: verificarCriativo(filtro, m.id, campos, d.marca) }))
        .filter((x) => x.f.bloqueado)
      if (problemas.length) {
        const lista = problemas
          .map(({ m, f }) => `${m.id}:\n` + Object.entries(f.campos).filter(([, c]) => c.bloqueado).map(([id, c]) => `- ${id}: ${c.bloqueios.map((b) => b.porque).join(' ')}${c.exclamacoes > 1 ? ' Demasiados "!".' : ''}`).join('\n'))
          .join('\n\n')
        try {
          const corrigido = JSON.parse(
            await gerarGemini({
              chave,
              modelo,
              sistema: sistema(''),
              schema,
              temperatura: 0.4,
              prompt: `Estes anúncios (JSON) têm problemas de português europeu:\n\n${lista}\n\nReescreve APENAS os campos apanhados, mantendo o resto igual. Devolve o JSON completo.\n\n${JSON.stringify(Object.fromEntries(porModelo.map(({ m, campos }) => [m.id, campos])))}`,
            }),
          ) as Record<string, unknown>
          porModelo = modelos.map((m, i) => {
            const novo = normalizar(m, corrigido[m.id])
            return verificarCriativo(filtro, m.id, novo, d.marca).bloqueado ? porModelo[i]! : { m, campos: novo }
          })
        } catch {
          // Ficam os rascunhos; o filtro volta a apanhá-los na Validação.
        }
      }

      const existentes = d.codigosExistentes()
      const criados = porModelo.map(({ m, campos }) => {
        const codigo = codigoLivre('TND_', existentes)
        existentes.add(codigo)
        return d.gravar({
          espacoId: p.espacoId,
          nicho: 'Tendências',
          codigo,
          modelo: m.id,
          formato: 'feed',
          campos,
          estado: 'draft',
          notas: `Gerado com IA (${modelo}) a partir da tendência: ${p.tema}${p.contextoTendencia ? ` (${p.contextoTendencia})` : ''}. Cliente: ${p.cliente}. Rever antes de aprovar.`,
          autor: 'motor',
        })
      })
      const comBloqueios = porModelo.filter(({ m, campos }) => verificarCriativo(filtro, m.id, campos, d.marca).bloqueado).length
      return { criados, modelo, comBloqueios }
    } catch (e) {
      ultimo = e
      if (e instanceof ErroGemini && (e.passarAoSeguinte || e.estado === 504)) continue
      if (e instanceof ErroGemini) throw e
      // JSON inválido: tenta o modelo seguinte.
    }
  }
  throw ultimo instanceof Error ? ultimo : new Error('Falhou a gerar os anúncios')
}
