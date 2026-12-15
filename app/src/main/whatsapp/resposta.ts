// A IA que escreve as mensagens do WhatsApp: respostas a mensagens recebidas e mensagens da ronda.
// Cada resposta passa pelas regras.ts; uma nova tentativa com os erros, e depois nada (nunca se envia fora das regras).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { arrumar, LINHA_OPT_OUT, verificarMensagem } from './regras'
import { isoLocal, rotulo } from './lisboa'
import type { Trabalho } from './ronda'
import type { EscritorIA } from './tipos'

export const INTENCOES = ['interesse', 'marcar', 'preco', 'duvida', 'recusa', 'optout', 'automatica', 'outro'] as const
export type Intencao = (typeof INTENCOES)[number]

const FICHEIROS_CONHECIMENTO: Array<[string, number]> = [
  ['licoes-whatsapp.md', 6000],
  ['objecoes.md', 9000],
  ['metodo-e-guioes.md', 9000],
]

/** Conhecimento de vendas da agência (ficheiros .md do CRM), relido no máximo de 10 em 10 minutos. */
export function criarConhecimento(pasta: string | null, agora: () => number = Date.now): () => string {
  let cache = { at: -Infinity, texto: '' }
  return () => {
    if (!pasta) return ''
    if (agora() - cache.at < 10 * 60_000) return cache.texto
    const partes: string[] = []
    for (const [f, max] of FICHEIROS_CONHECIMENTO) {
      try {
        partes.push(`### ${f}\n${readFileSync(join(pasta, f), 'utf8').slice(0, max)}`)
      } catch {
        /* ficheiro em falta: as regras abaixo continuam a valer */
      }
    }
    cache = { at: agora(), texto: partes.join('\n\n') }
    return cache.texto
  }
}

const hoje = (agora: number): string =>
  new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(agora))

function blocoRegras(calendly: string, horas: number[] | null): string {
  return `REGRAS (obrigatórias):
- Escreves como o Gui, dono da Elite Agency (agência de presença digital e conteúdo para o imobiliário e negócios locais em Portugal). Primeira pessoa, PT-PT, tom próximo e profissional, frases curtas, no máximo 1 emoji.
- Trata por "você" (formas como "tem", "pode", "lhe") do princípio ao fim, a não ser que a conversa já use "tu". Nunca mistures os dois.
- Nunca digas que és uma IA ou um assistente.
- Nunca uses a palavra "marketing": diz "presença digital".
- Nunca dês preços, valores, planos ou pacotes. Se perguntarem preço: depende do caso e vê-se em 15 minutos.
- O objetivo é marcar uma chamada de 15 minutos. ${horas ? 'Para horários usa SÓ a lista AGENDA DO GUI abaixo (são as horas em que o Gui está livre); nunca proponhas nem aceites outra hora.' : calendly ? `Quando a pessoa aceitar, manda este link para escolher a hora: ${calendly}` : 'Quando a pessoa aceitar, propõe 2 horários concretos nos próximos dias úteis (ex.: quinta às 11h ou sexta às 15h).'}
- Nunca inventes conversas, factos, resultados ou clientes que não estão nos dados.
- Nada de marcadores por preencher ([nome], {empresa}). Se não sabes o nome, não uses nome.
- Máximo de 3 frases curtas por mensagem.`
}

/** Horas livres numa linha por dia: "quinta, 3/12 (2026-12-03): 9h00 9h30 10h00". */
export function blocoAgenda(horas: number[] | null): string {
  if (!horas) return ''
  if (!horas.length) return '\nAGENDA DO GUI: sem horas livres nos próximos dias úteis. Não marques nada: diz que vês a agenda e respondes já (passarAoGui = true).\n'
  const dias = new Map<string, { nome: string; horas: string[] }>()
  for (const s of horas) {
    const iso = isoLocal(s)
    const dia = iso.slice(0, 10)
    const d = dias.get(dia) ?? { nome: rotulo(s).replace(/, às .*$/, ''), horas: [] }
    d.horas.push(iso.slice(11).replace(':', 'h'))
    dias.set(dia, d)
  }
  const linhas = [...dias].map(([dia, d]) => `${d.nome} (${dia}): ${d.horas.join(' ')}`)
  return `\nAGENDA DO GUI (horas de início livres para uma chamada de 30 min, hora de Lisboa; horaMarcada = data + hora, ex.: "2026-12-03T10:00"):\n${linhas.join('\n')}\n`
}

export interface LinhaConversa {
  fromMe: boolean
  body: string
  type?: string
  at: number
}

export interface ContextoResposta {
  history: LinhaConversa[]
  person: Record<string, unknown>
  calendly: string
  slots: number[] | null
  agora: number
  conhecimento: () => string
}

