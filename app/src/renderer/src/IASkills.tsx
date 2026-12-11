import { useEffect, useRef, useState } from 'react'
import { BadgeCheck, Check, Copy, ExternalLink, FolderGit2, Search, X } from 'lucide-react'
import type { DetalheSkill, SkillCatalogo } from '../../shared/ia'
import { MarkdownSeguro } from './MarkdownSeguro'

/**
 * Elite Ecosystem, IA → Skills (11/12/2026): um "Google" de skills. Procura no catálogo público do
 * skills.sh (o do `npx skills find`) sem descarregar nada. Clicar num cartão mostra o SKILL.md.
 */

const CATEGORIAS = ['Marketing', 'Vendas', 'Vídeo', 'Design', 'SEO', 'Anúncios', 'Código', 'Testes', 'Automação']
/** As palavras em português passam para inglês: o catálogo está quase todo em inglês. */
const PARA_INGLES: Record<string, string> = {
  vendas: 'sales', 'vídeo': 'video', video: 'video', 'anúncios': 'ads', anuncios: 'ads', 'código': 'code review', codigo: 'code review',
  testes: 'testing', 'automação': 'automation', automacao: 'automation', 'edição': 'video editing', legendas: 'captions',
  imobiliário: 'real estate', imobiliario: 'real estate', email: 'email', redes: 'social media', 'publicidade': 'ads',
}
const INICIO = ['marketing', 'design', 'video']
const fmt = new Intl.NumberFormat('pt-PT', { notation: 'compact', maximumFractionDigits: 1 })
const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))
const traduzir = (q: string): string => q.trim().split(/\s+/).map((w) => PARA_INGLES[w.toLowerCase()] ?? w).join(' ')

