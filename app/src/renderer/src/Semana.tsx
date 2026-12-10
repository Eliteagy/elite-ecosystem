// Agência → Semana: a página "Preparação da semana" do Notion, editável aqui (mock aprovado 09/12/2026,
// design/mock-semana). O Notion manda: cada mudança vai já para lá, e o que mudam lá chega aqui a cada 30 s.
// As colunas são lidas do esquema do Notion, por isso uma coluna nova lá aparece aqui sem mexer no código.
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Check, ExternalLink, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { somar, type Base, type Coluna, type Data, type EstadoNotion, type Linha, type Pessoa, type Valor } from '../../shared/notion'
import './semana.css'

const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))
const hojeIso = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const norm = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const maiuscula = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
const iniciais = (n: string): string => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('')
const nf = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 2 })
const ehPct = (c: Coluna): boolean => c.nome.includes('%')

const COR: Record<string, string> = { red: '#ff8a80', orange: '#ffb340', yellow: '#ffd60a', green: '#34c759', blue: '#64a8ff', purple: '#bf9bff', pink: '#ff8ac4', brown: '#c9a27e', gray: '#a1a1a6', default: '#a1a1a6' }
const corDe = (c: Coluna | undefined, nome: string): string => COR[c?.opcoes?.find((o) => o.nome === nome)?.cor ?? 'default'] ?? COR['default']!

/** Texto para mostrar um valor numa célula. */
function mostrar(c: Coluna, v: Valor): string {
  if (v === null || v === undefined || v === '') return ''
  if (typeof v === 'number') return ehPct(c) && Math.abs(v) <= 1.5 ? `${Math.round(v * 100)}%` : nf.format(v)
  if (typeof v === 'boolean') return v ? '✓' : ''
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'string' ? x : (x as Pessoa).nome)).join(', ')
  if (typeof v === 'object') {
    const d = v as Data
    const f = (s: string) => new Date(s.length === 10 ? `${s}T12:00:00` : s).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', year: s.slice(0, 4) === String(new Date().getFullYear()) ? undefined : 'numeric' })
    return d.fim ? `${f(d.inicio)} → ${f(d.fim)}` : f(d.inicio)
  }
  return String(v)
}

// ---- que base é o quê (por nome, com plano B pela forma) ----
const col = (b: Base | undefined, ...tipos: Coluna['tipo'][]): Coluna | undefined => b?.colunas.find((c) => tipos.includes(c.tipo))
const colNome = (b: Base | undefined, re: RegExp, ...tipos: Coluna['tipo'][]): Coluna | undefined => b?.colunas.find((c) => re.test(norm(c.nome)) && (!tipos.length || tipos.includes(c.tipo)))
const numericas = (b: Base): Coluna[] => b.colunas.filter((c) => c.tipo === 'number' || ((c.tipo === 'formula' || c.tipo === 'rollup') && b.linhas.some((l) => typeof l.valores[c.id] === 'number')))
type Tipo = 'tarefas' | 'contas' | 'quadro' | 'tabela'
function tipoDe(b: Base): Tipo {
  const t = norm(b.titulo)
  if (/tarefa|todo|to-do/.test(t)) return 'tarefas'
  if (/conta|call|metric|numero/.test(t) || numericas(b).length >= 3) return 'contas'
  if (col(b, 'status', 'select')) return 'quadro'
  return 'tabela'
}
const ordenar = (bs: Base[]): Base[] => {
  const ord: Record<Tipo, number> = { tarefas: 0, contas: 1, quadro: 2, tabela: 3 }
  return [...bs].sort((a, b) => ord[tipoDe(a)] - ord[tipoDe(b)])
}

/** Feito = grupo "complete" do status, ou caixa marcada. */
function feito(b: Base, l: Linha): boolean {
  const st = col(b, 'status')
  if (st) return st.opcoes?.find((o) => o.nome === l.valores[st.id])?.grupo === 'complete'
  const cb = col(b, 'checkbox')
  return cb ? l.valores[cb.id] === true : false
}
const dataDe = (b: Base, l: Linha): string | null => {
  const c = colNome(b, /prazo|data|dia|date|due/, 'date') ?? col(b, 'date')
  const v = c ? (l.valores[c.id] as Data | null) : null
  return v?.inicio?.slice(0, 10) ?? null
}
const respCol = (b: Base | undefined): Coluna | undefined => colNome(b, /respons|owner|pessoa|assign/, 'people', 'select') ?? col(b, 'people')
const respDe = (b: Base, l: Linha): string[] => {
  const c = respCol(b)
  if (!c) return []
  const v = l.valores[c.id]
  return Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : (x as Pessoa).nome)) : typeof v === 'string' && v ? [v] : []
}

