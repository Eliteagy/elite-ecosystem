/**
 * Texto rico dos criativos. Marcacao minima, sem aninhamento:
 *   **negrito**  ==destaque amarelo==  [[chip preto]]  {{cor de acento}}
 * O filtro PT-PT le o texto SEM a marcacao (semMarcacao).
 */
const RE = /\*\*([\s\S]+?)\*\*|==([\s\S]+?)==|\[\[([\s\S]+?)\]\]|\{\{([\s\S]+?)\}\}/g

/** Cola numero+unidade e "por ano" com espaco duro (U+00A0): nunca partem ao fim da linha. */
export const colarUnidades = (t: string): string =>
  t
    .replace(/(\d) (mil\b|€|%|anos?\b|dias?\b|meses\b|mês\b|horas?\b|sessões\b)/g, '$1 $2')
    .replace(/\bmais de (?=\d)/g, 'mais\u00a0de\u00a0')
    .replace(/\bpor ano\b/g, 'por ano')

export const esc = (t: string): string => colarUnidades(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function rico(t: string): string {
  return esc(t)
    .replace(RE, (_m, a?: string, b?: string, c?: string, d?: string) =>
      a !== undefined ? `<b>${a}</b>` : b !== undefined ? `<mark class="hy">${b}</mark>` : c !== undefined ? `<span class="chip">${c}</span>` : `<span class="ac">${d ?? ''}</span>`,
    )
    .replace(/\n/g, '<br>')
}

export const semMarcacao = (t: string): string => t.replace(RE, (_m, a?: string, b?: string, c?: string, d?: string) => a ?? b ?? c ?? d ?? '')
