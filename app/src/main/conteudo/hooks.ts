import { NOME_TIPO_HOOK, TIPOS_HOOK, type AnuncioEstrutura, type EstruturaAnuncio, type HookEntrada, type PedidoAnuncioEstrutura, type PedidoGerarHooks, type TipoHook } from '../../shared/conteudo'
import { descricaoCliente, gerarJson, problemasPt, type DepsIA } from './ia'

const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function lerPedidoHooks(x: unknown): PedidoGerarHooks {
  const o = (x ?? {}) as Record<string, unknown>
  const tema = txt(o['tema'], 300)
  const base = txt(o['base'], 400)
  if (tema.length < 3 && base.length < 5) throw new Error('Escreve um tema (ou parte de um hook existente).')
  const n = Number(o['n'])
  const tipo = TIPOS_HOOK.includes(o['tipo'] as TipoHook) ? (o['tipo'] as TipoHook) : undefined
  return {
    tema,
    ...(tipo ? { tipo } : {}),
    nicho: txt(o['nicho'], 80) || 'geral',
    perfil: txt(o['perfil'], 80),
    publico: txt(o['publico'], 400),
    oferta: txt(o['oferta'], 400),
    n: Number.isFinite(n) ? Math.min(12, Math.max(1, Math.round(n))) : 6,
    ...(base ? { base } : {}),
  }
}

export function lerPedidoAnuncio(x: unknown): PedidoAnuncioEstrutura {
  const o = (x ?? {}) as Record<string, unknown>
  const id = o['estruturaId']
  if (typeof id !== 'number' || !Number.isInteger(id)) throw new Error('invalid request')
  const tema = txt(o['tema'], 300)
  if (tema.length < 3) throw new Error('Escreve o tema do anúncio.')
  const dur = Number(o['duracaoSeg'])
  return {
    estruturaId: id,
    cliente: txt(o['cliente'], 80),
    nicho: txt(o['nicho'], 80),
    publico: txt(o['publico'], 400),
    oferta: txt(o['oferta'], 400),
    tema,
    duracaoSeg: Number.isFinite(dur) ? Math.min(120, Math.max(15, Math.round(dur))) : 60,
  }
}

const SCHEMA_HOOKS = {
  type: 'object',
  properties: {
    hooks: {
      type: 'array',
      items: { type: 'object', properties: { texto: { type: 'string' }, tipo: { type: 'string', enum: [...TIPOS_HOOK] } }, required: ['texto', 'tipo'] },
    },
  },
  required: ['hooks'],
}

const SISTEMA_HOOKS = `És o melhor copywriter de anúncios em vídeo de Portugal. Escreves hooks: a primeira frase de um anúncio ou reel, dita nos primeiros 3 segundos.
Um hook bom é concreto, curto (até 22 palavras), fala da vida do público e abre uma pergunta que só o vídeo fecha.
Tipos: ${TIPOS_HOOK.map((t) => `${t} (${NOME_TIPO_HOOK[t]})`).join(', ')}.`