// ---- editor de um campo ----
function Campo({ c, v, pessoas, onMudar }: { c: Coluna; v: Valor; pessoas: Pessoa[]; onMudar: (v: Valor) => void }) {
  const [t, setT] = useState(typeof v === 'string' || typeof v === 'number' ? String(v) : '')
  useEffect(() => setT(typeof v === 'string' || typeof v === 'number' ? String(v) : ''), [v])
  if (!c.editavel) return <span className="sm-ro" title="Calculado no Notion">{mostrar(c, v) || '—'}</span>
  switch (c.tipo) {
    case 'title':
    case 'rich_text':
    case 'url':
    case 'email':
    case 'phone_number':
    case 'number': {
      const larga = c.tipo === 'rich_text'
      const props = {
        className: 'inp',
        value: t,
        inputMode: c.tipo === 'number' ? ('decimal' as const) : undefined,
        onChange: (e: { target: { value: string } }) => setT(e.target.value),
        onBlur: () => {
          if (t !== (typeof v === 'string' || typeof v === 'number' ? String(v) : '')) onMudar(c.tipo === 'number' ? t : t)
        },
      }
      return larga ? <textarea rows={3} {...props} /> : <input {...props} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
    }
    case 'select':
    case 'status':
      return (
        <select className="inp" value={typeof v === 'string' ? v : ''} onChange={(e) => onMudar(e.target.value || null)}>
          {c.tipo === 'select' && <option value="">—</option>}
          {c.opcoes?.map((o) => <option key={o.nome} value={o.nome}>{o.nome}</option>)}
        </select>
      )
    case 'multi_select': {
      const sel = Array.isArray(v) ? (v as string[]) : []
      return (
        <div className="sm-chips">
          {c.opcoes?.map((o) => (
            <button key={o.nome} type="button" className={`sm-chip ${sel.includes(o.nome) ? 'on' : ''}`} onClick={() => onMudar(sel.includes(o.nome) ? sel.filter((x) => x !== o.nome) : [...sel, o.nome])}>{o.nome}</button>
          ))}
        </div>
      )
    }
    case 'date': {
      const d = v as Data | null
      return <input className="inp" type="date" value={d?.inicio?.slice(0, 10) ?? ''} onChange={(e) => onMudar(e.target.value ? { inicio: e.target.value } : null)} />
    }
    case 'checkbox':
      return <input type="checkbox" checked={v === true} onChange={(e) => onMudar(e.target.checked)} />
    case 'people': {
      const sel = Array.isArray(v) ? (v as Pessoa[]) : []
      return (
        <div className="sm-chips">
          {pessoas.map((p) => {
            const on = sel.some((x) => x.id === p.id)
            return <button key={p.id} type="button" className={`sm-chip ${on ? 'on' : ''}`} onClick={() => onMudar(on ? sel.filter((x) => x.id !== p.id) : [...sel, p])}>{p.nome}</button>
          })}
          {!pessoas.length && <span className="mut small">Sem pessoas conhecidas</span>}
        </div>
      )
    }
    default:
      return <span className="sm-ro">{mostrar(c, v) || '—'}</span>
  }
}

function Pill({ c, v }: { c: Coluna | undefined; v: Valor }) {
  if (!c || typeof v !== 'string' || !v) return <span className="mut">—</span>
  const cor = corDe(c, v)
  return <span className="sm-pill" style={{ color: cor, borderColor: `${cor}59` }}>{v}</span>
}
function Gente({ nomes }: { nomes: string[] }) {
  if (!nomes.length) return <span className="mut">—</span>
  return <span className="sm-av">{nomes.map((n) => <span key={n}><i>{iniciais(n)}</i>{n.split(' ')[0]}</span>)}</span>
}

