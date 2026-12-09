// Tradução entre o formato da API do Notion (versão 2022-06-28) e o modelo da app (shared/notion.ts).
// As colunas e os valores são identificados pelo id da propriedade, que não muda quando alguém renomeia a coluna.
import { TIPOS_EDITAVEIS, type Base, type Coluna, type Data, type Linha, type Opcao, type Pessoa, type TipoColuna, type Valor } from '../../shared/notion'

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

const TIPOS: readonly TipoColuna[] = ['title', 'rich_text', 'number', 'select', 'status', 'multi_select', 'date', 'checkbox', 'people', 'url', 'email', 'phone_number', 'formula', 'rollup', 'relation', 'created_time', 'last_edited_time']
const GRUPOS = ['to_do', 'in_progress', 'complete'] as const

export const textoDe = (rich: unknown): string => arr(rich).map((r) => str(obj(r)['plain_text'])).join('')

function opcoesDe(tipo: TipoColuna, cfg: Obj): Opcao[] | undefined {
  if (tipo !== 'select' && tipo !== 'status' && tipo !== 'multi_select') return undefined
  const grupoDe = new Map<string, string>()
  arr(cfg['groups']).forEach((g, i) => {
    for (const id of arr(obj(g)['option_ids'])) grupoDe.set(str(id), GRUPOS[Math.min(i, 2)]!)
  })
  return arr(cfg['options']).map((o) => {
    const x = obj(o)
    const op: Opcao = { nome: str(x['name']), cor: str(x['color']) || 'default' }
    const g = grupoDe.get(str(x['id']))
    if (g) op.grupo = g
    return op
  })
}

/** Esquema de uma base de dados (GET /databases/{id}) → colunas, com o título primeiro. */
export function colunasDe(db: unknown): Coluna[] {
  const props = obj(obj(db)['properties'])
  const cols = Object.values(props).map((p): Coluna => {
    const x = obj(p)
    const t = str(x['type'])
    const tipo: TipoColuna = (TIPOS as readonly string[]).includes(t) ? (t as TipoColuna) : 'outro'
    const c: Coluna = { id: str(x['id']), nome: str(x['name']), tipo, editavel: TIPOS_EDITAVEIS.includes(tipo) }
    const op = opcoesDe(tipo, obj(x[t]))
    if (op) c.opcoes = op
    return c
  })
  return [...cols.filter((c) => c.tipo === 'title'), ...cols.filter((c) => c.tipo !== 'title')]
}

export const tituloDe = (db: unknown): string => textoDe(obj(db)['title']) || 'Sem título'

const dataDe = (v: unknown): Data | null => {
  const d = obj(v)
  return d['start'] ? { inicio: str(d['start']), fim: d['end'] ? str(d['end']) : null } : null
}

/** Valor de uma propriedade de página. */
export function valorDe(p: unknown): Valor {
  const x = obj(p)
  const t = str(x['type'])
  const v = x[t]
  switch (t) {
    case 'title':
    case 'rich_text':
      return textoDe(v)
    case 'number':
      return typeof v === 'number' ? v : null
    case 'select':
    case 'status':
      return v ? str(obj(v)['name']) || null : null
    case 'multi_select':
      return arr(v).map((o) => str(obj(o)['name']))
    case 'date':
      return dataDe(v)
    case 'checkbox':
      return v === true
    case 'people':
      return arr(v).map((u): Pessoa => ({ id: str(obj(u)['id']), nome: str(obj(u)['name']) || 'Sem nome' }))
    case 'url':
    case 'email':
    case 'phone_number':
    case 'created_time':
    case 'last_edited_time':
      return typeof v === 'string' ? v : null
    case 'relation':
      return arr(v).map((r) => str(obj(r)['id']))
    case 'formula': {
      const f = obj(v)
      const ft = str(f['type'])
      if (ft === 'date') return dataDe(f['date'])
      const fv = f[ft]
      return typeof fv === 'number' || typeof fv === 'string' || typeof fv === 'boolean' ? fv : null
    }
    case 'rollup': {
      const r = obj(v)
      const rt = str(r['type'])
      if (rt === 'number') return typeof r['number'] === 'number' ? (r['number'] as number) : null
      if (rt === 'date') return dataDe(r['date'])
      if (rt === 'array') return arr(r['array']).map((e) => String(valorDe(e) ?? '')).filter(Boolean)
      return null
    }
    default:
      return null
  }
}

