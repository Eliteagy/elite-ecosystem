import type { ScriptEntrada } from '../../shared/tipos'
import type { PedidoGuiao } from '../../shared/elite'
import { codigoVariante } from '../../shared/scripts'
import type { Filtro } from '../filtro'
import { FRAMEWORKS, VOICE_EXAMPLES } from './frameworks'
import { CADEIA_GUIOES, ErroGemini, gerarGemini, type SchemaGemini } from './gemini'
import { padroesAprendidos } from '../estudo/servico'

/**
 * Gerador de guiões virais (Elite Ecosystem). Escreve 3 conceitos com o Gemini, passa-os pelo filtro
 * PT-PT da AdscaleAI (com um passe de reescrita das frases bloqueadas) e devolve-os como uma matriz
 * do ecrã Guiões: G1-G3 = hooks, B1-B3 = corpos, C1-C3 = CTAs, com as 3 variantes originais criadas.
 */

const OBJETIVO: Record<PedidoGuiao['objetivo'], string> = { 'angariar-leads': 'Angariar leads', vender: 'Vender' }
const CONSCIENCIA: Record<PedidoGuiao['consciencia'], string> = {
  inconsciente: 'Inconsciente',
  'consciente-problema': 'Consciente do problema',
  'consciente-solucao': 'Consciente da solução',
  'consciente-produto': 'Consciente do produto',
  'muito-consciente': 'Muito consciente',
}

const SISTEMA = `És o guionista-chefe da Elite Agency, em Lisboa. Escreves guiões de vídeo curto que ficam virais E geram dinheiro (vendas ou leads qualificadas).

LÍNGUA: português de Portugal (PT-PT) falado, como um português de 30 anos fala à câmara. Só escreves em PT-BR se o público for explicitamente brasileiro.
- Tratamento por "tu" com a conjugação europeia: "estás a perder", "vendeste", "fazes", "queres". NUNCA gerúndio brasileiro ("estou fazendo"), nunca "você", nunca imperativo formal ("descubra", "clique", "saiba", "aproveite").
- Vocabulário europeu: telemóvel, ecrã, equipa, autocarro, fixe, montra, arrendar, contacto, facto, receção, ação, ótimo. Nunca: celular, tela, time, banheiro, ônibus, contato, registro, "a gente" como sujeito.
- Ortografia do Acordo de 1990 usada em Portugal. Pronomes com ênclise europeia ("diz-me", "liga-me", "manda-me mensagem").
- Sem anglicismos quando há palavra portuguesa (exceção: termos que o público usa mesmo, como "reels", "link na bio", "DM", "lead").
- Frases curtas, que se dizem num fôlego. Ritmo de conversa, não de anúncio. Uma ideia por frase.
- Proibido: MAIÚSCULAS a gritar, pontos de exclamação em série, clichés de coach ("muda a tua vida", "o segredo que ninguém te conta", "próximo nível", "sem desculpas"), promessas de "milhões", "garantido".
- Frases-feitas proibidas: "janela de oportunidade", "maximizar", "capitalizar", "o que não te contam", "efeito dominó", "colher os frutos", "não é sobre X, é sobre Y", "no mundo de hoje", "jornada", "vamos lá", "fica até ao fim". Se uma frase podia estar em qualquer anúncio, corta-a.
- Imagens concretas e humor visual, como nos exemplos da Elite: situações reais do dia a dia do público (o café frio às 18h, o panfleto no lixo, a pizza do split). Mostra, não expliques.

ESTRUTURA E VENDA:
- Cada variante nasce de um CONCEITO com uma cena visual forte (como "A Pizza da Injustiça"): o vídeo tem de funcionar até sem som.
- O hook tem de parar o scroll em 3 segundos: uma frase com tensão ou uma imagem absurda, nunca uma pergunta genérica ("Sabias que…?").
- HOOK → RETENÇÃO → PAYOFF → CTA. Cada bloco tem tempo, fala e plano de câmara (o que se vê).
- Cada variante usa um ÂNGULO diferente dos 7 ângulos (Inimigo, História, Dado, Confissão, Contraintuitivo, Passo-a-passo, Demonstração).
- A abertura respeita o nível de consciência do público (Schwartz): inconsciente → história/proclamação; muito consciente → oferta direta.
- O CTA serve o objetivo. Para leads: mecânica concreta (palavra-chave por DM, lead magnet, link na bio, comentário com uma palavra). Nunca "segue para mais".
- Liga a tendência ao nicho de forma natural (trend-jacking). Se a ligação for forçada, faz a ponte numa frase clara.
- Nada de números, resultados ou promessas inventadas, nem factos sobre a notícia que não estejam no tema ou no contexto (valores, percentagens, multiplicadores como "dez vezes mais", datas, nomes de índices). Se precisares de prova ou de um dado, escreve [PROVA REAL: ...] ou [DADO REAL: ...].
- PESSOAS REAIS: nunca afirmes nada sobre uma pessoa, empresa ou caso real que não esteja escrito no tema ou no contexto (o que fez, o que lhe aconteceu, o que perdeu ou ganhou). Se o tema é só um nome e não sabes porque está em alta, usa a curiosidade ("toda a gente está a pesquisar X") sem inventar o motivo, ou faz a ponte para o nicho sem falar da pessoa.
- Quando o cliente é a Elite Agency: nunca dizer "marketing"; dizer "presença digital" e "angariação".
- O texto no ecrã tem no máximo 8 palavras, em minúsculas normais.

Antes de responder, relê cada fala em voz alta mentalmente: se soa a tradução, a brasileiro ou a anúncio, reescreve.

=== EXEMPLOS REAIS DA ELITE (imita esta voz, não copies as ideias) ===
${VOICE_EXAMPLES}

=== BIBLIOTECA DE HOOKS ===
${FRAMEWORKS.hooks}

=== ROTEIROS VIRAIS ===
${FRAMEWORKS.roteiros}

=== 7 ÂNGULOS ===
${FRAMEWORKS.angulos}

=== CONSCIÊNCIA DE MERCADO (SCHWARTZ) + GREAT LEADS ===
${FRAMEWORKS.schwartz}

=== AUTORIDADE E ATALHOS VIRAIS ===
${FRAMEWORKS.autoridade}

=== SCRIPTS POR NICHO ===
${FRAMEWORKS.nichos}`

