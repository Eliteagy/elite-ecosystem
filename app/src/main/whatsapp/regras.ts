// Regras de vendas fixas para todas as mensagens que o fluxo escreve. Verificadas em código, não só pedidas
// no prompt: uma mensagem que falhe uma regra nunca é enviada.
//  - a mensagem a frio abre com "Sou o Gui, da Elite Agency" (nunca "Fala o Gui");
//  - nunca a palavra "marketing": diz-se "presença digital";
//  - sem preços, planos nem valores: o objetivo é uma chamada de 15 minutos;
//  - curta, PT-PT.

export const MAX_TAM = 600
export const MAX_TAM_FRIO = 520
export const LINHA_OPT_OUT = 'Se não fizer sentido, é só dizer e não volto a escrever.'

const PROIBIDOS: Array<{ re: RegExp; porque: string }> = [
  { re: /marketing/i, porque: 'usa "marketing" (dizer "presença digital")' },
  { re: /€|\beur(os?)?\b/i, porque: 'fala de valores em euros' },
  { re: /\b(plano|pack|pacote)\s+(standard|pro|ultra|b[aá]sico|premium)\b/i, porque: 'fala de planos' },
  { re: /\bfala o gui\b/i, porque: 'abre com "Fala o Gui"' },
  { re: /\b(sou (um|uma) (ia|intelig[eê]ncia artificial|assistente virtual|bot))\b/i, porque: 'diz que é uma IA' },
  { re: /\[[^\]]*\]|\{[^}]*\}|<[^>]+>/, porque: 'tem marcadores por preencher' },
]

/** Verifica uma mensagem antes de sair. `frio` = mensagem que nós começamos (não uma resposta). */
export function verificarMensagem(texto: unknown, o: { frio?: boolean; primeira?: boolean } = {}): { ok: boolean; erros: string[]; texto: string } {
  const erros: string[] = []
  const t = String(texto ?? '').trim()
  if (t.length < 8) erros.push('mensagem vazia ou curta demais')
  if (t.length > (o.frio ? MAX_TAM_FRIO : MAX_TAM)) erros.push(`mensagem longa demais (${t.length} caracteres)`)
  for (const p of PROIBIDOS) if (p.re.test(t)) erros.push(p.porque)
  if (o.primeira && !/sou o gui,? da elite agency/i.test(t)) erros.push('a primeira mensagem tem de dizer "Sou o Gui, da Elite Agency"')
  return { ok: erros.length === 0, erros, texto: t }
}

/**
 * Pedidos claros de "não me escreva mais": opt-out permanente de imediato. Um simples "não tenho interesse"
 * fica de fora de propósito: as lições de vendas mandam uma tentativa educada e depois fechar (a IA marca
 * "recusa"; a segunda é opt-out).
 */
const OPT_OUT = [
  /\bstop\b/i,
  /\bn[ãa]o (me )?(envie|mande|contacte|escreva|ligue)m?\b/i,
  /\bdeix[ea]m? de (me )?(enviar|mandar|contactar|escrever)/i,
  /\bremov[ae](-me)?\b|\bremover\b|\btir[ae][- ]me\b/i,
  /\bn[ãa]o volte[ms]? a (escrever|contactar|enviar)/i,
]
export const ehOptOut = (texto: unknown): boolean => OPT_OUT.some((re) => re.test(String(texto ?? '')))

/** Tira as aspas com que o modelo às vezes embrulha a resposta. */
export function arrumar(texto: unknown): string {
  return String(texto ?? '')
    .trim()
    .replace(/^["“”']+|["“”']+$/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