export async function gerarHooks(p: PedidoGerarHooks, d: DepsIA & { exemplos: string[]; existentes: string[]; marca?: string }): Promise<{ hooks: HookEntrada[]; modelo: string }> {
  const prompt = `${descricaoCliente({ cliente: p.perfil, nicho: p.nicho, publico: p.publico, oferta: p.oferta })}
TEMA: ${p.tema || '(o mesmo do hook de partida)'}
${p.tipo ? `TIPO PEDIDO: ${p.tipo}\n` : ''}${p.base ? `HOOK DE PARTIDA (escreve variações com o mesmo mecanismo, palavras diferentes): "${p.base}"\n` : ''}${
    d.exemplos.length ? `HOOKS QUE JÁ FUNCIONARAM (imita a energia, não copies):\n${d.exemplos.map((e) => `- ${e}`).join('\n')}\n` : ''
  }NÃO REPITAS ESTES:\n${d.existentes.slice(0, 40).map((e) => `- ${e}`).join('\n') || '-'}

Escreve ${p.n + 3} hooks diferentes entre si. Em cada um diz o tipo.`
  const ler = (x: unknown): Array<{ texto: string; tipo: TipoHook }> => {
    const hs = (x as { hooks?: unknown })?.hooks
    if (!Array.isArray(hs) || !hs.length) throw new Error('sem hooks')
    return hs
      .map((h) => ({ texto: txt((h as { texto?: unknown }).texto, 300).replace(/^["“]|["”]$/g, ''), tipo: (TIPOS_HOOK.includes((h as { tipo?: TipoHook }).tipo!) ? (h as { tipo: TipoHook }).tipo : 'curiosidade') as TipoHook }))
      .filter((h) => h.texto.length >= 8 && h.texto.split(/\s+/).length <= 26)
  }
  const { valor, modelo } = await gerarJson(d, { prompt, sistema: SISTEMA_HOOKS, schema: SCHEMA_HOOKS, ler })
  const vistos = new Set(d.existentes.map((e) => e.toLowerCase()))
  const filtro = d.filtro()
  const limpos = valor.filter((h) => {
    const k = h.texto.toLowerCase()
    if (vistos.has(k)) return false
    vistos.add(k)
    return problemasPt(filtro, h.texto, d.marca).length === 0
  })
  if (!limpos.length) throw new Error('Os hooks gerados falharam o filtro de PT-PT. Tenta outra vez.')
  return {
    modelo,
    hooks: limpos.slice(0, p.n).map((h) => ({ texto: h.texto, tipo: h.tipo, nicho: p.nicho === 'geral' ? '' : p.nicho, perfil: p.perfil, fonte: `Gerado · ${modelo}` })),
  }
}

const SCHEMA_ANUNCIO = {
  type: 'object',
  properties: {
    titulo: { type: 'string' },
    partes: { type: 'array', items: { type: 'object', properties: { passo: { type: 'string' }, texto: { type: 'string' }, ecra: { type: 'string' } }, required: ['passo', 'texto'] } },
  },
  required: ['titulo', 'partes'],
}

export async function anuncioComEstrutura(p: PedidoAnuncioEstrutura, e: EstruturaAnuncio, d: DepsIA & { exemplos: string[]; marca?: string }): Promise<AnuncioEstrutura> {
  const prompt = `${descricaoCliente(p)}
TEMA DO ANÚNCIO: ${p.tema}
DURAÇÃO: cerca de ${p.duracaoSeg} segundos falados (≈ ${Math.round(p.duracaoSeg * 2.4)} palavras no total).

ESTRUTURA "${e.nome}" (${e.resumo}). Segue os passos por esta ordem, um bloco por passo:
${e.passos.map((s, i) => `${i + 1}. ${s.titulo}. Exemplo do mecanismo: ${s.exemplo}`).join('\n')}
${d.exemplos.length ? `\nHOOKS QUE JÁ FUNCIONARAM PARA ESTE CLIENTE:\n${d.exemplos.map((x) => `- ${x}`).join('\n')}\n` : ''}
Para cada passo: "passo" = o título do passo, "texto" = o que a pessoa diz à câmara, "ecra" = o texto curto que aparece no ecrã (opcional).`
  const ler = (x: unknown): { titulo: string; partes: AnuncioEstrutura['partes'] } => {
    const o = x as { titulo?: unknown; partes?: unknown }
    if (!Array.isArray(o.partes) || o.partes.length < 2) throw new Error('anúncio incompleto')
    return {
      titulo: txt(o.titulo, 160) || p.tema,
      partes: o.partes.map((q) => {
        const r = q as Record<string, unknown>
        const ecra = txt(r['ecra'], 160)
        return { passo: txt(r['passo'], 120), texto: txt(r['texto'], 1200), ...(ecra ? { ecra } : {}) }
      }),
    }
  }
  const { valor, modelo } = await gerarJson(d, {
    prompt,
    sistema: 'És o melhor copywriter de anúncios em vídeo de Portugal. Escreves guiões de anúncio que escalam, falados à câmara.',
    schema: SCHEMA_ANUNCIO,
    ler,
    temperatura: 0.8,
  })
  return { ...valor, modelo }
}
