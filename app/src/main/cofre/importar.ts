// Importar passwords exportadas do Google Password Manager / Chrome / Brave (CSV: name,url,username,password,note).
// O ficheiro tem as passwords em claro: lê-se aqui no main, entra cifrado no cofre e nunca vai ao ecrã.

export interface LinhaImportada {
  titulo: string
  url: string
  utilizador: string
  password: string
  notas: string
}

export const MAX_CSV = 5 * 1024 * 1024
const MAX_LINHAS = 5000

/** CSV com aspas (RFC 4180): campos com vírgulas, aspas dobradas e quebras de linha. */
export function lerCsv(txt: string): string[][] {
  const linhas: string[][] = []
  let campo = ''
  let linha: string[] = []
  let aspas = false
  const t = txt.replace(/^\uFEFF/, '')
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!
    if (aspas) {
      if (ch === '"' && t[i + 1] === '"') {
        campo += '"'
        i++
      } else if (ch === '"') aspas = false
      else campo += ch
    } else if (ch === '"') aspas = true
    else if (ch === ',') {
      linha.push(campo)
      campo = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++
      linha.push(campo)
      campo = ''
      if (linha.some((c) => c !== '')) linhas.push(linha)
      linha = []
      if (linhas.length > MAX_LINHAS) break
    } else campo += ch
  }
  linha.push(campo)
  if (linha.some((c) => c !== '')) linhas.push(linha)
  return linhas.slice(0, MAX_LINHAS + 1)
}

/** Título legível a partir do site quando o export não traz nome (ex.: "instagram.com"). */
function tituloDe(nome: string, url: string): string {
  if (nome.trim()) return nome.trim()
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url.trim() || 'Sem nome'
  }
}

export function linhasDoCsv(txt: string): LinhaImportada[] {
  const [cab, ...resto] = lerCsv(txt)
  if (!cab) throw new Error('O ficheiro está vazio.')
  const col = (...nomes: string[]): number => cab.findIndex((c) => nomes.includes(c.trim().toLowerCase()))
  const iNome = col('name', 'title', 'nome')
  const iUrl = col('url', 'origin', 'website', 'login_uri')
  const iUser = col('username', 'login', 'user', 'utilizador', 'login_username')
  const iPass = col('password', 'login_password')
  const iNota = col('note', 'notes', 'notas', 'extra')
  if (iPass < 0 || (iUrl < 0 && iNome < 0)) throw new Error('Não reconheço este ficheiro. Exporta do Google Password Manager ou do Brave (formato CSV).')
  const v = (l: string[], i: number): string => (i >= 0 ? (l[i] ?? '') : '')
  return resto
    .map((l) => ({ url: v(l, iUrl).trim(), utilizador: v(l, iUser).trim(), password: v(l, iPass), notas: v(l, iNota), titulo: tituloDe(v(l, iNome), v(l, iUrl)) }))
    .filter((l) => l.password || l.utilizador)
}