export function promptResposta(c: ContextoResposta): string {
  const conversa = c.history
    .slice(-40)
    .map((m) => `${m.fromMe ? 'GUI' : 'LEAD'} (${new Date(m.at).toISOString().slice(0, 16).replace('T', ' ')}): ${String(m.body || `[${m.type || 'media'}]`).slice(0, 800)}`)
    .join('\n')
  return `Estás a responder no WhatsApp a um lead da Elite Agency. Agora: ${hoje(c.agora)}.

${blocoRegras(c.calendly, c.slots)}
${blocoAgenda(c.slots)}
RESPONDE MESMO: o Gui quer que fales tu com quem lhe escreve, de forma natural, como ele falaria. Responde a cumprimentos, conversa de circunstância, dúvidas sobre o que fazemos (sem preços) e reagendamentos. ${c.slots ? 'Se a pessoa propuser um dia ou hora: se estiver na AGENDA DO GUI, diz que sim, confirma o dia e a hora numa frase e diz que já lhe mandas o link da chamada (intencao = "marcar" e horaMarcada = essa hora no formato da lista, ex.: "2026-12-03T10:00"); se não estiver, diz com simpatia que a essa hora não consegues e propõe as 2 horas livres mais próximas da que ela pediu. Se aceitar um dos horários que propuseste, confirma da mesma forma.' : 'Se a pessoa propuser um dia ou hora para a chamada, ou aceitar um dos horários, diz que sim e confirma o dia e a hora numa frase (intencao = "marcar"; no motivo escreve o dia e a hora para o Gui pôr na agenda).'} Se disser que agora não pode, aceita com simpatia e propõe 2 horários concretos mais à frente.
QUANDO PASSAR AO GUI (passarAoGui = true), só nestes casos: a pessoa quer falar de valores concretos depois de já teres desviado uma vez; está irritada ou a reclamar; é um cliente a falar de um trabalho em curso (vídeos, entregas, pagamentos); pergunta a sério se está a falar com uma pessoa, um robô ou uma IA (não negues nem confirmes: resposta curta e neutra e o Gui responde); ou pede algo que só o Gui pode decidir. Nesse caso a resposta é curta e neutra (ex.: "Boa pergunta, já te respondo com calma.") e o motivo explica ao Gui o que se passa.
RECUSA: à primeira recusa ("não tenho interesse", "já trabalho com uma agência") faz uma tentativa educada de perceber o motivo, sem insistir (lição 5 e 6). Se já houve uma recusa antes nesta conversa, despede-te com educação ("Compreendo perfeitamente. Obrigado e boas vendas!") e intencao = "optout".
RESPOSTA AUTOMÁTICA do telemóvel do lead (ausência, "obrigado pelo contacto"): intencao = "automatica" e resposta vazia.

Se nos dados houver "indicacaoDoGui", segue-a: é o Gui a dizer-te o que responder.
Mensagens "[nota de voz] …" são áudios do lead transcritos automaticamente (podem ter pequenos erros).

DADOS DO LEAD (do CRM):
${JSON.stringify(c.person, null, 1)}

CONVERSA (a última mensagem é a que tens de responder):
${conversa}

CONHECIMENTO DE VENDAS DA AGÊNCIA:
${c.conhecimento()}

Devolve só JSON: {"resposta": "...", "intencao": "${INTENCOES.join('|')}", "passarAoGui": true|false, "motivo": "uma frase para o Gui", "horaMarcada": "AAAA-MM-DDTHH:MM ou vazio"}`
}

export interface ContextoFrio {
  job: Trabalho & { nomeCurto: string }
  history: LinhaConversa[]
  calendly: string
  slots: number[] | null
  agora: number
  conhecimento: () => string
}