export function IASkills() {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<SkillCatalogo[] | null>(null)
  const [aCarregar, setACarregar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [aberta, setAberta] = useState<SkillCatalogo | null>(null)
  const [det, setDet] = useState<DetalheSkill | null>(null)
  const [detErro, setDetErro] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)
  const pedido = useRef(0)

  const procurar = (texto: string): void => {
    const n = ++pedido.current
    setErro(null)
    const t = texto.trim()
    if (!t) {
      // Sem pesquisa: as mais usadas de 3 temas, juntas e por instalações.
      setACarregar(true)
      Promise.all(INICIO.map((x) => window.api.skills.procurar(x).catch(() => [])))
        .then((ls) => {
          if (n !== pedido.current) return
          const m = new Map<string, SkillCatalogo>()
          ls.flat().forEach((s) => m.set(s.id, s))
          setRes([...m.values()].sort((a, b) => Number(b.oficial) - Number(a.oficial) || b.installs - a.installs).slice(0, 24))
        })
        .finally(() => n === pedido.current && setACarregar(false))
      return
    }
    setACarregar(true)
    window.api.skills.procurar(traduzir(t))
      .then((r) => n === pedido.current && setRes(r))
      .catch((x) => n === pedido.current && setErro(msg(x)))
      .finally(() => n === pedido.current && setACarregar(false))
  }

  useEffect(() => {
    const id = setTimeout(() => procurar(q), q ? 400 : 0)
    return () => clearTimeout(id)
  }, [q])

  useEffect(() => {
    if (!aberta) return
    setDet(null); setDetErro(null); setCopiado(false)
    let vivo = true
    window.api.skills.detalhe(aberta.id).then((d) => vivo && setDet(d)).catch((x) => vivo && setDetErro(msg(x)))
    return () => { vivo = false }
  }, [aberta])

  useEffect(() => {
    const k = (e: KeyboardEvent): void => { if (e.key === 'Escape') setAberta(null) }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])

  const copiar = (t: string): void => {
    void navigator.clipboard.writeText(t).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1600) })
  }

  return (
    <div className={`pad wide ia-sk ${aberta ? 'com-painel' : ''}`}>
      <div className="ia-sk-main">
        <header className="ia-sk-hero">
          <h1>Skills</h1>
          <p className="mut">Procura no catálogo público de skills para o Claude. Nada é instalado: é só para descobrir.</p>
          <label className="ia-sk-busca">
            <Search size={18} aria-hidden />
            <input
              type="search"
              autoFocus
              maxLength={80}
              placeholder="Procurar skills… (ex.: marketing, seo, vídeo)"
              aria-label="Procurar skills"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') procurar(q) }}
            />
            {q && <button type="button" className="ia-sk-limpar" aria-label="Limpar" onClick={() => setQ('')}><X size={15} /></button>}
          </label>
          <div className="ia-sk-cats" role="group" aria-label="Categorias">
            {CATEGORIAS.map((c) => (
              <button key={c} type="button" className={`chip ${q.toLowerCase() === c.toLowerCase() ? 'on' : ''}`} onClick={() => setQ(c)}>{c}</button>
            ))}
          </div>
        </header>

        {erro && <p className="err" role="alert">{erro}</p>}
        <p className="mut ia-sk-conta" aria-live="polite">
          {aCarregar ? 'A procurar…' : res ? (q.trim() ? `${res.length} skills para "${q.trim()}"` : 'Mais usadas') : ''}
        </p>

        {aCarregar && !res && (
          <div className="ia-sk-grelha">{Array.from({ length: 9 }, (_, i) => <div key={i} className="ia-sk-cartao esq" />)}</div>
        )}
        {res && res.length === 0 && !aCarregar && (
          <div className="ia-sk-vazio">
            <p>Nada encontrado para "{q}".</p>
            <p className="mut">Tenta outra palavra, de preferência em inglês (ex.: "copywriting", "ads", "landing page").</p>
          </div>
        )}
        {res && res.length > 0 && (
          <ul className={`ia-sk-grelha ${aCarregar ? 'a-carregar' : ''}`}>
            {res.map((s) => (
              <li key={s.id}>
                <button type="button" className={`ia-sk-cartao ${aberta?.id === s.id ? 'on' : ''}`} onClick={() => setAberta(s)}>
                  <span className="ia-sk-nome">{s.name}</span>
                  <span className="ia-sk-repo">{s.source}</span>
                  <span className="ia-sk-meta">
                    <span>{fmt.format(s.installs)} instalações</span>
                    {s.oficial && <span className="pill ok"><BadgeCheck size={11} /> Oficial</span>}
                    {s.installs < 100 && <span className="pill warn">Pouco usada</span>}
                    {s.instalada && <span className="pill info"><Check size={11} /> Já tens</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {aberta && (
        <aside className="ia-sk-painel" aria-label={`Skill ${aberta.name}`}>
          <div className="ia-sk-painel-h">
            <div>
              <h2>{aberta.name}</h2>
              <p className="mut">{aberta.source} · {fmt.format(aberta.installs)} instalações</p>
            </div>
            <button type="button" className="btn sm" aria-label="Fechar" onClick={() => setAberta(null)}><X size={14} /></button>
          </div>
          {detErro && <p className="err">{detErro}</p>}
          {!det && !detErro && <p className="mut">A ler o SKILL.md…</p>}
          {det && (
            <>
              {det.descricao && <p className="ia-sk-desc">{det.descricao}</p>}
              <div className="ia-sk-acoes">
                <a className="btn sm" href={det.urlSkillsSh} target="_blank" rel="noreferrer"><ExternalLink size={13} /> skills.sh</a>
                <a className="btn sm" href={det.urlGithub} target="_blank" rel="noreferrer"><FolderGit2 size={13} /> GitHub</a>
                <button type="button" className="btn sm" onClick={() => copiar(det.comando)}>{copiado ? <Check size={13} /> : <Copy size={13} />} {copiado ? 'Copiado' : 'Copiar comando'}</button>
              </div>
              <code className="ia-sk-cmd">{det.comando}</code>
              {det.corpo ? <div className="ia-sk-md"><MarkdownSeguro texto={det.corpo} /></div> : <p className="mut">Este repositório não tem o SKILL.md no sítio habitual. Vê no skills.sh.</p>}
            </>
          )}
        </aside>
      )}
    </div>
  )
}
