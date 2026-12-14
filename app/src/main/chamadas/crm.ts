import { readFileSync } from 'node:fs'
import postgres from 'postgres'
import type { AnaliseChamada, ContactoCrm } from '../../shared/chamadas'

/**
 * Ponte das Chamadas com o CRM (Postgres do CRM/dashboard). Procura clientes e leads (só leitura) e, quando o Gui
 * carrega em "Guardar no CRM", escreve a chamada: no cliente junta uma linha às notas; no lead grava em chamada_lead.
 * Tudo parametrizado; a URL da BD vem do .env.local do CRM e nunca sai deste processo.
 */

export interface CrmChamadas {
  procurar(texto: string): Promise<ContactoCrm[]>
  porEmail(email: string): Promise<ContactoCrm | null>
  porNome(nome: string): Promise<ContactoCrm | null>
  guardar(c: ContactoCrm, d: { inicio: string; titulo: string; analise: AnaliseChamada }): Promise<void>
}

function lerEnv(ficheiro: string, nome: string): string | null {
  try {
    const v = new RegExp(`^${nome}=(.*)$`, 'm').exec(readFileSync(ficheiro, 'utf8'))?.[1]?.trim().replace(/^["']|["']$/g, '')
    return v || null
  } catch {
    return null
  }
}

const padrao = (t: string): string => `%${t.slice(0, 100).replace(/[\\%_]/g, (c) => `\\${c}`)}%`
type Linha = { tipo: 'cliente' | 'lead'; id: string; nome: string; empresa: string | null; email: string | null }
const contacto = (l: Linha): ContactoCrm => ({ tipo: l.tipo, id: l.id, nome: l.nome, empresa: l.empresa || null, email: l.email || null })

/** Linha curta para as notas do cliente. */
export function linhaNotas(inicio: string, a: AnaliseChamada): string {
  const d = new Date(inicio)
  const data = Number.isNaN(d.getTime()) ? '' : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
  return `\n${data}: Chamada (nota ${a.nota}/10). ${a.resumo}${a.proximoPasso ? ` Próximo passo: ${a.proximoPasso}` : ''}`.slice(0, 1500)
}

export function crmPostgres(ficheiroEnv: string): CrmChamadas {
  let sql: ReturnType<typeof postgres> | null = null
  const db = (): ReturnType<typeof postgres> => {
    if (sql) return sql
    const url = lerEnv(ficheiroEnv, 'DATABASE_URL')
    if (!url) throw new Error('CRM: falta DATABASE_URL no .env.local do CRM.')
    sql = postgres(url, { max: 2, idle_timeout: 20, connect_timeout: 15, prepare: false })
    return sql
  }
  const uma = async (rows: Linha[]): Promise<ContactoCrm | null> => (rows.length === 1 ? contacto(rows[0]!) : null)
  return {
    async procurar(texto) {
      const q = padrao(texto.trim())
      const rows = await db()<Linha[]>`
        (select 'cliente' as tipo, id::text, nome, empresa, email from cliente where nome ilike ${q} or email ilike ${q} or empresa ilike ${q} limit 10)
        union all
        (select 'lead' as tipo, id::text, nome, empresa, email from lead where nome ilike ${q} or email ilike ${q} or empresa ilike ${q} limit 10)`
      return rows.map(contacto)
    },
    async porEmail(email) {
      const e = email.trim().toLowerCase().slice(0, 200)
      if (!e.includes('@')) return null
      const c = await db()<Linha[]>`select 'cliente' as tipo, id::text, nome, empresa, email from cliente where lower(email) = ${e} limit 2`
      if (c.length) return uma(c)
      return uma(await db()<Linha[]>`select 'lead' as tipo, id::text, nome, empresa, email from lead where lower(email) = ${e} order by created_at desc limit 1`)
    },
    async porNome(nome) {
      const n = nome.trim().slice(0, 120)
      if (n.length < 4) return null
      const c = await db()<Linha[]>`select 'cliente' as tipo, id::text, nome, empresa, email from cliente where lower(nome) = lower(${n}) limit 2`
      if (c.length) return uma(c)
      return uma(await db()<Linha[]>`select 'lead' as tipo, id::text, nome, empresa, email from lead where lower(nome) = lower(${n}) limit 2`)
    },
    async guardar(c, d) {
      const s = db()
      if (c.tipo === 'cliente') {
        const r = await s`update cliente set notas = coalesce(notas, '') || ${linhaNotas(d.inicio, d.analise)}, updated_at = now() where id = ${c.id}::uuid`
        if (!r.count) throw new Error('Esse cliente já não existe no CRM.')
        return
      }
      const r = await s`
        insert into chamada_lead (workspace_id, lead_id, inicio, resumo, objecoes, proximo_passo_texto)
        select workspace_id, id, ${d.inicio}::timestamptz, ${d.analise.resumo}, ${s.json(d.analise.objecoes)}, ${d.analise.proximoPasso}
        from lead where id = ${c.id}::uuid`
      if (!r.count) throw new Error('Esse lead já não existe no CRM.')
    },
  }
}