export function promptFrio(c: ContextoFrio): string {
  const { job } = c
  const primeira = job.kind === 'nova'
  const tipo = {
    nova: `PRIMEIRA MENSAGEM a um contacto que nunca falou connosco. Abre com "Olá${job.nomeCurto ? ` ${job.nomeCurto}` : ''}, tudo bem? Sou o Gui, da Elite Agency." Depois UMA observação concreta e verdadeira sobre o negócio dele (só a partir dos dados abaixo; se não houver nada concreto, fala do setor dele na zona), o que fazemos numa frase (presença digital que traz clientes/proprietários), e pergunta se tem 15 minutos esta semana. Acaba com esta frase exata numa linha nova: "${LINHA_OPT_OUT}"`,
    followup: 'FOLLOW-UP combinado depois de uma chamada de vendas. Retoma exatamente o próximo passo combinado (está no contexto) e propõe avançar.',
    retoque: `SEGUIMENTO a quem não respondeu (é a mensagem n.º ${job.touch + 1}). Curta e leve, sem culpa nem pressão. Traz UMA razão nova e concreta para conversar, tirada do contexto/notas (um imóvel, a zona, algo que a pessoa disse); se não houver nada concreto, uma ideia útil para o tipo de negócio dela. Acaba com uma pergunta simples de sim/não. Não uses frases feitas como "sei que a semana é corrida" ou "vou ser breve".${job.touch >= 3 ? ' É a última: diz que não voltas a insistir e deixa a porta aberta.' : ''}`,
  }[job.kind]
  const conversa = c.history.length ? c.history.slice(-30).map((m) => `${m.fromMe ? 'GUI' : 'LEAD'}: ${String(m.body || '').slice(0, 500)}`).join('\n') : '(sem mensagens anteriores no WhatsApp)'
  return `Escreve uma mensagem de WhatsApp do Gui. Agora: ${hoje(c.agora)}.

${blocoRegras(c.calendly, c.slots)}
${blocoAgenda(c.slots)}
TIPO: ${tipo}
${primeira ? '' : 'Não te apresentes outra vez como se fosse a primeira vez; não afirmes conversas que não existiram (lição 1). Se não há mensagens anteriores no WhatsApp, o contacto anterior foi por outro canal: não digas "a minha última mensagem".'}

CONTACTO:
Nome: ${job.nome || '(desconhecido)'}
Empresa: ${job.empresa || '(desconhecida)'}
Contexto: ${job.contexto || '(nenhum)'}

MENSAGENS ANTERIORES NESTA CONVERSA:
${conversa}

CONHECIMENTO DE VENDAS DA AGÊNCIA:
${c.conhecimento()}

Devolve só JSON: {"mensagem": "..."}`
}

export const SCHEMA_RESPOSTA: Record<string, unknown> = {
  type: 'object',
  properties: {
    resposta: { type: 'string' },
    intencao: { type: 'string', enum: [...INTENCOES] },
    passarAoGui: { type: 'boolean' },
    motivo: { type: 'string' },
    horaMarcada: { type: 'string' },
  },
  required: ['resposta', 'intencao', 'passarAoGui', 'motivo'],
}
export const SCHEMA_FRIO: Record<string, unknown> = { type: 'object', properties: { mensagem: { type: 'string' } }, required: ['mensagem'] }

export interface Resposta {
  resposta: string
  intencao: Intencao
  passarAoGui: boolean
  motivo: string
  horaMarcada?: string
}

const objeto = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** Resposta a uma mensagem recebida (já verificada pelas regras). */
export async function escreverResposta(ia: EscritorIA, ctx: ContextoResposta): Promise<Resposta> {
  let prompt = promptResposta(ctx)
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const out = objeto(await ia.pedir(prompt, SCHEMA_RESPOSTA))
    const intencao: Intencao = (INTENCOES as readonly string[]).includes(String(out.intencao)) ? (out.intencao as Intencao) : 'outro'
    const resposta = arrumar(out.resposta)
    const motivo = String(out.motivo ?? '').slice(0, 300)
    if (intencao === 'automatica' || !resposta) return { resposta: '', intencao, passarAoGui: false, motivo }
    const v = verificarMensagem(resposta)
    if (v.ok) return { resposta: v.texto, intencao, passarAoGui: out.passarAoGui === true, motivo, horaMarcada: String(out.horaMarcada ?? '').trim().slice(0, 40) }
    prompt += `\n\nA tua resposta anterior foi rejeitada: ${v.erros.join('; ')}. Corrige.`
  }
  return { resposta: '', intencao: 'outro', passarAoGui: true, motivo: 'A IA não conseguiu escrever uma resposta dentro das regras' }
}

/** Mensagem para um trabalho da ronda. */
export async function escreverFrio(ia: EscritorIA, ctx: ContextoFrio): Promise<{ mensagem: string } | { erro: string }> {
  let prompt = promptFrio(ctx)
  const primeira = ctx.job.kind === 'nova'
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const out = objeto(await ia.pedir(prompt, SCHEMA_FRIO))
    const v = verificarMensagem(arrumar(out.mensagem), { frio: true, primeira })
    if (v.ok) return { mensagem: v.texto }
    prompt += `\n\nA tua mensagem anterior foi rejeitada: ${v.erros.join('; ')}. Corrige.`
  }
  return { erro: 'A IA não conseguiu escrever uma mensagem dentro das regras' }
}

/** "Pedro" de "Pedro Exemplo (broker)"; nada para nomes com cara de empresa. */
export function primeiroNome(nome: unknown): string {
  const s = String(nome ?? '').replace(/\(.*?\)/g, '').trim()
  if (!s || /\b(lda|unipessoal|imobili|im[oó]veis|real estate|realty|group|grupo|loja|store|sa)\b/i.test(s) || /[A-Z]{3,}/.test(s)) return ''
  const w = s.split(/\s+/)[0] ?? ''
  return /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+$/.test(w) ? w : ''
}