const S = (description: string): SchemaGemini => ({ type: 'STRING', description })
const CAMPOS = ['conceito', 'cena', 'angulo', 'hook', 'textoEcra', 'blocos', 'payoff', 'cta', 'mecanicaLead', 'legenda', 'hashtags', 'porqueFunciona']
const SCHEMA: SchemaGemini = {
  type: 'OBJECT',
  required: ['variantes'],
  properties: {
    variantes: {
      type: 'ARRAY',
      minItems: '3',
      maxItems: '3',
      items: {
        type: 'OBJECT',
        required: CAMPOS,
        propertyOrdering: CAMPOS,
        properties: {
          conceito: S('Nome curto do conceito, ex.: A Pizza da Injustiça'),
          cena: S('A cena visual em 1-2 frases: o que se vê, quem faz o quê'),
          angulo: S('Um dos 7 ângulos'),
          hook: S('Fala dos primeiros 0-3 s'),
          textoEcra: S('Texto no ecrã durante o hook, máx. 8 palavras'),
          blocos: {
            type: 'ARRAY',
            items: { type: 'OBJECT', required: ['tempo', 'fala', 'plano'], properties: { tempo: S('ex.: 3-10s'), fala: S('Fala'), plano: S('Plano de câmara / B-roll') } },
          },
          payoff: S('A entrega de valor / revelação'),
          cta: S('Fala final do CTA'),
          mecanicaLead: S('Como a lead é captada (DM com palavra-chave, lead magnet, etc.)'),
          legenda: S('Legenda do post'),
          hashtags: { type: 'ARRAY', items: S('hashtag sem #') },
          porqueFunciona: S('1-2 frases: porque vai reter e converter'),
        },
      },
    },
  },
}

export interface VarianteGerada {
  conceito: string
  cena: string
  angulo: string
  hook: string
  textoEcra: string
  blocos: Array<{ tempo: string; fala: string; plano: string }>
  payoff: string
  cta: string
  mecanicaLead: string
  legenda: string
  hashtags: string[]
  porqueFunciona: string
}