/** Página de uma base (resultado de /query) → linha. */
export function linhaDe(pagina: unknown): Linha {
  const x = obj(pagina)
  const valores: Record<string, Valor> = {}
  for (const p of Object.values(obj(x['properties']))) {
    const id = str(obj(p)['id'])
    if (id) valores[id] = valorDe(p)
  }
  return { id: str(x['id']), url: str(x['url']), editadoEm: str(x['last_edited_time']), valores }
}

export function baseDe(db: unknown, paginas: unknown[]): Base {
  return { id: str(obj(db)['id']), titulo: tituloDe(db), colunas: colunasDe(db), linhas: paginas.filter((p) => !obj(p)['archived'] && !obj(p)['in_trash']).map(linhaDe) }
}

/** O Notion corta cada bloco de texto em 2000 caracteres. */
const ricoDe = (s: string): Obj[] => {
  const out: Obj[] = []
  for (let i = 0; i < s.length; i += 2000) out.push({ type: 'text', text: { content: s.slice(i, i + 2000) } })
  return out
}
const texto = (v: Valor): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '').slice(0, 20_000)

/**
 * Valor da app → corpo da propriedade para PATCH /pages ou POST /pages.
 * Recusa colunas só de leitura e opções que não existem na base (o Notion criaria uma opção nova sem querermos).
 */
export function propriedadeDe(c: Coluna, v: Valor): Obj {
  if (!c.editavel) throw new Error(`"${c.nome}" é calculada no Notion: não se edita aqui.`)
  const opcao = (nome: string): string => {
    if (c.opcoes && !c.opcoes.some((o) => o.nome === nome)) throw new Error(`"${nome}" não é uma opção de "${c.nome}".`)
    return nome
  }
  switch (c.tipo) {
    case 'title':
      return { title: ricoDe(texto(v)) }
    case 'rich_text':
      return { rich_text: ricoDe(texto(v)) }
    case 'number': {
      if (v === null || v === '') return { number: null }
      const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'))
      if (!Number.isFinite(n)) throw new Error(`"${c.nome}" tem de ser um número.`)
      return { number: n }
    }
    case 'select':
      return { select: typeof v === 'string' && v ? { name: opcao(v) } : null }
    case 'status':
      if (typeof v !== 'string' || !v) throw new Error(`Escolhe um estado para "${c.nome}".`)
      return { status: { name: opcao(v) } }
    case 'multi_select':
      return { multi_select: (Array.isArray(v) ? v : []).map((n) => ({ name: opcao(String(n)) })) }
    case 'date': {
      const d = v && typeof v === 'object' && !Array.isArray(v) ? (v as Data) : null
      if (!d?.inicio) return { date: null }
      if (Number.isNaN(Date.parse(d.inicio))) throw new Error(`Data inválida em "${c.nome}".`)
      return { date: { start: d.inicio, end: d.fim || null } }
    }
    case 'checkbox':
      return { checkbox: v === true }
    case 'people':
      return { people: (Array.isArray(v) ? v : []).map((p) => ({ id: typeof p === 'string' ? p : (p as Pessoa).id })).filter((p) => /^[0-9a-f-]{32,36}$/i.test(p.id)) }
    case 'url':
    case 'email':
    case 'phone_number':
      return { [c.tipo]: texto(v).trim() || null }
    default:
      throw new Error(`"${c.nome}" não se edita aqui.`)
  }
}

/** Pessoas únicas vistas nas colunas people de todas as bases. */
export function pessoasDe(bases: Base[]): Pessoa[] {
  const m = new Map<string, Pessoa>()
  for (const b of bases)
    for (const c of b.colunas.filter((x) => x.tipo === 'people'))
      for (const l of b.linhas) for (const p of (l.valores[c.id] as Pessoa[] | undefined) ?? []) if (p.id) m.set(p.id, p)
  return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt'))
}
