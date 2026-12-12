import postgres from 'postgres'
import { CAMINHOS, lerEnv } from './segredos'

/**
 * CRM (Postgres of CRM/dashboard). Read-only: leads and clients. Everything is a
 * parameterised query; limits are clamped so one call never pulls the whole database.
 */
export const ESTADOS_CLIENTE = ['novo', 'contactado', 'qualificado', 'cliente', 'perdido'] as const

type Sql = ReturnType<typeof postgres>
let sql: Sql | null = null

function db(): Sql {
  if (sql) return sql
  const url = lerEnv(CAMINHOS.crmEnv, 'DATABASE_URL')
  if (!url) throw new Error('CRM: falta DATABASE_URL no .env.local do CRM.')
  sql = postgres(url, { max: 2, idle_timeout: 20, connect_timeout: 15, prepare: false })
  return sql
}

export const limite = (n: unknown, def: number, max: number): number => {
  const v = Math.trunc(Number(n))
  return Number.isFinite(v) && v > 0 ? Math.min(v, max) : def
}

/** `%texto%` for ILIKE, with the LIKE wildcards in the text escaped. */
export const padrao = (t: string): string => `%${t.slice(0, 100).replace(/[\\%_]/g, (c) => `\\${c}`)}%`

export async function leads(o: { pesquisa?: string; limite?: number }) {
  const s = db()
  const q = o.pesquisa?.trim() ? padrao(o.pesquisa.trim()) : null
  // The live database has the original lead columns only (no estado/notas yet): read just those.
  return s`
    select id, nome, email, telefone, empresa, origem, lido, left(mensagem, 500) as mensagem, created_at
    from lead
    where (${q}::text is null or nome ilike ${q} or email ilike ${q} or telefone ilike ${q} or empresa ilike ${q})
    order by created_at desc
    limit ${limite(o.limite, 20, 100)}`
}

export async function clientes(o: { pesquisa?: string; status?: string; limite?: number }) {
  const s = db()
  const q = o.pesquisa?.trim() ? padrao(o.pesquisa.trim()) : null
  const status = o.status && (ESTADOS_CLIENTE as readonly string[]).includes(o.status) ? o.status : null
  return s`
    select id, nome, email, telefone, empresa, instagram, status, valor_cents, avenca_cents,
           origem, fechado_em, renova_em, left(notas, 500) as notas, created_at
    from cliente
    where (${q}::text is null or nome ilike ${q} or email ilike ${q} or telefone ilike ${q} or empresa ilike ${q})
      and (${status}::text is null or status::text = ${status})
    order by created_at desc
    limit ${limite(o.limite, 20, 100)}`
}

export async function fecharCrm(): Promise<void> {
  await sql?.end({ timeout: 2 })
  sql = null
}