// ---- gaveta para editar uma linha inteira ----
function Gaveta({ b, l, pessoas, onMudar, onApagar, onFechar }: { b: Base; l: Linha; pessoas: Pessoa[]; onMudar: (c: Coluna, v: Valor) => void; onApagar: () => void; onFechar: () => void }) {
  const [confirmar, setConfirmar] = useState(false)
  return (
    <div className="sm-gav-fundo" onClick={onFechar}>
      <aside className="sm-gav" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Editar linha">
        <div className="sm-gav-h">
          <span className="mut small">{maiuscula(b.titulo)}</span>
          <span className="sp" />
          <button type="button" className="btn sm" onClick={() => void window.api.notion.abrir(l.url)} title="Abrir no Notion"><ExternalLink size={14} /></button>
          <button type="button" className="btn sm" onClick={onFechar} aria-label="Fechar"><X size={14} /></button>
        </div>
        {b.colunas.map((c) => (
          <label key={c.id} className="sm-campo">
            <span className="rotulo">{c.nome}</span>
            <Campo c={c} v={l.valores[c.id] ?? null} pessoas={pessoas} onMudar={(v) => onMudar(c, v)} />
          </label>
        ))}
        <div className="sm-gav-p">
          {confirmar ? (
            <>
              <span className="small">Vai para o lixo do Notion (recuperável lá 30 dias).</span>
              <button type="button" className="btn sm" onClick={() => setConfirmar(false)}>Cancelar</button>
              <button type="button" className="btn sm sm-perigo" onClick={onApagar}>Apagar</button>
            </>
          ) : (
            <button type="button" className="btn sm" onClick={() => setConfirmar(true)}><Trash2 size={14} /> Apagar</button>
          )}
        </div>
      </aside>
    </div>
  )
}

// ---- vistas ----
type Mudar = (b: Base, l: Linha, c: Coluna, v: Valor) => void

function Tarefas({ b, onMudar, onCriar, onAbrir, compacto }: { b: Base; onMudar: Mudar; onCriar: (titulo: string) => void; onAbrir: (l: Linha) => void; compacto?: boolean }) {
  const [quando, setQuando] = useState<'hoje' | 'semana' | 'todas'>('hoje')
  const [quem, setQuem] = useState<string>('')
  const [novo, setNovo] = useState('')
  const st = col(b, 'status')
  const pr = colNome(b, /priorid/, 'select', 'status')
  const tipo = colNome(b, /^tipo/, 'select', 'multi_select')
  const esf = colNome(b, /esforc/, 'select')
  const desc = colNome(b, /descri|nota/, 'rich_text')
  const titulo = b.colunas[0]!
  const hoje = hojeIso()
  const fimSemana = (() => {
    const d = new Date(`${hoje}T12:00:00`)
    d.setDate(d.getDate() + ((7 - d.getDay()) % 7))
    return d.toISOString().slice(0, 10)
  })()
  const nomes = useMemo(() => [...new Set(b.linhas.flatMap((l) => respDe(b, l)))].sort(), [b])
  const linhas = b.linhas
    .filter((l) => {
      const d = dataDe(b, l)
      if (quando === 'hoje') return d === hoje || (!!d && d < hoje && !feito(b, l))
      if (quando === 'semana') return !d || d <= fimSemana
      return true
    })
    .filter((l) => !quem || respDe(b, l).includes(quem))
    .filter((l) => String(l.valores[titulo.id] ?? '').trim())
    .sort((x, y) => Number(feito(b, x)) - Number(feito(b, y)) || (dataDe(b, x) ?? '9').localeCompare(dataDe(b, y) ?? '9'))

  const alternar = (l: Linha): void => {
    if (st) {
      const alvo = feito(b, l) ? st.opcoes?.find((o) => o.grupo === 'to_do') : st.opcoes?.find((o) => o.grupo === 'complete')
      if (alvo) onMudar(b, l, st, alvo.nome)
      return
    }
    const cb = col(b, 'checkbox')
    if (cb) onMudar(b, l, cb, !(l.valores[cb.id] === true))
  }
  const criar = (): void => {
    const t = novo.trim()
    if (!t) return
    onCriar(t)
    setNovo('')
  }

  return (
    <section className="sm-card">
      <h3>
        {maiuscula(b.titulo)}
        <span className="sp" />
        {!compacto && (
          <>
            <span className="segmento sm-seg">
              {(['hoje', 'semana', 'todas'] as const).map((q) => <button key={q} type="button" className={quando === q ? 'on' : ''} onClick={() => setQuando(q)}>{maiuscula(q)}</button>)}
            </span>
            {nomes.length > 1 && (
              <span className="segmento sm-seg">
                <button type="button" className={!quem ? 'on' : ''} onClick={() => setQuem('')}>Todos</button>
                {nomes.map((n) => <button key={n} type="button" className={quem === n ? 'on' : ''} onClick={() => setQuem(n)}>{n.split(' ')[0]}</button>)}
              </span>
            )}
          </>
        )}
        <span className="mut small">{linhas.filter((l) => feito(b, l)).length} / {linhas.length} feitas</span>
      </h3>
      <div className="sm-scroll">
        <table className="sm-t">
          <thead>
            <tr><th /><th>{titulo.nome}</th>{respCol(b) && <th>{respCol(b)!.nome}</th>}{tipo && <th>{tipo.nome}</th>}{pr && <th>{pr.nome}</th>}{esf && <th>{esf.nome}</th>}<th>Prazo</th></tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const ok = feito(b, l)
              const d = dataDe(b, l)
              return (
                <tr key={l.id} className={ok ? 'feito' : ''} onClick={() => onAbrir(l)}>
                  <td><button type="button" className={`sm-chk ${ok ? 'ok' : ''}`} aria-label={ok ? 'Marcar por fazer' : 'Marcar feita'} onClick={(e) => { e.stopPropagation(); alternar(l) }}>{ok && <Check size={11} strokeWidth={3} />}</button></td>
                  <td className="sm-tit">{String(l.valores[titulo.id] ?? '')}{desc && l.valores[desc.id] ? <small>{String(l.valores[desc.id])}</small> : null}</td>
                  {respCol(b) && <td><Gente nomes={respDe(b, l)} /></td>}
                  {tipo && <td>{mostrar(tipo, l.valores[tipo.id] ?? null) || <span className="mut">—</span>}</td>}
                  {pr && <td><Pill c={pr} v={l.valores[pr.id] ?? null} /></td>}
                  {esf && <td>{mostrar(esf, l.valores[esf.id] ?? null) || <span className="mut">—</span>}</td>}
                  <td className={d && d < hoje && !ok ? 'sm-atraso' : ''}>{d ? (d === hoje ? 'Hoje' : new Date(`${d}T12:00:00`).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })) : <span className="mut">—</span>}</td>
                </tr>
              )
            })}
            {!linhas.length && <tr className="sm-vazio"><td colSpan={7}>Nada {quando === 'hoje' ? 'para hoje' : quando === 'semana' ? 'para esta semana' : 'aqui'}.</td></tr>}
          </tbody>
        </table>
      </div>
      <form className="sm-add" onSubmit={(e) => { e.preventDefault(); criar() }}>
        <Plus size={14} />
        <input className="sm-add-inp" placeholder="Adicionar tarefa para hoje… (Enter)" value={novo} onChange={(e) => setNovo(e.target.value)} maxLength={500} />
      </form>
    </section>
  )
}

