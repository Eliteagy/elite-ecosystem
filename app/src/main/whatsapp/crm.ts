// A porta do fluxo WhatsApp para o CRM da agência (a mesma base Postgres das Chamadas). Ligação própria e
// pequena; cada consulta fica no workspace da agência e é parametrizada. Os estados só andam para a frente
// (novo → contactado → qualificado); o fluxo nunca põe "cliente" (isso pede um pagamento) nem mexe em dinheiro.
// A DATABASE_URL vem do .env.local do CRM e nunca sai deste processo.
import { readFileSync } from 'node:fs'
import postgres from 'postgres'
import { ultimos9 } from './telefone'
import type { CrmWhatsapp, DadosRonda, EntradaCrm, RefCrm } from './tipos'

const RANK: Record<string, number> = { novo: 0, contactado: 1, qualificado: 2, cliente: 3, perdido: 3 }
const ORDEM_LEAD: Record<string, number> = { novo: 0, contactado: 1, reuniao: 2 }

/** DATABASE_URL de um .env (aceita aspas e comentários); null se não houver ou não for Postgres. */
export function lerDatabaseUrl(ficheiro: string): string | null {
  let texto: string
  try {
    texto = readFileSync(ficheiro, 'utf8')
  } catch {
    return null
  }
  for (const linha of texto.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?DATABASE_URL\s*=\s*(.*)\s*$/.exec(linha)
    if (!m) continue
    let v = (m[1] ?? '').trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    else v = v.replace(/\s+#.*$/, '')
    return /^postgres(ql)?:\/\//.test(v) ? v : null
  }
  return null
}

const diaLisboa = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' })
/** Junta "[27/11/2026] texto" às notas (formato do CRM). */
export function juntarNota(existente: string | null | undefined, texto: string, agora: number): string {
  const d = diaLisboa.format(new Date(agora))
  const linha = `[${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}] ${texto}`
  return existente && existente.trim() ? `${existente.replace(/\s+$/, '')}\n${linha}` : linha
}

type Sql = ReturnType<typeof postgres>

export function crmWhatsappPostgres(o: { ficheiroEnv: string; sql?: Sql; agora?: () => number }): CrmWhatsapp {
  const agora = o.agora ?? Date.now
  let sql: Sql | null = o.sql ?? null
  let ws: string | null = null
  let schema: { leadEstado: boolean; leadNotas: boolean; chamadas: boolean } | null = null

  async function ligar(): Promise<{ s: Sql; ws: string; schema: NonNullable<typeof schema> }> {
    if (!sql) {
      const url = lerDatabaseUrl(o.ficheiroEnv)
      if (!url) throw new Error('Falta a DATABASE_URL do CRM (CRM\\dashboard\\.env.local). Sem ela o WhatsApp não sabe quem é lead.')
      sql = postgres(url, { max: 2, prepare: false, idle_timeout: 30, connect_timeout: 10, onnotice: () => undefined })
    }
    const s = sql
    if (!ws) {
      const rows = await s<Array<{ id: string }>>`select id::text as id from workspace where tipo = 'agencia' order by (estado = 'activo') desc, created_at asc limit 1`
      if (!rows[0]) throw new Error('Não encontrei o workspace da agência no CRM.')
      ws = rows[0].id
    }
    if (!schema) {
      const cols = await s<Array<{ table_name: string; column_name: string }>>`select table_name, column_name from information_schema.columns where table_schema = 'public' and table_name in ('lead', 'chamada_lead')`
      const tem = (t: string, c: string): boolean => cols.some((r) => r.table_name === t && r.column_name === c)
      schema = { leadEstado: tem('lead', 'estado') && tem('lead', 'updated_at'), leadNotas: tem('lead', 'notas'), chamadas: tem('chamada_lead', 'proximo_passo_em') }
    }
    return { s, ws, schema }
  }

  return {
    async porTelefone(telefone): Promise<EntradaCrm | null> {
      const { s, ws: w, schema: sc } = await ligar()
      const cauda = ultimos9(telefone)
      if (cauda.length < 9) return null
      const [c] = await s<Array<{ id: string; nome: string; empresa: string | null; status: string; notas: string | null }>>`
        select id::text as id, nome, empresa, status::text as status, notas from cliente
        where workspace_id = ${w} and right(regexp_replace(coalesce(telefone, ''), '\\D', '', 'g'), 9) = ${cauda}
        order by (status = 'cliente') desc, updated_at desc limit 1`
      if (c) return { kind: 'cliente', ...c }
      const [l] = sc.leadEstado
        ? await s<Array<{ id: string; nome: string; empresa: string | null; estado: string; notas: string | null }>>`
            select id::text as id, nome, empresa, estado::text as estado, ${sc.leadNotas ? s`notas` : s`null::text as notas`} from lead
            where workspace_id = ${w} and right(regexp_replace(coalesce(telefone, ''), '\\D', '', 'g'), 9) = ${cauda}
            order by created_at desc limit 1`
        : await s<Array<{ id: string; nome: string; empresa: string | null; estado: string; notas: string | null }>>`
            select id::text as id, nome, empresa, 'novo'::text as estado, null::text as notas from lead
            where workspace_id = ${w} and right(regexp_replace(coalesce(telefone, ''), '\\D', '', 'g'), 9) = ${cauda}
            order by created_at desc limit 1`
      return l ? { kind: 'lead', ...l } : null
    },

    async paraRonda(): Promise<DadosRonda> {
      const { s, ws: w, schema: sc } = await ligar()
      const [clientes, leads, chamadas] = await Promise.all([
        s<Array<{ id: string; nome: string; empresa: string | null; telefone: string; status: string; notas: string | null; updated_ms: number }>>`
          select id::text as id, nome, empresa, telefone, status::text as status, notas, (extract(epoch from updated_at) * 1000)::float8 as updated_ms
          from cliente where workspace_id = ${w} and telefone is not null and telefone <> '' limit 20000`,
        sc.leadEstado
          ? s<Array<{ id: string; nome: string; empresa: string | null; telefone: string; estado: string }>>`select id::text as id, nome, empresa, telefone, estado::text as estado from lead where workspace_id = ${w} and telefone is not null and telefone <> '' limit 20000`
          : s<Array<{ id: string; nome: string; empresa: string | null; telefone: string; estado: string }>>`select id::text as id, nome, empresa, telefone, 'novo'::text as estado from lead where workspace_id = ${w} and telefone is not null and telefone <> '' limit 20000`,
        sc.chamadas
          ? s<Array<{ lead_id: string; proximo_passo_texto: string | null; proximo_ms: number }>>`
              select lead_id::text as lead_id, proximo_passo_texto, (extract(epoch from proximo_passo_em) * 1000)::float8 as proximo_ms from chamada_lead
              where workspace_id = ${w} and proximo_passo_em is not null and proximo_passo_em > now() - interval '15 days' limit 5000`
          : Promise.resolve([] as Array<{ lead_id: string; proximo_passo_texto: string | null; proximo_ms: number }>),
      ])
      return {
        clientes: clientes.map((r) => ({ id: r.id, nome: r.nome, empresa: r.empresa, telefone: r.telefone, status: r.status, notas: r.notas, updatedMs: Number(r.updated_ms) })),
        leads: leads.map((r) => ({ id: r.id, nome: r.nome, empresa: r.empresa, telefone: r.telefone, estado: r.estado })),
        chamadas: chamadas.map((r) => ({ leadId: r.lead_id, proximoTexto: r.proximo_passo_texto, proximoMs: Number(r.proximo_ms) })),
      }
    },

    async criarCliente(c): Promise<RefCrm> {
      const { s, ws: w } = await ligar()
      const notas = c.nota ? juntarNota('', c.nota.slice(0, 1000), agora()) : null
      const [row] = await s<Array<{ id: string }>>`insert into cliente (workspace_id, nome, empresa, telefone, status, origem, notas)
        values (${w}, ${String(c.nome || 'Sem nome').slice(0, 120)}, ${c.empresa ? String(c.empresa).slice(0, 120) : null}, ${c.telefone.slice(0, 30)},
          ${c.status}::cliente_status, ${c.origem.slice(0, 40)}, ${notas}) returning id::text as id`
      if (!row) throw new Error('O CRM não devolveu o id do cliente novo.')
      return { kind: 'cliente', id: row.id }
    },

    async avancar(ref, alvo): Promise<void> {
      if (!ref?.id) return
      const { s, ws: w, schema: sc } = await ligar()
      if (ref.kind === 'cliente') {
        const [c] = await s<Array<{ status: string }>>`select status::text as status from cliente where id = ${ref.id} and workspace_id = ${w}`
        if (!c || c.status === 'cliente' || c.status === 'perdido') return
        if (alvo !== 'perdido' && (RANK[alvo] ?? 0) <= (RANK[c.status] ?? 0)) return
        await s`update cliente set status = ${alvo}::cliente_status, updated_at = (now() at time zone 'utc') where id = ${ref.id} and workspace_id = ${w}`
      } else if (ref.kind === 'lead' && sc.leadEstado) {
        const estado = { contactado: 'contactado', qualificado: 'reuniao', perdido: 'perdido' }[alvo]
        const [l] = await s<Array<{ estado: string }>>`select estado::text as estado from lead where id = ${ref.id} and workspace_id = ${w}`
        if (!l || ['convertido', 'perdido', 'spam'].includes(l.estado)) return
        if (estado !== 'perdido' && (ORDEM_LEAD[estado] ?? 0) <= (ORDEM_LEAD[l.estado] ?? 0)) return
        await s`update lead set estado = ${estado}::lead_estado, lido = true, updated_at = (now() at time zone 'utc') where id = ${ref.id} and workspace_id = ${w}`
      }
    },

    async nota(ref, texto): Promise<void> {
      if (!ref?.id) return
      const { s, ws: w, schema: sc } = await ligar()
      const linha = String(texto).replace(/\s+/g, ' ').slice(0, 400)
      if (ref.kind === 'cliente') {
        const [c] = await s<Array<{ notas: string | null }>>`select notas from cliente where id = ${ref.id} and workspace_id = ${w}`
        if (!c) return
        const notas = juntarNota(c.notas, linha, agora())
        if (notas.length > 20000) return
        await s`update cliente set notas = ${notas}, updated_at = (now() at time zone 'utc') where id = ${ref.id} and workspace_id = ${w}`
      } else if (ref.kind === 'lead' && sc.leadNotas && sc.leadEstado) {
        const [l] = await s<Array<{ notas: string | null }>>`select notas from lead where id = ${ref.id} and workspace_id = ${w}`
        if (!l) return
        const notas = juntarNota(l.notas, linha, agora())
        if (notas.length > 5000) return
        await s`update lead set notas = ${notas}, updated_at = (now() at time zone 'utc') where id = ${ref.id} and workspace_id = ${w}`
      }
    },

    async fechar(): Promise<void> {
      if (sql && !o.sql) await sql.end({ timeout: 2 }).catch(() => undefined)
      sql = null
    },
  }
}
