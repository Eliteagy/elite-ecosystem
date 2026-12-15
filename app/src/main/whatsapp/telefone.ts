// Números de telefone do fluxo WhatsApp. Guardam-se como dígitos internacionais sem "+" ("351900000001"),
// que é também o que o WhatsApp usa nos ids das conversas ("351900000001@c.us").

/** Dígitos internacionais de um número escrito de qualquer forma ("+351 900 000 001", "900000001", "00351…"). Null se não for um telefone. */
export function normTelefone(bruto: unknown): string | null {
  let d = String(bruto ?? '').slice(0, 40).replace(/\D/g, '')
  if (!d) return null
  if (d.startsWith('00')) d = d.slice(2)
  // Um número português sem indicativo (9 dígitos a começar por 2 ou 9).
  if (d.length === 9 && /^[29]/.test(d)) d = `351${d}`
  if (d.length < 10 || d.length > 15) return null
  return d
}

/** Telemóvel português (91, 92, 93, 96): os únicos que podem estar no WhatsApp para mensagens a frio. */
export const ehTelemovelPt = (d: unknown): boolean => /^3519[1236]\d{7}$/.test(String(d ?? ''))

/** Últimos 9 dígitos: é assim que se compara com o CRM, seja qual for o formato lá escrito. */
export const ultimos9 = (d: unknown): string => String(d ?? '').replace(/\D/g, '').slice(-9)

/** "+351 900 000 001" para o ecrã e as notas do CRM. */
export function telefoneBonito(d: unknown): string {
  const s = String(d ?? '')
  if (/^351\d{9}$/.test(s)) return `+351 ${s.slice(3, 6)} ${s.slice(6, 9)} ${s.slice(9)}`
  return s ? `+${s}` : ''
}