function Contas({ b, onMudar, compacto }: { b: Base; onMudar: Mudar; compacto?: boolean }) {
  const titulo = b.colunas[0]!
  const nums = numericas(b)
  const outras = compacto ? [] : b.colunas.filter((c) => c !== titulo && !nums.includes(c))
  const curta = (c: Coluna): string => {
    if (!compacto) return c.nome
    const n = norm(c.nome)
    return /cold/.test(n) ? 'Calls' : /atender/.test(n) ? 'Atend.' : /meets? marcad/.test(n) ? 'Meets' : /vendas fech/.test(n) ? 'Vendas' : /sales/.test(n) ? 'Sales' : c.nome
  }
  const preferidas = [/cold/, /atender/, /meets? marcad/, /vendas fech/].map((re) => nums.find((c) => re.test(norm(c.nome)))).filter((c): c is Coluna => !!c)
  const visiveis = compacto ? (preferidas.length >= 2 ? preferidas : nums.filter((c) => !ehPct(c)).slice(0, 4)) : nums
  const linhas = [...b.linhas].sort((x, y) => (dataDe(b, y) ?? y.editadoEm).localeCompare(dataDe(b, x) ?? x.editadoEm))
  const mostradas = compacto ? linhas.filter((l) => visiveis.some((c) => typeof l.valores[c.id] === 'number')).slice(0, 8) : linhas
  const max = Math.max(1, ...linhas.map((l) => (typeof l.valores[visiveis[0]?.id ?? ''] === 'number' ? (l.valores[visiveis[0]!.id] as number) : 0)))
  const [editar, setEditar] = useState<string | null>(null)
  return (
    <section className="sm-card">
      <h3>{maiuscula(b.titulo)}<span className="sp" /><span className="mut small">{compacto ? 'últimas semanas' : `${linhas.length} linhas`}</span></h3>
      <div className="sm-scroll">
        <table className="sm-t sm-num">
          <thead><tr><th className="txt">{compacto ? 'Semana' : titulo.nome}</th>{outras.map((c) => <th key={c.id} className="txt">{c.nome}</th>)}{visiveis.map((c) => <th key={c.id} title={c.nome}>{curta(c)}</th>)}</tr></thead>
          <tbody>
            {mostradas.map((l) => (
              <tr key={l.id}>
                <td className="txt">{(compacto ? String(l.valores[titulo.id] ?? '').replace(/^Semana\s+/i, '').replace(/\s*\(confirmar\)/i, '*') : String(l.valores[titulo.id] ?? '')) || <span className="mut">Sem nome</span>}</td>
                {outras.map((c) => <td key={c.id} className="txt">{mostrar(c, l.valores[c.id] ?? null) || <span className="mut">—</span>}</td>)}
                {visiveis.map((c, i) => {
                  const v = l.valores[c.id] ?? null
                  const k = `${l.id}:${c.id}`
                  return (
                    <td key={c.id} className={c.editavel ? 'ed' : ''} onClick={() => c.editavel && setEditar(k)}>
                      {editar === k ? (
                        <input autoFocus className="inp sm-inl" inputMode="decimal" defaultValue={typeof v === 'number' ? String(v) : ''} onBlur={(e) => { setEditar(null); if (e.target.value !== (typeof v === 'number' ? String(v) : '')) onMudar(b, l, c, e.target.value) }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditar(null) }} />
                      ) : (
                        <>{compacto && i === 0 && typeof v === 'number' && <span className="sm-bar" style={{ width: `${Math.max(4, (v / max) * 56)}px` }} />}{mostrar(c, v)}</>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td className="txt">SOMA{compacto ? ` (${linhas.length})` : ''}</td>{outras.map((c) => <td key={c.id} />)}{visiveis.map((c) => <td key={c.id}>{ehPct(c) || c.tipo !== 'number' ? '' : nf.format(somar(b.linhas, c.id))}</td>)}</tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}

function Quadro({ b, onMudar, onAbrir }: { b: Base; onMudar: Mudar; onAbrir: (l: Linha) => void }) {
  // agrupa pela coluna de estado do quadro no Notion (ex.: Estado: Ativo/Possível), não por outra status qualquer
  const g = colNome(b, /^(estado|status|fase|etapa)/, 'select', 'status') ?? col(b, 'status') ?? col(b, 'select')!
  const titulo = b.colunas[0]!
  const grupos = [...(g.opcoes ?? []).map((o) => o.nome), '']
  const [sobre, setSobre] = useState<string | null>(null)
  const largar = (e: DragEvent, grupo: string): void => {
    e.preventDefault()
    setSobre(null)
    const l = b.linhas.find((x) => x.id === e.dataTransfer.getData('text/linha'))
    if (l && (l.valores[g.id] ?? '') !== grupo && (grupo || g.tipo === 'select')) onMudar(b, l, g, grupo || null)
  }
  return (
    <section className="sm-card sm-card-q">
      <h3>{maiuscula(b.titulo)}<span className="sp" /><span className="mut small">arrasta entre colunas</span></h3>
    <div className="sm-quadro">
      {grupos.map((gr) => {
        const ls = b.linhas.filter((l) => (l.valores[g.id] ?? '') === gr)
        if (!gr && !ls.length) return null
        return (
          <section key={gr || '_'} className={`sm-col ${sobre === gr ? 'sobre' : ''}`} onDragOver={(e) => { e.preventDefault(); setSobre(gr) }} onDragLeave={() => setSobre(null)} onDrop={(e) => largar(e, gr)}>
            <h4><span className="dot" style={{ background: gr ? corDe(g, gr) : COR['default'] }} />{gr || `Sem ${g.nome}`}<span className="mut">{ls.length}</span></h4>
            {ls.map((l) => (
              <article key={l.id} className="sm-cartao" draggable onDragStart={(e) => e.dataTransfer.setData('text/linha', l.id)} onClick={() => onAbrir(l)}>
                <b>{String(l.valores[titulo.id] ?? '') || 'Sem nome'}</b>
                {b.colunas.filter((c) => c !== titulo && c !== g && l.valores[c.id] !== null && l.valores[c.id] !== '' && !(Array.isArray(l.valores[c.id]) && !(l.valores[c.id] as unknown[]).length)).slice(0, 3).map((c) => <small key={c.id}>{c.nome}: {mostrar(c, l.valores[c.id] ?? null)}</small>)}
              </article>
            ))}
          </section>
        )
      })}
    </div>
    </section>
  )
}

function Tabela({ b, onAbrir }: { b: Base; onAbrir: (l: Linha) => void }) {
  return (
    <section className="sm-card">
      <h3>{maiuscula(b.titulo)}<span className="sp" /><span className="mut small">{b.linhas.length} linhas</span></h3>
      <div className="sm-scroll">
        <table className="sm-t">
          <thead><tr>{b.colunas.map((c) => <th key={c.id}>{c.nome}</th>)}</tr></thead>
          <tbody>{b.linhas.map((l) => <tr key={l.id} onClick={() => onAbrir(l)}>{b.colunas.map((c) => <td key={c.id}>{mostrar(c, l.valores[c.id] ?? null)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </section>
  )
}

function Kpi({ rotulo, valor, nota }: { rotulo: string; valor: ReactNode; nota?: string }) {
  return <div className="sm-kpi"><small>{rotulo}</small><div>{valor}</div>{nota && <em>{nota}</em>}</div>
}

// ---- ecrã ----
export function Semana({ onLigacoes }: { onLigacoes: () => void }) {
  const [e, setE] = useState<EstadoNotion | null>(null)
  const [aba, setAba] = useState<string>('resumo')
  const [aberta, setAberta] = useState<{ base: string; linha: string } | null>(null)
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null)
  const [, tique] = useState(0)
  const temporizador = useRef<number | null>(null)

  const avisar = useCallback((erro: boolean, texto: string) => {
    setAviso({ erro, texto })
    if (temporizador.current) window.clearTimeout(temporizador.current)
    temporizador.current = window.setTimeout(() => setAviso(null), erro ? 7000 : 3200)
  }, [])

  useEffect(() => {
    window.api.notion.estado().then(setE).catch((x) => avisar(true, msg(x)))
    const off = window.api.notion.aoEvento((ev) => setE(ev.estado))
    void window.api.notion.sincronizar().catch(() => undefined)
    const t = window.setInterval(() => tique((n) => n + 1), 10_000)
    return () => {
      off()
      window.clearInterval(t)
    }
  }, [avisar])

  const bases = useMemo(() => ordenar(e?.bases ?? []), [e])
  const tarefas = bases.find((b) => tipoDe(b) === 'tarefas')
  const contas = bases.find((b) => tipoDe(b) === 'contas')

  const mudar: Mudar = (b, l, c, v) => {
    // otimista: muda já no ecrã; se o Notion recusar, volta ao estado real
    setE((s) => (s ? { ...s, bases: s.bases.map((x) => (x.id !== b.id ? x : { ...x, linhas: x.linhas.map((y) => (y.id !== l.id ? y : { ...y, valores: { ...y.valores, [c.id]: c.tipo === 'number' && typeof v === 'string' ? (v.trim() === '' ? null : Number(v.replace(',', '.'))) : v } })) })) } : s))
    window.api.notion
      .atualizar(b.id, l.id, c.id, v)
      .then((n) => {
        setE(n)
        const t = String(l.valores[b.colunas[0]!.id] ?? '') || 'Linha'
        avisar(false, `"${t.slice(0, 40)}" · ${c.nome} → ${mostrar(c, v as Valor) || 'vazio'} · enviado para o Notion`)
      })
      .catch((x) => {
        avisar(true, msg(x))
        void window.api.notion.estado().then(setE)
      })
  }
  const criarTarefa = (titulo: string): void => {
    if (!tarefas) return
    const v: Record<string, Valor> = { [tarefas.colunas[0]!.id]: titulo }
    const d = colNome(tarefas, /prazo|data|dia|date|due/, 'date') ?? col(tarefas, 'date')
    if (d) v[d.id] = { inicio: hojeIso() }
    const st = col(tarefas, 'status')
    const inicial = st?.opcoes?.find((o) => o.grupo === 'to_do')?.nome
    if (st && inicial) v[st.id] = inicial
    window.api.notion
      .criar(tarefas.id, v)
      .then((n) => {
        setE(n)
        avisar(false, `"${titulo.slice(0, 40)}" criada no Notion`)
      })
      .catch((x) => avisar(true, msg(x)))
  }
  const apagar = (b: Base, l: Linha): void => {
    setAberta(null)
    window.api.notion
      .arquivar(b.id, l.id)
      .then((n) => {
        setE(n)
        avisar(false, 'Apagada (está no lixo do Notion)')
      })
      .catch((x) => avisar(true, msg(x)))
  }

  if (!e) return <div className="pad mut">A carregar…</div>
  if (!e.ligado)
    return (
      <div className="vazio">
        <div>
          <b>Liga a página do Notion</b>
          A "Preparação da semana" aparece aqui: tarefas, contas das calls e clientes, editáveis nos dois sentidos.
          <br />
          <button type="button" className="btn pri" onClick={onLigacoes} style={{ marginTop: 12 }}>Ir a Ligações → Notion</button>
        </div>
      </div>
    )

  const segs = e.sincronizadoEm ? Math.max(0, Math.round((Date.now() - Date.parse(e.sincronizadoEm)) / 1000)) : null
  const quando = segs === null ? 'nunca' : segs < 60 ? `há ${segs} s` : segs < 3600 ? `há ${Math.round(segs / 60)} min` : new Date(e.sincronizadoEm!).toLocaleString('pt-PT')
  const abertaB = aberta ? bases.find((b) => b.id === aberta.base) : undefined
  const abertaL = abertaB?.linhas.find((l) => l.id === aberta!.linha)
  const abrir = (b: Base) => (l: Linha) => setAberta({ base: b.id, linha: l.id })

  // números do topo
  const hoje = hojeIso()
  const tHoje = tarefas ? tarefas.linhas.filter((l) => dataDe(tarefas, l) === hoje && String(l.valores[tarefas.colunas[0]!.id] ?? '').trim()) : []
  const nc = (re: RegExp) => (contas ? colNome(contas, re, 'number') : undefined)
  const kCalls = nc(/cold/)
  const kAtend = nc(/atender/)
  const kMeets = nc(/meets? marcad/)
  const kSales = nc(/sales/)
  const kVendas = nc(/vendas fech/)
  const kValor = nc(/valor/)
  const soma = (c?: Coluna) => (contas && c ? somar(contas.linhas, c.id) : 0)
  const pct = (a: number, b: number) => (b ? `${nf.format((a / b) * 100)} %` : '—')
  const semanasCom = contas && kCalls ? contas.linhas.filter((l) => typeof l.valores[kCalls.id] === 'number').length : 0

  const abaAtual = aba === 'resumo' || bases.some((b) => b.id === aba) ? aba : 'resumo'
  const vista = (b: Base, compacto = false): ReactNode => {
    const t = tipoDe(b)
    if (t === 'tarefas') return <Tarefas b={b} onMudar={mudar} onCriar={criarTarefa} onAbrir={abrir(b)} compacto={compacto} />
    if (t === 'contas') return <Contas b={b} onMudar={mudar} compacto={compacto} />
    if (t === 'quadro') return <Quadro b={b} onMudar={mudar} onAbrir={abrir(b)} />
    return <Tabela b={b} onAbrir={abrir(b)} />
  }

  return (
    <div className="sm-pag">
      <div className="sm-barra">
        <span className="segmento sm-seg">
          <button type="button" className={abaAtual === 'resumo' ? 'on' : ''} onClick={() => setAba('resumo')}>Resumo</button>
          {bases.map((b) => <button key={b.id} type="button" className={abaAtual === b.id ? 'on' : ''} onClick={() => setAba(b.id)}>{maiuscula(b.titulo)}</button>)}
        </span>
        <span className="sp" />
        <span className={`sm-sync ${e.erro ? 'erro' : ''}`} title={e.erro ?? undefined}>
          <span className="dot" />
          {e.erro ? 'Sem ligação ao Notion' : `Ligado ao Notion · "${e.paginaTitulo ?? ''}" · ${e.aSincronizar ? 'a sincronizar…' : `sincronizado ${quando}`}`}
        </span>
        <button type="button" className="btn sm" disabled={e.aSincronizar} onClick={() => void window.api.notion.sincronizar()} title="Sincronizar agora"><RefreshCw size={14} className={e.aSincronizar ? 'sm-gira' : ''} /></button>
        {e.paginaUrl && <button type="button" className="btn sm" onClick={() => void window.api.notion.abrir(e.paginaUrl!)}>Abrir no Notion <ExternalLink size={13} /></button>}
      </div>
      {e.erro && <p className="err" role="alert">{e.erro}</p>}

      {abaAtual === 'resumo' ? (
        <>
          <div className="sm-kpis">
            {tarefas && <Kpi rotulo="Tarefas hoje" valor={`${tHoje.filter((l) => feito(tarefas, l)).length} / ${tHoje.length}`} nota="feitas" />}
            {kCalls && <Kpi rotulo="Cold calls (total)" valor={nf.format(soma(kCalls))} nota={`${semanasCom} semanas`} />}
            {kAtend && <Kpi rotulo="Atenderam" valor={nf.format(soma(kAtend))} nota={kCalls ? pct(soma(kAtend), soma(kCalls)) : undefined} />}
            {kMeets && <Kpi rotulo="Meets marcadas" valor={nf.format(soma(kMeets))} nota={kAtend ? `${pct(soma(kMeets), soma(kAtend))} dos que atendem` : undefined} />}
            {kVendas && <Kpi rotulo="Vendas fechadas" valor={nf.format(soma(kVendas))} nota={kValor && soma(kValor) ? `${nf.format(soma(kValor))} €` : kSales ? `${pct(soma(kVendas), soma(kSales))} das sales calls` : undefined} />}
          </div>
          <div className={`sm-grid ${tarefas && contas ? '' : 'um'}`}>
            {tarefas && vista(tarefas)}
            {contas && vista(contas, true)}
          </div>
          {bases.filter((b) => b !== tarefas && b !== contas).map((b) => <div key={b.id} className="sm-extra">{vista(b)}</div>)}
        </>
      ) : (
        <div className="sm-uma">{vista(bases.find((b) => b.id === abaAtual)!)}</div>
      )}

      {abertaB && abertaL && <Gaveta b={abertaB} l={abertaL} pessoas={e.pessoas} onMudar={(c, v) => mudar(abertaB, abertaL, c, v)} onApagar={() => apagar(abertaB, abertaL)} onFechar={() => setAberta(null)} />}
      {aviso && <div className={`sm-toast ${aviso.erro ? 'erro' : ''}`} role="status"><span className="sm-n">N</span>{aviso.texto}</div>}
    </div>
  )
}

/** Cartão em Ligações: colar o token da integração e o link da página. */
export function LigacaoNotion() {
  const [e, setE] = useState<EstadoNotion | null>(null)
  const [token, setToken] = useState('')
  const [pagina, setPagina] = useState('')
  const [aLigar, setALigar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    window.api.notion.estado().then(setE).catch((x) => setErro(msg(x)))
  }, [])
  const ligar = async (): Promise<void> => {
    setErro(null)
    setALigar(true)
    try {
      setE(await window.api.notion.ligar(token, pagina))
      setToken('')
    } catch (x) {
      setErro(msg(x))
    } finally {
      setALigar(false)
    }
  }
  return (
    <section className="card stack" style={{ marginBottom: 16 }}>
      <div className="card-h" style={{ marginBottom: 0 }}><h3>Notion</h3></div>
      <p className="mut" style={{ margin: 0 }}>
        Liga a página "Preparação da semana" ao ecrã Agência → Semana. O que mudares lá ou cá fica igual nos dois. Cria uma integração interna em{' '}
        <a href="https://www.notion.so/profile/integrations" target="_blank" rel="noopener noreferrer">notion.so/profile/integrations</a>, no workspace da página, e adiciona-a à página em ⋯ → Connections. O token fica cifrado neste PC.
      </p>
      {e?.ligado ? (
        <div className="chave-linha pub-lk">
          <div>
            <b>{e.paginaTitulo ?? 'Página'}</b> <span className={`pill ${e.erro ? 'mute' : 'ok'}`}>{e.erro ? 'Erro' : 'Ligado'}</span>
            <div className="mut small">{e.bases.length} bases: {e.bases.map((b) => b.titulo).join(' · ')}</div>
            {e.erro && <div className="err small">{e.erro}</div>}
          </div>
          <span />
          <button type="button" className="btn sm" onClick={() => void window.api.notion.sincronizar().then(setE)}>Sincronizar</button>
          <button type="button" className="btn sm" onClick={() => void window.api.notion.desligar().then(setE)}>Desligar</button>
        </div>
      ) : (
        <div className="pub-lk-form">
          <input className="inp" type="password" autoComplete="off" placeholder="Token da integração (ntn_…)" value={token} onChange={(x) => setToken(x.target.value)} />
          <input className="inp" autoComplete="off" placeholder="Link da página do Notion" value={pagina} onChange={(x) => setPagina(x.target.value)} />
          <button type="button" className="btn pri sm" disabled={aLigar || token.trim().length < 20 || pagina.trim().length < 20} onClick={() => void ligar()}>{aLigar ? 'A ler a página…' : 'Ligar'}</button>
        </div>
      )}
      {erro && <p className="err" role="alert">{erro}</p>}
    </section>
  )
}