const txt = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** Validação manual (o renderer nunca vê isto em bruto): 3 variantes com hook, blocos e CTA. */
export function lerVariantes(json: unknown): VarianteGerada[] {
  const lista = (json as { variantes?: unknown })?.variantes
  if (!Array.isArray(lista) || lista.length === 0) throw new Error('Resposta sem variantes')
  return lista.slice(0, 3).map((v: Record<string, unknown>) => {
    const blocos = Array.isArray(v['blocos'])
      ? (v['blocos'] as Array<Record<string, unknown>>).map((b) => ({ tempo: txt(b['tempo']), fala: txt(b['fala']), plano: txt(b['plano']) })).filter((b) => b.fala)
      : []
    const g: VarianteGerada = {
      conceito: txt(v['conceito']),
      cena: txt(v['cena']),
      angulo: txt(v['angulo']),
      hook: txt(v['hook']),
      textoEcra: txt(v['textoEcra']),
      blocos,
      payoff: txt(v['payoff']),
      cta: txt(v['cta']),
      mecanicaLead: txt(v['mecanicaLead']),
      legenda: txt(v['legenda']),
      hashtags: Array.isArray(v['hashtags']) ? (v['hashtags'] as unknown[]).map(txt).filter(Boolean).slice(0, 12) : [],
      porqueFunciona: txt(v['porqueFunciona']),
    }
    if (!g.hook || !g.cta || g.blocos.length === 0) throw new Error('Variante incompleta')
    return g
  })
}

/** Frases bloqueadas pelo filtro PT-PT, campo a campo (cada campo é falado ou lido sozinho). */
export function bloqueios(v: VarianteGerada, filtro: Filtro, marca?: string): Array<{ campo: string; porque: string; trocar?: string }> {
  const campos: Array<[string, string]> = [
    ['hook', v.hook],
    ['textoEcra', v.textoEcra],
    ...v.blocos.map((b, i): [string, string] => [`blocos[${i}].fala`, b.fala]),
    ['payoff', v.payoff],
    ['cta', v.cta],
    ['legenda', v.legenda],
  ]
  return campos.flatMap(([campo, texto]) => {
    const r = filtro.verificar(texto, marca)
    const lista = r.bloqueios.map((b) => ({ campo, porque: b.porque, ...(b.trocar ? { trocar: b.trocar } : {}) }))
    if (r.exclamacoes > 1) lista.push({ campo, porque: 'Demasiados pontos de exclamação.', trocar: 'ponto final' })
    return lista
  })
}

export interface DepsGuioes {
  chave: () => Promise<string | null>
  filtro: () => Filtro
  marca?: string
  gerar?: typeof gerarGemini
}

export async function escreverGuioes(p: PedidoGuiao, d: DepsGuioes): Promise<{ variantes: VarianteGerada[]; modelo: string; restantes: number; corrigido: boolean }> {
  const chave = await d.chave()
  if (!chave) throw new Error('Falta a chave do Gemini. Põe-na em Ligações.')
  const gerar = d.gerar ?? gerarGemini
  const hoje = new Date().toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' })
  const prompt = `DATA DE HOJE: ${hoje} (usa este ano e esta época do ano; nunca anos passados como se fossem futuros)
TEMA / TENDÊNCIA: ${p.tema}
${p.contextoTendencia ? `CONTEXTO DA TENDÊNCIA: ${p.contextoTendencia}\n` : ''}NICHO: ${p.nicho}
CLIENTE: ${p.cliente || 'Elite Agency'}
PÚBLICO-ALVO: ${p.publico}
OFERTA: ${p.oferta}
TOM DE VOZ: ${p.tom}
PLATAFORMA: ${p.plataforma}
DURAÇÃO: ${p.duracaoSeg} segundos
OBJETIVO: ${OBJETIVO[p.objetivo]}
NÍVEL DE CONSCIÊNCIA DO PÚBLICO: ${CONSCIENCIA[p.consciencia]}
${padroesAprendidos('guioes') ? `\n${padroesAprendidos('guioes')}\n` : ''}
Escreve 3 variantes, cada uma com um conceito e um ângulo diferentes.`

  let ultimoErro: unknown
  for (const modelo of CADEIA_GUIOES) {
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      try {
        const variantes = lerVariantes(JSON.parse(await gerar({ chave, modelo, prompt, sistema: SISTEMA, schema: SCHEMA })))
        return { ...(await corrigirPtPt(variantes, { chave, modelo, gerar, filtro: d.filtro(), ...(d.marca ? { marca: d.marca } : {}) })), modelo }
      } catch (e) {
        ultimoErro = e
        if (e instanceof ErroGemini && (e.passarAoSeguinte || e.estado === 504)) break
        if (e instanceof ErroGemini && (e.estado === 400 || e.estado === 401 || e.estado === 403)) throw e
        // JSON inválido ou variante incompleta: mais uma tentativa com o mesmo modelo.
      }
    }
  }
  throw ultimoErro instanceof Error ? ultimoErro : new Error('Falhou a gerar o guião')
}

