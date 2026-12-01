import { DIAS_SEMANA, MODELOS_ESTRATEGIA, NOME_TIPO_DIA, type DiaEstrategia, type Estrategia, type PedidoEstrategia, type PedidoMantra } from '../../shared/conteudo'
import { descricaoCliente, gerarJson, type DepsIA } from './ia'

const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const lista = (v: unknown, max: number): string[] => (Array.isArray(v) ? v.map((x) => txt(x, 80)).filter(Boolean).slice(0, max) : [])

export function lerPedidoEstrategia(x: unknown): PedidoEstrategia {
  const o = (x ?? {}) as Record<string, unknown>
  const modelo = txt(o['modelo'], 40)
  if (!MODELOS_ESTRATEGIA.some((m) => m.id === modelo)) throw new Error('Estratégia desconhecida.')
  return {
    modelo,
    cliente: txt(o['cliente'], 80) || 'Elite Agency',
    nicho: txt(o['nicho'], 80),
    publico: txt(o['publico'], 400),
    oferta: txt(o['oferta'], 400),
    mantra: txt(o['mantra'], 300),
    interesses: lista(o['interesses'], 4),
    aoVivo: lista(o['aoVivo'], 4),
  }
}

export function lerPedidoMantra(x: unknown): PedidoMantra {
  const o = (x ?? {}) as Record<string, unknown>
  return { cliente: txt(o['cliente'], 80) || 'Elite Agency', nicho: txt(o['nicho'], 80), publico: txt(o['publico'], 400), oferta: txt(o['oferta'], 400) }
}

const SISTEMA = `És estratega de conteúdo de marcas pessoais e negócios locais em Portugal.
O MANTRA é uma ideia que, se o público a aceitar como verdade, torna inevitável comprar ao cliente (ex.: "As grandes marcas não vendem melhores produtos, contam melhores histórias").
Conteúdo AO VIVO = mostrar o ofício a acontecer (não falar à câmara sobre ele). INTERESSES = temas de que a pessoa gosta mesmo, sem ligação ao que vende, para criar ligação humana.`

export async function sugerirMantras(p: PedidoMantra, d: DepsIA): Promise<string[]> {
  const { valor } = await gerarJson(d, {
    prompt: `${descricaoCliente(p)}\n\nSugere 4 mantras diferentes para este cliente. Cada um numa frase só, até 16 palavras, memorável, que dê para repetir de mil formas.`,
    sistema: SISTEMA,
    schema: { type: 'object', properties: { mantras: { type: 'array', items: { type: 'string' } } }, required: ['mantras'] },
    ler: (x) => {
      const m = lista((x as { mantras?: unknown }).mantras, 6).map((s) => s.replace(/^["“]|["”]$/g, ''))
      if (!m.length) throw new Error('sem mantras')
      return m
    },
  })
  return valor
}

export async function gerarEstrategia(p: PedidoEstrategia, d: DepsIA & { exemplos: string[] }): Promise<Omit<Estrategia, 'id' | 'criadoEm'>> {
  const modelo = MODELOS_ESTRATEGIA.find((m) => m.id === p.modelo)!
  const semana = modelo.semana
  const prompt = `${descricaoCliente(p)}
ESTRATÉGIA: ${modelo.nome}. ${modelo.resumo}
${p.mantra ? `MANTRA: "${p.mantra}"\n` : ''}${p.interesses.length ? `INTERESSES PESSOAIS: ${p.interesses.join(', ')}\n` : ''}${p.aoVivo.length ? `O OFÍCIO AO VIVO (o que dá para mostrar a acontecer): ${p.aoVivo.join(', ')}\n` : ''}${
    d.exemplos.length ? `HOOKS QUE JÁ FUNCIONARAM: ${d.exemplos.map((e) => `"${e}"`).join(' · ')}\n` : ''
  }
Monta a semana, de segunda a domingo, exatamente com estes tipos por ordem:
${semana.map((t, i) => `${DIAS_SEMANA[i]}: ${NOME_TIPO_DIA[t]}`).join('\n')}

Para cada dia: "formato" (reel, carrossel, story, live…), "ideia" (o conteúdo concreto em 1-2 frases, específico deste cliente) e "hook" (a primeira frase).
Nos dias de mantra, varia a forma: um exemplo, uma história pessoal, uma reflexão.`
  const { valor } = await gerarJson(d, {
    prompt,
    sistema: SISTEMA,
    schema: {
      type: 'object',
      properties: {
        dias: { type: 'array', items: { type: 'object', properties: { formato: { type: 'string' }, ideia: { type: 'string' }, hook: { type: 'string' } }, required: ['formato', 'ideia', 'hook'] } },
      },
      required: ['dias'],
    },
    ler: (x): DiaEstrategia[] => {
      const ds = (x as { dias?: unknown }).dias
      if (!Array.isArray(ds) || ds.length < 7) throw new Error('semana incompleta')
      return semana.map((tipo, i) => {
        const o = (ds[i] ?? {}) as Record<string, unknown>
        return { dia: DIAS_SEMANA[i]!, tipo, formato: txt(o['formato'], 40) || 'reel', ideia: txt(o['ideia'], 500), hook: txt(o['hook'], 300) }
      })
    },
  })
  return { modelo: p.modelo, cliente: p.cliente, mantra: p.mantra, interesses: p.interesses, aoVivo: p.aoVivo, semana: valor }
}

/** A semana em Markdown, para o vault ou para mandar ao cliente. */
export function estrategiaParaMd(e: Estrategia): string {
  const m = MODELOS_ESTRATEGIA.find((x) => x.id === e.modelo)
  return [
    `# Estratégia de conteúdo · ${e.cliente}`,
    '',
    `- **Estratégia:** ${m?.nome ?? e.modelo}`,
    e.mantra ? `- **Mantra:** ${e.mantra}` : '',
    e.interesses.length ? `- **Interesses:** ${e.interesses.join(', ')}` : '',
    e.aoVivo.length ? `- **Ao vivo:** ${e.aoVivo.join(', ')}` : '',
    `- **Criada:** ${e.criadoEm}`,
    '',
    '| Dia | Tipo | Formato | Ideia | Hook |',
    '|---|---|---|---|---|',
    ...e.semana.map((d) => `| ${d.dia} | ${NOME_TIPO_DIA[d.tipo]} | ${d.formato} | ${d.ideia.replace(/\|/g, '/')} | ${d.hook.replace(/\|/g, '/')} |`),
    '',
  ]
    .filter((l, i, a) => l !== '' || a[i - 1] !== '')
    .join('\n')
}
