// Puro (sem Node): usado pela app e pelo agendador na nuvem (Cloudflare Worker).
/** YYYYMM. O LinkedIn desliga cada versão ~1 ano depois: atualizar quando der "is not active". */
export const VERSAO_LINKEDIN = '202609'

/**
 * O "commentary" do LinkedIn usa o formato little text: estes caracteres têm de ir com barra.
 * As hashtags passam a {hashtag|\#|palavra} para continuarem clicáveis.
 */
export function textoLinkedin(t: string): string {
  const partes = t.split(/(#[\p{L}\p{N}_]+)/u)
  return partes
    .map((p) => {
      const m = /^#([\p{L}\p{N}_]+)$/u.exec(p)
      if (m) return `{hashtag|\\#|${m[1]}}`
      return p.replace(/[\\|{}@[\]()<>#*_~]/g, (c) => `\\${c}`)
    })
    .join('')
}