async function corrigirPtPt(
  variantes: VarianteGerada[],
  c: { chave: string; modelo: string; gerar: typeof gerarGemini; filtro: Filtro; marca?: string },
): Promise<{ variantes: VarianteGerada[]; restantes: number; corrigido: boolean }> {
  const contar = (vs: VarianteGerada[]) => vs.map((v) => bloqueios(v, c.filtro, c.marca))
  const total = (l: unknown[][]) => l.reduce((n, x) => n + x.length, 0)
  const antes = contar(variantes)
  if (total(antes) === 0) return { variantes, restantes: 0, corrigido: false }
  const lista = antes
    .map((bs, i) => (bs.length ? `Variante ${i + 1}:\n` + bs.map((b) => `- ${b.campo}: ${b.porque}${b.trocar ? ` (troca por: ${b.trocar})` : ''}`).join('\n') : ''))
    .filter(Boolean)
    .join('\n\n')
  try {
    const bruto = await c.gerar({
      chave: c.chave,
      modelo: c.modelo,
      sistema: SISTEMA,
      schema: SCHEMA,
      temperatura: 0.4,
      prompt: `Este é um guião em JSON. O filtro de português europeu apanhou estes problemas:\n\n${lista}\n\nReescreve APENAS as frases apanhadas, em PT-PT natural e falado, mantendo o sentido, o tom e tudo o resto igual. Devolve o JSON completo.\n\n${JSON.stringify({ variantes })}`,
    })
    const corrigidas = lerVariantes(JSON.parse(bruto))
    const depois = total(contar(corrigidas))
    if (depois < total(antes)) return { variantes: corrigidas, restantes: depois, corrigido: true }
  } catch {
    // Fica o rascunho.
  }
  return { variantes, restantes: total(antes), corrigido: false }
}

/** As 3 variantes geradas como matriz do ecrã Guiões; as combinações originais (G1_B1_C1...) ficam criadas. */
export function paraScript(p: PedidoGuiao, vs: VarianteGerada[], quando = new Date()): ScriptEntrada {
  const prefixo = 'VIR'
  const ganchos = vs.map((v, i) => ({ id: `G${i + 1}`, texto: v.hook, angulo: v.angulo, motion: v.textoEcra }))
  const corpos = vs.map((v, i) => ({
    id: `B${i + 1}`,
    nome: v.conceito || `Corpo ${i + 1}`,
    blocos: [...v.blocos.map((b) => ({ tempo: b.tempo, fala: b.fala, motion: b.plano })), ...(v.payoff ? [{ tempo: 'payoff', fala: v.payoff, motion: '' }] : [])],
  }))
  const ctas = vs.map((v, i) => ({ id: `C${i + 1}`, texto: v.cta, motion: v.mecanicaLead }))
  const variantes = vs.map((_, i) => ({
    codigo: codigoVariante(prefixo, `G${i + 1}`, `B${i + 1}`, `C${i + 1}`),
    gancho: `G${i + 1}`,
    corpo: `B${i + 1}`,
    cta: `C${i + 1}`,
    estado: 'idea' as const,
    testar: false,
    videoPath: null,
    notas: '',
  }))
  const notas = vs
    .map((v, i) => [`${i + 1}. ${v.conceito} (${v.angulo})`, `Cena: ${v.cena}`, `Legenda: ${v.legenda}`, v.hashtags.length ? v.hashtags.map((h) => `#${h.replace(/^#/, '')}`).join(' ') : '', `Porque funciona: ${v.porqueFunciona}`].filter(Boolean).join('\n'))
    .join('\n\n')
  const carimbo = quando.toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  return {
    espacoId: p.espacoId,
    titulo: `${p.tema.slice(0, 60)} · ${p.cliente || 'Elite'} · ${carimbo}`,
    formato: `viral-${p.plataforma.toLowerCase()}-${p.duracaoSeg}s`,
    estado: 'draft',
    prefixo,
    ganchos,
    corpos,
    ctas,
    variantes,
    notas: `Gerado com IA a partir de: ${p.tema}${p.contextoTendencia ? ` (${p.contextoTendencia})` : ''}\nObjetivo: ${OBJETIVO[p.objetivo]} · ${p.plataforma} · ${p.duracaoSeg}s\n\n${notas}`,
  }
}
