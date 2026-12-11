import { useEffect, useMemo, useState } from 'react'
import { AppWindow, ExternalLink, FolderOpen, GitBranch, MessageSquareCode, Monitor, Search } from 'lucide-react'
import type { AlvoGuia, ProjetoGuia } from '../../shared/ia'

/**
 * Elite Ecosystem, IA → Guia (fase 2, 10/12/2026). Todos os sites, apps e vídeos da agência
 * (server/projects.json do Agent Floor). Os botões pedem ao Agent Floor para abrir o site no Brave
 * ou a pasta no Explorador.
 */

type Separador = 'all' | ProjetoGuia['type']
const SEPARADORES: { id: Separador; nome: string }[] = [
  { id: 'all', nome: 'Tudo' },
  { id: 'site', nome: 'Sites' },
  { id: 'app', nome: 'Apps' },
  { id: 'video', nome: 'Vídeos' },
  { id: 'departamento', nome: 'Departamentos' },
]
const TIPO: Record<ProjetoGuia['type'], string> = { site: 'Site', app: 'App', video: 'Vídeo', departamento: 'Departamento' }
const norm = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))

export function IAGuia() {
  const [projetos, setProjetos] = useState<ProjetoGuia[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [nota, setNota] = useState<string | null>(null)
  const [sep, setSep] = useState<Separador>('all')
  const [q, setQ] = useState('')

  useEffect(() => {
    window.api.ia.guia().then((r) => setProjetos(r.projects ?? [])).catch((x) => setErro(msg(x)))
  }, [])

  const coincide = useMemo(() => {
    const n = norm(q.trim())
    return (p: ProjetoGuia): boolean => !n || norm(`${p.name} ${p.client} ${p.status} ${p.notes} ${p.folderName}`).includes(n)
  }, [q])
  const lista = (projetos ?? []).filter((p) => (sep === 'all' || p.type === sep) && coincide(p))

  const abrir = (p: ProjetoGuia, alvo: AlvoGuia): void => {
    setNota(alvo === 'chat' ? `A abrir o Claude Code na pasta de ${p.name}…` : alvo === 'app' ? `A arrancar ${p.name}…` : `A abrir ${p.name}…`)
    window.api.ia.guiaAbrir(p.id, alvo).catch((x) => setNota(msg(x)))
  }

  return (
    <div className="pad wide ia-guia">
      <header className="tend-h">
        <div>
          <h1>Guia</h1>
          <p className="mut">Todos os sites, apps e vídeos em que a agência está a trabalhar. Abre a app ou o site, ou abre o chat (Claude Code) na pasta para o alterar.</p>
        </div>
      </header>
      <div className="ia-guia-barra">
        <label className="ia-procura"><Search size={14} /><input className="inp" placeholder="Procurar projeto, cliente ou nota" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Procurar" /></label>
        <div className="seg" role="radiogroup" aria-label="Tipo">
          {SEPARADORES.map((s) => {
            const n = (projetos ?? []).filter((p) => (s.id === 'all' || p.type === s.id) && coincide(p)).length
            return <button key={s.id} type="button" role="radio" aria-checked={sep === s.id} className={sep === s.id ? 'on' : ''} onClick={() => setSep(s.id)}>{s.nome} {n}</button>
          })}
        </div>
      </div>
      {erro && <p className="err" role="alert">{erro}</p>}
      {nota && <p className="mut small" role="status">{nota}</p>}
      {!projetos && !erro && <p className="mut"><span className="spin" /> A carregar…</p>}
      {projetos && !lista.length && <p className="mut">Nenhum projeto encontrado.</p>}
      <div className="ia-guia-grid">
        {lista.map((p) => (
          <article key={p.id} className={`card ia-proj t-${p.type}`}>
            <div className="ia-proj-top"><span className="ia-tipo">{TIPO[p.type]}</span>{p.status && <span className="mut small">{p.status}</span>}</div>
            <h3>{p.name}</h3>
            {p.client && <p className="mut small">{p.client}</p>}
            {p.notes && <p className="ia-notas">{p.notes}</p>}
            <div className="ia-proj-acts">
              {p.start && <button type="button" className="btn pri sm" onClick={() => abrir(p, 'app')}><AppWindow size={13} /> Abrir app</button>}
              {p.url && <button type="button" className={`btn sm ${p.start ? '' : 'pri'}`} onClick={() => abrir(p, 'url')}><ExternalLink size={13} /> Abrir site</button>}
              {p.local && !p.start && <button type="button" className={`btn sm ${p.url ? '' : 'pri'}`} onClick={() => abrir(p, 'local')}><Monitor size={13} /> {p.url ? 'Local' : 'Abrir local'}</button>}
              {p.folder && <button type="button" className="btn sm" title="Abre o Claude Code na pasta, para alterar os ficheiros" onClick={() => abrir(p, 'chat')}><MessageSquareCode size={13} /> Chat</button>}
              {p.folder && <button type="button" className="btn sm" onClick={() => abrir(p, 'folder')}><FolderOpen size={13} /> Pasta</button>}
              {p.repo && <button type="button" className="btn sm" onClick={() => abrir(p, 'repo')}><GitBranch size={13} /> GitHub</button>}
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
