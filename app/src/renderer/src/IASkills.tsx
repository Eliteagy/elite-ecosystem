import { useEffect, useRef, useState } from 'react'
import { BadgeCheck, Building2, Check, Copy, Download, ExternalLink, FolderGit2, Loader2, Search, ShieldAlert, X } from 'lucide-react'
import { DEPARTAMENTOS_PREDIO } from '../../shared/ia'
import type { DepartamentoPredio, DetalheSkill, PreparacaoSkill, ResultadoInstalar, SkillCatalogo } from '../../shared/ia'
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
const nomeDept = (id: DepartamentoPredio): string => DEPARTAMENTOS_PREDIO.find((d) => d.id === id)?.nome ?? id
function textoPredio(p: ResultadoInstalar['predio']): string {
  if (p.erro) return `O prédio não a aceitou: ${p.erro}`
  if (p.estado === 'sentada') return `Já está no prédio: escritório ${nomeDept(p.departamento)} · Instaladas.`
  if (p.estado === 'ja_estava') return 'O prédio já tinha esta skill num escritório.'
  return `O Agent Floor está desligado: entra no escritório ${nomeDept(p.departamento)} · Instaladas quando ele ligar.`
}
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
  // Instalar: preparar (descarrega para a memória e verifica) → confirmação → instalar
  const [conf, setConf] = useState<{ s: SkillCatalogo; prep: PreparacaoSkill | null; erro: string | null; aInstalar: boolean; feito: ResultadoInstalar | null; dept: DepartamentoPredio | null } | null>(null)
  const [instaladas, setInstaladas] = useState<Set<string>>(new Set())
  const jaTem = (s: SkillCatalogo): boolean => s.instalada || instaladas.has(s.id)

  const pedirInstalar = (s: SkillCatalogo): void => {
    setConf({ s, prep: null, erro: null, aInstalar: false, feito: null, dept: null })
    window.api.skills.preparar(s.id)
      .then((prep) => setConf((c) => (c && c.s.id === s.id ? { ...c, prep } : c)))
      .catch((x) => setConf((c) => (c && c.s.id === s.id ? { ...c, erro: msg(x) } : c)))
  }
  const confirmarInstalar = (): void => {
    if (!conf?.prep || conf.prep.bloqueio) return
    const s = conf.s
    setConf({ ...conf, aInstalar: true, erro: null })
    window.api.skills.instalar(s.id, conf.dept ?? conf.prep?.departamento ?? 'geral')
      .then((r) => { setInstaladas((m) => new Set(m).add(s.id)); setConf((c) => (c ? { ...c, aInstalar: false, feito: r } : c)) })
      .catch((x) => setConf((c) => (c ? { ...c, aInstalar: false, erro: msg(x) } : c)))
  }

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
    const k = (e: KeyboardEvent): void => { if (e.key === 'Escape') { setConf((c) => (c?.aInstalar ? c : null)); setAberta(null) } }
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
              <li key={s.id} className="ia-sk-li">
                {jaTem(s)
                  ? <span className="ia-sk-inst feita" title="Já instalada"><Check size={13} /></span>
                  : <button type="button" className="ia-sk-inst" title={`Instalar ${s.name}`} aria-label={`Instalar ${s.name}`} onClick={() => pedirInstalar(s)}><Download size={13} /> Instalar</button>}
                <button type="button" className={`ia-sk-cartao ${aberta?.id === s.id ? 'on' : ''}`} onClick={() => setAberta(s)}>
                  <span className="ia-sk-nome">{s.name}</span>
                  <span className="ia-sk-repo">{s.source}</span>
                  <span className="ia-sk-meta">
                    <span>{fmt.format(s.installs)} instalações</span>
                    {s.oficial && <span className="pill ok"><BadgeCheck size={11} /> Oficial</span>}
                    {s.installs < 100 && <span className="pill warn">Pouco usada</span>}
                    {jaTem(s) && <span className="pill info"><Check size={11} /> Já tens</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {conf && (
        <div className="ia-sk-modal-fundo" onClick={() => !conf.aInstalar && setConf(null)}>
          <div className="ia-sk-modal" role="dialog" aria-modal="true" aria-label={`Instalar ${conf.s.name}`} onClick={(e) => e.stopPropagation()}>
            <h2>Instalar {conf.s.name}</h2>
            <p className="mut">{conf.s.source} · {fmt.format(conf.s.installs)} instalações{conf.s.oficial ? ' · autor oficial' : ''}</p>
            {conf.feito ? (
              <>
                <p className="ia-sk-ok"><Check size={15} /> Instalada. Fica disponível na próxima sessão do Claude Code.</p>
                <p className={conf.feito.predio.erro ? 'err' : 'ia-sk-ok'}>
                  <Building2 size={15} /> {textoPredio(conf.feito.predio)}
                </p>
                <ul className="ia-sk-dest">{conf.feito.destinos.map((d) => <li key={d}>{d}</li>)}</ul>
                <div className="ia-sk-modal-b"><button type="button" className="btn pri" onClick={() => setConf(null)}>Fechar</button></div>
              </>
            ) : !conf.prep && !conf.erro ? (
              <p className="mut ia-sk-prep"><Loader2 size={14} className="gira" /> A descarregar e a verificar os ficheiros…</p>
            ) : (
              <>
                {conf.erro && <p className="err" role="alert">{conf.erro}</p>}
                {conf.prep && (
                  <>
                    {conf.prep.bloqueio && <p className="err" role="alert"><ShieldAlert size={14} /> {conf.prep.bloqueio}</p>}
                    {conf.prep.avisos.length > 0 && (
                      <div className="ia-sk-avisos">
                        <p><ShieldAlert size={14} /> Rever antes de instalar:</p>
                        <ul>{conf.prep.avisos.map((a) => <li key={a}>{a}</li>)}</ul>
                      </div>
                    )}
                    {!conf.prep.bloqueio && conf.prep.avisos.length === 0 && <p className="ia-sk-ok"><Check size={14} /> Sem nada suspeito: só texto e instruções.</p>}
                    <p className="mut">{conf.prep.ficheiros.length} ficheiros · {(conf.prep.bytes / 1024).toFixed(0)} KB. Vai para:</p>
                    <ul className="ia-sk-dest">{conf.prep.destinos.map((d) => <li key={d}>{d}</li>)}</ul>
                    <label className="ia-sk-dept">
                      <span><Building2 size={14} /> Escritório no prédio do Agent Floor</span>
                      <select className="campo" value={conf.dept ?? conf.prep.departamento} disabled={conf.aInstalar}
                        onChange={(e) => setConf({ ...conf, dept: e.target.value as DepartamentoPredio })}>
                        {DEPARTAMENTOS_PREDIO.map((d) => (
                          <option key={d.id} value={d.id}>{d.nome}{d.id === conf.prep?.departamento ? ' (sugerido)' : ''}</option>
                        ))}
                      </select>
                    </label>
                    <details className="ia-sk-fich"><summary>Ver ficheiros</summary><ul>{conf.prep.ficheiros.map((f) => <li key={f.caminho}>{f.caminho}</li>)}</ul></details>
                  </>
                )}
                <div className="ia-sk-modal-b">
                  <button type="button" className="btn" disabled={conf.aInstalar} onClick={() => setConf(null)}>Cancelar</button>
                  <button type="button" className="btn pri" disabled={!conf.prep || !!conf.prep.bloqueio || conf.aInstalar} onClick={confirmarInstalar}>
                    {conf.aInstalar ? <Loader2 size={14} className="gira" /> : <Download size={14} />} Instalar
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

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
                {jaTem(aberta)
                  ? <span className="pill info"><Check size={11} /> Já instalada</span>
                  : <button type="button" className="btn sm pri" onClick={() => pedirInstalar(aberta)}><Download size={13} /> Instalar</button>}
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
